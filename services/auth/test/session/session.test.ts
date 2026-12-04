import { createPublicKey, verify, type JsonWebKey } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { setStore } from '../../src/modules/login/store.js';
import { setSessionStore } from '../../src/modules/session/store.js';
import { memoryStore, type MemoryStore } from '../login/memory-store.js';
import { memorySessionStore } from './memory-session-store.js';

const creds = { email: 'ben@example.com', password: 'Passw0rdOk' };

describe('sessions, logout, /auth/me, JWKS', () => {
  let app: FastifyInstance;
  let store: MemoryStore;
  let sessions: ReturnType<typeof memorySessionStore>;

  const login = async (client: 'web' | 'mobile') => {
    const res = await app.inject({ method: 'POST', url: '/auth/login', payload: { ...creds, client } });
    expect(res.statusCode).toBe(200);
    return res;
  };
  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
  const cookieValue = (res: { headers: Record<string, unknown> }): string => {
    const raw = String(res.headers['set-cookie']);
    return /^ai_refresh=([^;]*)/.exec(raw)![1]!;
  };

  beforeEach(async () => {
    store = memoryStore();
    sessions = memorySessionStore(store);
    setStore(store);
    setSessionStore(sessions);
    app = await buildApp();
    const reg = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { fullName: 'Ben Cruz', ...creds, acceptTerms: true },
    });
    expect(reg.statusCode).toBe(201);
    store.sessions.length = 0;
  });
  afterEach(() => {
    setStore(undefined);
    setSessionStore(undefined);
  });

  describe('refresh', () => {
    it('mobile: sends the new refresh token in the body and rotates it', async () => {
      const first = (await login('mobile')).json();
      expect(first.refreshToken).toBeTypeOf('string');
      const res = await app.inject({ method: 'POST', url: '/auth/refresh', payload: { refreshToken: first.refreshToken } });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.accessToken).toBeTypeOf('string');
      expect(body.expiresInSeconds).toBe(900);
      expect(body.refreshToken).toBeTypeOf('string');
      expect(body.refreshToken).not.toBe(first.refreshToken);
      expect(res.headers['set-cookie']).toBeUndefined();
    });

    it('web: reads the cookie and sets a rotated httpOnly cookie, nothing in the body', async () => {
      const loginRes = await login('web');
      expect(loginRes.json()).not.toHaveProperty('refreshToken');
      const old = cookieValue(loginRes);
      const res = await app.inject({ method: 'POST', url: '/auth/refresh', headers: { cookie: `ai_refresh=${old}` } });
      expect(res.statusCode).toBe(200);
      expect(res.json()).not.toHaveProperty('refreshToken');
      const set = String(res.headers['set-cookie']);
      expect(set).toMatch(/HttpOnly/);
      expect(set).toMatch(/Path=\/auth/);
      expect(cookieValue(res)).not.toBe(old);
      expect(cookieValue(res).length).toBeGreaterThan(20);
    });

    it('reusing an old refresh token revokes the session, new token and access token included', async () => {
      const first = (await login('mobile')).json();
      const second = (
        await app.inject({ method: 'POST', url: '/auth/refresh', payload: { refreshToken: first.refreshToken } })
      ).json();

      const replay = await app.inject({ method: 'POST', url: '/auth/refresh', payload: { refreshToken: first.refreshToken } });
      expect(replay.statusCode).toBe(401);
      expect(replay.json().error.code).toBe('UNAUTHORIZED');

      const afterReplay = await app.inject({ method: 'POST', url: '/auth/refresh', payload: { refreshToken: second.refreshToken } });
      expect(afterReplay.statusCode).toBe(401);
      const me = await app.inject({ method: 'GET', url: '/auth/me', headers: bearer(second.accessToken) });
      expect(me.statusCode).toBe(401);
    });

    it('rejects an unknown token, a missing token and an empty body', async () => {
      const unknown = await app.inject({ method: 'POST', url: '/auth/refresh', payload: { refreshToken: 'nope' } });
      const none = await app.inject({ method: 'POST', url: '/auth/refresh' });
      expect(unknown.statusCode).toBe(401);
      expect(none.statusCode).toBe(401);
    });

    it('rejects an expired refresh token', async () => {
      const first = (await login('mobile')).json();
      for (const s of store.sessions) s.refreshExpiresAt = new Date(Date.now() - 1000);
      const res = await app.inject({ method: 'POST', url: '/auth/refresh', payload: { refreshToken: first.refreshToken } });
      expect(res.statusCode).toBe(401);
    });

    it('a deactivated user loses the session on refresh', async () => {
      const first = (await login('mobile')).json();
      store.users[0]!.status = 'Deactivated';
      const res = await app.inject({ method: 'POST', url: '/auth/refresh', payload: { refreshToken: first.refreshToken } });
      expect(res.statusCode).toBe(401);
      expect(sessions.revoked.size).toBe(1);
    });
  });

  describe('logout', () => {
    it('ends only this session and its refresh token', async () => {
      const a = (await login('mobile')).json();
      const b = (await login('mobile')).json();
      const out = await app.inject({ method: 'POST', url: '/auth/logout', headers: bearer(a.accessToken) });
      expect(out.statusCode).toBe(204);

      const refreshA = await app.inject({ method: 'POST', url: '/auth/refresh', payload: { refreshToken: a.refreshToken } });
      expect(refreshA.statusCode).toBe(401);
      const meA = await app.inject({ method: 'GET', url: '/auth/me', headers: bearer(a.accessToken) });
      expect(meA.statusCode).toBe(401);
      const meB = await app.inject({ method: 'GET', url: '/auth/me', headers: bearer(b.accessToken) });
      expect(meB.statusCode).toBe(200);
    });

    it('clears the web cookie', async () => {
      const web = await login('web');
      const out = await app.inject({
        method: 'POST',
        url: '/auth/logout',
        headers: bearer(web.json().accessToken),
      });
      expect(String(out.headers['set-cookie'])).toMatch(/ai_refresh=;.*Max-Age=0/);
    });

    it('requires a valid access token', async () => {
      const res = await app.inject({ method: 'POST', url: '/auth/logout' });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('logout-all', () => {
    it('revokes every session of the user', async () => {
      const a = (await login('mobile')).json();
      const b = (await login('mobile')).json();
      const webLogin = await login('web');
      const out = await app.inject({ method: 'POST', url: '/auth/logout-all', headers: bearer(a.accessToken) });
      expect(out.statusCode).toBe(204);
      expect(sessions.revoked.size).toBe(3);

      for (const token of [a.accessToken, b.accessToken, webLogin.json().accessToken]) {
        const me = await app.inject({ method: 'GET', url: '/auth/me', headers: bearer(token) });
        expect(me.statusCode).toBe(401);
      }
      for (const refreshToken of [a.refreshToken, b.refreshToken]) {
        const res = await app.inject({ method: 'POST', url: '/auth/refresh', payload: { refreshToken } });
        expect(res.statusCode).toBe(401);
      }
      const web = await app.inject({
        method: 'POST',
        url: '/auth/refresh',
        headers: { cookie: `ai_refresh=${cookieValue(webLogin)}` },
      });
      expect(web.statusCode).toBe(401);
    });
  });

  describe('GET /auth/me', () => {
    it('returns the contract user without password data', async () => {
      const a = (await login('mobile')).json();
      const res = await app.inject({ method: 'GET', url: '/auth/me', headers: bearer(a.accessToken) });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ email: creds.email, role: 'Client', fullName: 'Ben Cruz' });
      expect(JSON.stringify(res.json())).not.toMatch(/passwordHash|argon2/);
    });

    it('rejects missing, malformed and tampered tokens', async () => {
      const a = (await login('mobile')).json();
      const [h, p, s] = (a.accessToken as string).split('.') as [string, string, string];
      const claims = JSON.parse(Buffer.from(p, 'base64url').toString());
      const forged = Buffer.from(JSON.stringify({ ...claims, role: 'Admin' })).toString('base64url');
      for (const headers of [{}, bearer('garbage'), bearer(`${h}.${forged}.${s}`)]) {
        const res = await app.inject({ method: 'GET', url: '/auth/me', headers });
        expect(res.statusCode).toBe(401);
      }
    });
  });

  describe('GET /.well-known/jwks.json', () => {
    it('verifies an access token offline with the published key', async () => {
      const a = (await login('mobile')).json();
      const res = await app.inject({ method: 'GET', url: '/.well-known/jwks.json' });
      expect(res.statusCode).toBe(200);
      const { keys } = res.json() as { keys: (Record<string, unknown> & { kid: string; alg: string; use: string })[] };
      expect(keys).toHaveLength(1);
      expect(keys[0]).toMatchObject({ kty: 'RSA', alg: 'RS256', use: 'sig' });
      expect(keys[0]).not.toHaveProperty('d');

      const [h, p, s] = (a.accessToken as string).split('.') as [string, string, string];
      expect(JSON.parse(Buffer.from(h, 'base64url').toString()).kid).toBe(keys[0]!.kid);
      const pub = createPublicKey({ key: keys[0]! as JsonWebKey, format: 'jwk' });
      expect(verify('RSA-SHA256', Buffer.from(`${h}.${p}`), pub, Buffer.from(s, 'base64url'))).toBe(true);
      expect(verify('RSA-SHA256', Buffer.from(`${h}.${p}x`), pub, Buffer.from(s, 'base64url'))).toBe(false);
    });
  });
});
