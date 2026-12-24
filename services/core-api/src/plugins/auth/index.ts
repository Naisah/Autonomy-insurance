import fp from 'fastify-plugin';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { AppError } from '../../errors.js';
import { createJwksCache, type FetchLike } from './jwks.js';
import { registerLimits } from './limits.js';
import { verifyToken, type TokenClaims } from './verify.js';

export interface AuthPluginOptions {
  jwksUrl?: string;
  audience?: string;
  issuer?: string;
  corsOrigin?: string;
  rateLimitMax?: number;
  rateLimitWindowMs?: number;
  fetch?: FetchLike;
  now?: () => number;
}

export interface UserAuth {
  userId: string;
  role: string;
  sessionId: string;
}
export interface ServiceAuth {
  serviceId: string;
  scopes: string[];
}

declare module 'fastify' {
  interface FastifyRequest {
    user?: UserAuth;
    service?: ServiceAuth;
  }
  interface FastifyInstance {
    /** preHandler for user routes: valid user access token with aud core-api. Rejects service tokens. */
    authenticateUser: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
    /** Builds a preHandler for service-key routes: valid service token with aud core-api and the scope. Rejects user tokens. */
    authenticateService: (scope: string) => (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

const unauthorized = () => new AppError('UNAUTHORIZED', 'Sign in again');

export default fp<AuthPluginOptions>(async (app, opts) => {
  const audience = opts.audience ?? process.env.JWT_AUDIENCE ?? 'core-api';
  const issuer = opts.issuer ?? process.env.JWT_ISSUER ?? 'autonomy-auth';
  const jwksUrl = opts.jwksUrl ?? process.env.AUTH_JWKS_URL ?? 'http://localhost:4001/.well-known/jwks.json';
  const jwks = createJwksCache({ url: jwksUrl, fetch: opts.fetch, now: opts.now });

  const limiter = registerLimits(app, {
    corsOrigin: opts.corsOrigin ?? process.env.CORS_ORIGIN,
    rateLimitMax: opts.rateLimitMax,
    rateLimitWindowMs: opts.rateLimitWindowMs,
    now: opts.now,
  });

  /** Counts the request against the limit: per user once the token is verified, else per client address. */
  function limit(req: FastifyRequest, reply: FastifyReply, key: string): void {
    const wait = limiter.consume(key);
    if (wait > 0) {
      reply.header('retry-after', String(wait));
      throw new AppError('RATE_LIMITED', 'Too many requests, try again shortly');
    }
  }

  async function claimsFor(req: FastifyRequest, reply: FastifyReply): Promise<TokenClaims> {
    const h = req.headers.authorization;
    const m = typeof h === 'string' ? /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(h) : null;
    if (!m) {
      // No header is counted per address in onRequest; a malformed one is counted here.
      if (h !== undefined) limit(req, reply, `ip:${req.ip}`);
      throw unauthorized();
    }
    let claims: TokenClaims | null = null;
    try {
      claims = await verifyToken(m[1]!, (kid) => jwks.getKey(kid), { audience, issuer, now: opts.now });
    } catch {
      claims = null; // auth unreachable and nothing cached: cannot prove the token
    }
    if (!claims) {
      limit(req, reply, `ip:${req.ip}`);
      throw unauthorized();
    }
    limit(req, reply, `sub:${claims.sub}`);
    return claims;
  }

  app.decorateRequest('user', undefined);
  app.decorateRequest('service', undefined);

  app.decorate('authenticateUser', async (req: FastifyRequest, reply: FastifyReply) => {
    const c = await claimsFor(req, reply);
    // A service token has a scope and no session; a user token has a session and a role.
    if (c.scope !== undefined || typeof c.sid !== 'string' || typeof c.role !== 'string') throw unauthorized();
    req.user = { userId: c.sub, role: c.role, sessionId: c.sid };
  });

  app.decorate('authenticateService', (scope: string) => async (req: FastifyRequest, reply: FastifyReply) => {
    const c = await claimsFor(req, reply);
    // A valid user token is a known caller without permission: 403 (spec 02 X2 and G4). Anything
    // else that is not a service token is not a usable key: 401.
    if (c.role !== undefined || c.sid !== undefined) throw new AppError('FORBIDDEN', "You don't have access to this");
    if (typeof c.scope !== 'string') throw unauthorized();
    const scopes = c.scope.split(' ').filter(Boolean);
    if (!scopes.includes(scope)) throw new AppError('FORBIDDEN', "You don't have access to this");
    req.service = { serviceId: c.sub, scopes };
  });
});
