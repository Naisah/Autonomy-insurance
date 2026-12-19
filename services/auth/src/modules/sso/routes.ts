import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../shared/errors.js';
import { verifyAccessToken, type VerifiedClaims } from '../jwks/keys.js';
import { publicUser } from '../login/session.js';
import type { StoredUser } from '../login/store.js';
import { ACCESS_TTL_SECONDS, hashRefreshToken, newRefreshToken, signAccessToken } from '../login/tokens.js';
import { getSessionStore } from '../session/store.js';
import { getSsoStore, hashSsoCode, newSsoCode, pkceChallenge, SSO_CODE_TTL_SECONDS } from './store.js';

// SSO (T024b, story G1): /sso/authorize (Client only) and /sso/token (PKCE exchange).

const AuthorizeBody = z.object({
  clientId: z.literal('rewards'),
  codeChallenge: z.string().min(43).max(128),
  codeChallengeMethod: z.literal('S256'),
});

const TokenBody = z.object({
  code: z.string().min(1).max(256),
  codeVerifier: z.string().min(43).max(128),
  clientId: z.literal('rewards'),
});

async function authenticate(req: FastifyRequest): Promise<{ claims: VerifiedClaims; user: StoredUser }> {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization ?? '');
  const claims = m ? verifyAccessToken(m[1]!) : null;
  if (!claims) throw new AppError('UNAUTHORIZED', 'Sign in again');
  const active = await (await getSessionStore()).findActiveSession(claims.sid);
  if (!active || active.user.id !== claims.sub) throw new AppError('UNAUTHORIZED', 'Sign in again');
  return { claims, user: active.user };
}

const routes: FastifyPluginAsync = async (app) => {
  app.post('/sso/authorize', async (req, reply) => {
    const { claims, user } = await authenticate(req);
    if (user.role !== 'Client') throw new AppError('FORBIDDEN', 'Rewards is for clients only');
    const body = AuthorizeBody.parse(req.body);
    const now = new Date();
    const code = newSsoCode();
    await (await getSsoStore()).createCode({
      codeHash: hashSsoCode(code),
      userId: user.id,
      parentSid: claims.sid,
      codeChallenge: body.codeChallenge,
      clientId: body.clientId,
      expiresAt: new Date(now.getTime() + SSO_CODE_TTL_SECONDS * 1000),
    });
    reply.header('cache-control', 'no-store');
    return { code, expiresInSeconds: SSO_CODE_TTL_SECONDS };
  });

  app.post('/sso/token', async (req, reply) => {
    const body = TokenBody.parse(req.body);
    const now = new Date();
    const refresh = newRefreshToken(now);
    const res = await (await getSsoStore()).exchange({
      codeHash: hashSsoCode(body.code),
      codeChallenge: pkceChallenge(body.codeVerifier),
      clientId: body.clientId,
      refreshHash: refresh.hash,
      refreshExpiresAt: refresh.expiresAt,
      now,
    });
    if (res.kind !== 'ok') throw new AppError('UNAUTHORIZED', 'Invalid or expired code');
    const accessToken = signAccessToken({ sub: res.user.id, role: res.user.role, sid: res.sid, aud: 'rewards-api' }, now);
    reply.header('cache-control', 'no-store');
    return {
      accessToken,
      refreshToken: refresh.token,
      expiresInSeconds: ACCESS_TTL_SECONDS,
      user: publicUser(res.user),
    };
  });
};

export default routes;
