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

  registerLimits(app, {
    corsOrigin: opts.corsOrigin ?? process.env.CORS_ORIGIN,
    rateLimitMax: opts.rateLimitMax,
    rateLimitWindowMs: opts.rateLimitWindowMs,
  });

  async function claimsFor(req: FastifyRequest): Promise<TokenClaims> {
    const h = req.headers.authorization;
    const m = typeof h === 'string' ? /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(h) : null;
    if (!m) throw unauthorized();
    try {
      const claims = await verifyToken(m[1]!, (kid) => jwks.getKey(kid), { audience, issuer, now: opts.now });
      if (!claims) throw unauthorized();
      return claims;
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw unauthorized(); // auth unreachable and nothing cached: cannot prove the token
    }
  }

  app.decorateRequest('user', undefined);
  app.decorateRequest('service', undefined);

  app.decorate('authenticateUser', async (req: FastifyRequest) => {
    const c = await claimsFor(req);
    // A service token has a scope and no session; a user token has a session and a role.
    if (c.scope !== undefined || typeof c.sid !== 'string' || typeof c.role !== 'string') throw unauthorized();
    req.user = { userId: c.sub, role: c.role, sessionId: c.sid };
  });

  app.decorate('authenticateService', (scope: string) => async (req: FastifyRequest) => {
    const c = await claimsFor(req);
    if (c.sid !== undefined || c.role !== undefined || typeof c.scope !== 'string') throw unauthorized();
    const scopes = c.scope.split(' ').filter(Boolean);
    if (!scopes.includes(scope)) throw new AppError('FORBIDDEN', "You don't have access to this");
    req.service = { serviceId: c.sub, scopes };
  });
});
