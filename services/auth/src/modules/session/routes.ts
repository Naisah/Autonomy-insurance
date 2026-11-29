import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { AppError, errorBody } from '../../shared/errors.js';
import { verifyAccessToken, type VerifiedClaims } from '../jwks/keys.js';
import { publicUser } from '../login/session.js';
import type { StoredUser } from '../login/store.js';
import { ACCESS_TTL_SECONDS, REFRESH_TTL_SECONDS, hashRefreshToken, newRefreshToken, signAccessToken } from '../login/tokens.js';
import { getSessionStore, type Audience } from './store.js';

const COOKIE = 'ai_refresh';
const AUD: Record<Audience, string> = { CoreApi: 'core-api', RewardsApi: 'rewards-api' };

const Body = z.object({ refreshToken: z.string().min(1).max(512).optional() }).default({});

const UNAUTHORIZED = 'Sign in again';

function cookieOptions(): string {
  return `HttpOnly; Path=/auth; SameSite=Lax${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`;
}

function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim() || undefined;
  }
  return undefined;
}

// Bearer access token, verified offline, then the session must still be live (not revoked).
async function authenticate(req: FastifyRequest): Promise<{ claims: VerifiedClaims; user: StoredUser }> {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization ?? '');
  const claims = m ? verifyAccessToken(m[1]!) : null;
  if (!claims) throw new AppError('UNAUTHORIZED', UNAUTHORIZED);
  const active = await (await getSessionStore()).findActiveSession(claims.sid);
  if (!active || active.user.id !== claims.sub) throw new AppError('UNAUTHORIZED', UNAUTHORIZED);
  return { claims, user: active.user };
}

const routes: FastifyPluginAsync = async (app) => {
  app.post('/auth/refresh', async (req, reply) => {
    const { refreshToken: fromBody } = Body.parse(req.body ?? {});
    const fromCookie = readCookie(req.headers.cookie, COOKIE);
    const presented = fromBody ?? fromCookie;
    const viaBody = fromBody !== undefined;

    const fail = (): FastifyReply => {
      if (!viaBody) reply.header('set-cookie', `${COOKIE}=; ${cookieOptions()}; Max-Age=0`);
      return reply.status(401).send(errorBody('UNAUTHORIZED', UNAUTHORIZED, req.id));
    };
    if (!presented) return fail();

    const now = new Date();
    const next = newRefreshToken(now);
    const result = await (await getSessionStore()).rotate(hashRefreshToken(presented), next, now);
    if (result.kind !== 'ok') return fail();

    const body: Record<string, unknown> = {
      accessToken: signAccessToken({ sub: result.user.id, role: result.user.role, sid: result.sid, aud: AUD[result.audience] }, now),
      expiresInSeconds: ACCESS_TTL_SECONDS,
    };
    if (viaBody) body.refreshToken = next.token;
    else reply.header('set-cookie', `${COOKIE}=${next.token}; ${cookieOptions()}; Max-Age=${REFRESH_TTL_SECONDS}`);
    reply.header('cache-control', 'no-store');
    return body;
  });

  app.post('/auth/logout', async (req, reply) => {
    const { claims } = await authenticate(req);
    await (await getSessionStore()).revokeSession(claims.sid, new Date());
    reply.header('set-cookie', `${COOKIE}=; ${cookieOptions()}; Max-Age=0`);
    return reply.status(204).send();
  });

  app.post('/auth/logout-all', async (req, reply) => {
    const { user } = await authenticate(req);
    await (await getSessionStore()).revokeAllForUser(user.id, new Date());
    reply.header('set-cookie', `${COOKIE}=; ${cookieOptions()}; Max-Age=0`);
    return reply.status(204).send();
  });

  app.get('/auth/me', async (req, reply) => {
    const { user } = await authenticate(req);
    reply.header('cache-control', 'no-store');
    return publicUser(user);
  });
};

export default routes;
