import { createPublicKey, verify, type JsonWebKey, type KeyObject } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';
import { AppError } from '../../errors.js';

// rewards-api JWT verification (T050, story G1): aud = rewards-api, Client role only.

export type FetchLike = (url: string) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

export interface RewardsAuthOptions {
  jwksUrl?: string;
  audience?: string;
  issuer?: string;
  fetch?: FetchLike;
  now?: () => number;
}

export interface RewardsUser {
  userId: string;
  role: 'Client';
  sessionId: string;
}

export interface RewardsService {
  serviceId: string;
  scopes: string[];
}

declare module 'fastify' {
  interface FastifyRequest {
    user?: RewardsUser;
    service?: RewardsService;
  }
  interface FastifyInstance {
    authenticateClient: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
    authenticateService: (scope: string) => (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

interface TokenClaims {
  sub: string;
  aud: string;
  iss: string;
  exp: number;
  role?: string;
  sid?: string;
  scope?: string;
}

function createJwks(url: string, doFetch: FetchLike, now: () => number) {
  let keys = new Map<string, KeyObject>();
  let fetchedAt = -Infinity;

  async function refresh() {
    const res = await doFetch(url);
    if (!res.ok) throw new Error('jwks fetch failed');
    const body = (await res.json()) as { keys?: (JsonWebKey & { kid?: string; alg?: string })[] };
    const next = new Map<string, KeyObject>();
    for (const k of body.keys ?? []) {
      if (k.kty !== 'RSA' || typeof k.kid !== 'string' || (k.alg && k.alg !== 'RS256')) continue;
      next.set(k.kid, createPublicKey({ key: k, format: 'jwk' }));
    }
    keys = next;
    fetchedAt = now();
  }

  return async (kid: string): Promise<KeyObject | null> => {
    if (now() - fetchedAt > 5 * 60_000 || !keys.has(kid)) {
      await refresh();
    }
    return keys.get(kid) ?? null;
  };
}

async function verifyJwt(
  token: string,
  getKey: (kid: string) => Promise<KeyObject | null>,
  opts: { audience: string; issuer: string; now: () => number },
): Promise<TokenClaims | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [h, p, s] = parts as [string, string, string];
  let header: { alg?: string; kid?: string };
  let claims: Partial<TokenClaims>;
  try {
    header = JSON.parse(Buffer.from(h, 'base64url').toString());
    claims = JSON.parse(Buffer.from(p, 'base64url').toString());
  } catch {
    return null;
  }
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') return null;
  const key = await getKey(header.kid);
  if (!key) return null;
  if (!verify('RSA-SHA256', Buffer.from(`${h}.${p}`), key, Buffer.from(s, 'base64url'))) return null;
  if (typeof claims.sub !== 'string' || claims.iss !== opts.issuer || claims.aud !== opts.audience) return null;
  if (typeof claims.exp !== 'number' || claims.exp * 1000 <= opts.now()) return null;
  return claims as TokenClaims;
}

export default fp<RewardsAuthOptions>(async (app, opts) => {
  const audience = opts.audience ?? process.env.JWT_AUDIENCE ?? 'rewards-api';
  const issuer = opts.issuer ?? process.env.JWT_ISSUER ?? 'autonomy-auth';
  const jwksUrl = opts.jwksUrl ?? process.env.AUTH_JWKS_URL ?? 'http://localhost:4001/.well-known/jwks.json';
  const now = opts.now ?? Date.now;
  const doFetch: FetchLike = opts.fetch ?? ((u) => fetch(u));
  const getKey = createJwks(jwksUrl, doFetch, now);

  async function extractClaims(req: FastifyRequest): Promise<TokenClaims> {
    const h = req.headers.authorization;
    const m = typeof h === 'string' ? /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(h) : null;
    if (!m) throw new AppError('UNAUTHORIZED', 'Sign in again');
    let claims: TokenClaims | null = null;
    try {
      claims = await verifyJwt(m[1]!, getKey, { audience, issuer, now });
    } catch {
      claims = null;
    }
    if (!claims) throw new AppError('UNAUTHORIZED', 'Sign in again');
    return claims;
  }

  app.decorateRequest('user', undefined);
  app.decorateRequest('service', undefined);

  app.decorate('authenticateClient', async (req: FastifyRequest) => {
    const c = await extractClaims(req);
    if (c.scope !== undefined || typeof c.sid !== 'string' || typeof c.role !== 'string') {
      throw new AppError('UNAUTHORIZED', 'Sign in again');
    }
    if (c.role !== 'Client') {
      throw new AppError('FORBIDDEN', 'Rewards is for clients only');
    }
    req.user = { userId: c.sub, role: 'Client', sessionId: c.sid };
  });

  app.decorate('authenticateService', (scope: string) => async (req: FastifyRequest) => {
    const c = await extractClaims(req);
    if (c.sid !== undefined || c.role !== undefined || typeof c.scope !== 'string') {
      throw new AppError('UNAUTHORIZED', 'Invalid service token');
    }
    const scopes = c.scope.split(' ').filter(Boolean);
    if (!scopes.includes(scope)) throw new AppError('FORBIDDEN', 'Missing required scope');
    req.service = { serviceId: c.sub, scopes };
  });
});
