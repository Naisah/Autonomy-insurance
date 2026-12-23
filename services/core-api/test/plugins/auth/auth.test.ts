import { describe, it, expect, afterEach } from 'vitest';
import { createPublicKey, generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import authPlugin from '../../../src/plugins/auth/index.js';
import { AppError, errorBody } from '../../../src/errors.js';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const other = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = (k: KeyObject, kid: string) => ({ ...k.export({ format: 'jwk' }), kid, use: 'sig', alg: 'RS256' });
const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url');

function token(claims: Record<string, unknown>, o: { key?: KeyObject; kid?: string; alg?: string } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: o.alg ?? 'RS256', typ: 'JWT', kid: o.kid ?? 'k1' });
  const body = b64({ iss: 'autonomy-auth', iat: now, exp: now + 900, ...claims });
  const sig = sign('RSA-SHA256', Buffer.from(`${head}.${body}`), o.key ?? privateKey).toString('base64url');
  return `${head}.${body}.${sig}`;
}
const user = (extra: Record<string, unknown> = {}, o = {}) =>
  token({ sub: 'u1', role: 'client', sid: 's1', aud: 'core-api', ...extra }, o);
const service = (extra: Record<string, unknown> = {}) =>
  token({ sub: 'svc-rewards', aud: 'core-api', scope: 'reward:write', ...extra });

let fetchCount = 0;
const fetchJwks = async () => {
  fetchCount += 1;
  return { ok: true, json: async () => ({ keys: [jwk(publicKey, 'k1')] }) };
};

let app: FastifyInstance;
async function build(opts: Record<string, unknown> = {}) {
  fetchCount = 0;
  app = Fastify();
  app.setErrorHandler((err, req, reply) => {
    if (err instanceof AppError) return reply.code(err.statusCode).send(errorBody(err.code, err.message, req.id));
    return reply.code(500).send({});
  });
  await app.register(authPlugin, { fetch: fetchJwks, corsOrigin: 'http://localhost:5173', ...opts });
  app.get('/me', { preHandler: app.authenticateUser }, async (req) => ({ id: req.user!.userId, role: req.user!.role }));
  app.post('/results', { preHandler: app.authenticateService('reward:write') }, async (req) => ({ by: req.service!.serviceId }));
  return app;
}
const get = (t?: string, url = '/me') =>
  app.inject({ url, headers: t ? { authorization: `Bearer ${t}` } : {} });
const post = (t?: string) =>
  app.inject({ method: 'POST', url: '/results', headers: t ? { authorization: `Bearer ${t}` } : {} });

afterEach(async () => {
  await app?.close();
});

describe('user routes', () => {
  it('accepts a valid core-api token', async () => {
    await build();
    const res = await get(user());
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ id: 'u1', role: 'client' });
  });

  it('expired token returns 401', async () => {
    await build();
    const past = Math.floor(Date.now() / 1000) - 10;
    const res = await get(user({ exp: past, iat: past - 900 }));
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('UNAUTHORIZED');
  });

  it('wrong audience returns 401', async () => {
    await build();
    expect((await get(user({ aud: 'something-else' }))).statusCode).toBe(401);
  });

  it('an audience array that contains core-api is rejected', async () => {
    await build();
    expect((await get(user({ aud: ['core-api', 'rewards-api'] }))).statusCode).toBe(401);
    expect((await post(service({ aud: ['core-api'] }))).statusCode).toBe(401);
  });

  it('a token with the rewards-api audience is rejected', async () => {
    await build();
    expect((await get(user({ aud: 'rewards-api' }))).statusCode).toBe(401);
  });

  it('a service token is rejected on user routes', async () => {
    await build();
    expect((await get(service())).statusCode).toBe(401);
  });

  it('rejects missing header, bad signature, unknown kid, wrong issuer and alg none', async () => {
    await build();
    expect((await get()).statusCode).toBe(401);
    expect((await get(user({}, { key: other.privateKey }))).statusCode).toBe(401);
    expect((await get(user({}, { kid: 'nope' }))).statusCode).toBe(401);
    expect((await get(user({ iss: 'evil' }))).statusCode).toBe(401);
    expect((await get(user({}, { alg: 'none' }))).statusCode).toBe(401);
  });

  it('401 body never echoes the token', async () => {
    await build();
    const t = user({ aud: 'x' });
    expect((await get(t)).body).not.toContain(t);
  });
});

describe('service routes', () => {
  it('accepts a service token with the scope', async () => {
    await build();
    const res = await post(service());
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ by: 'svc-rewards' });
  });

  it('rejects every user token with 403 (spec 02 G4: a valid token that is not the service key)', async () => {
    await build();
    for (const role of ['client', 'agent', 'manager', 'admin']) {
      expect((await post(user({ role }))).statusCode).toBe(403);
    }
  });

  it('rejects a service token without the scope (403) or with another audience (401)', async () => {
    await build();
    expect((await post(service({ scope: 'reward:read-effects' }))).statusCode).toBe(403);
    expect((await post(service({ aud: 'rewards-api' }))).statusCode).toBe(401);
  });
});

describe('JWKS cache', () => {
  it('fetches once for many requests', async () => {
    await build();
    for (let i = 0; i < 5; i++) await get(user());
    expect(fetchCount).toBe(1);
  });

  it('refetches after the ttl and keeps working from cache when auth is down', async () => {
    let t = 1_000_000;
    await build({ now: () => t });
    await get(user());
    let down = false;
    const failing = async () => {
      if (down) throw new Error('down');
      return fetchJwks();
    };
    await app.close();
    await build({ now: () => t, fetch: failing });
    expect((await get(user())).statusCode).toBe(200);
    down = true;
    t += 6 * 60_000;
    expect((await get(user())).statusCode).toBe(200);
  });

  it('requests that arrive while the first fetch is in flight all pass, with one fetch', async () => {
    const slow = async () => {
      await new Promise((r) => setTimeout(r, 50));
      return fetchJwks();
    };
    await build({ fetch: slow });
    const codes = (await Promise.all([get(user()), get(user()), get(user())])).map((r) => r.statusCode);
    expect(codes).toEqual([200, 200, 200]);
    expect(fetchCount).toBe(1);
  });

  it('returns 401 when auth is unreachable and nothing is cached', async () => {
    await build({ fetch: async () => { throw new Error('down'); } });
    expect((await get(user())).statusCode).toBe(401);
  });
});

describe('rate limit and CORS', () => {
  it('returns 429 with the error shape after the limit', async () => {
    await build({ rateLimitMax: 3 });
    for (let i = 0; i < 3; i++) expect((await get(user())).statusCode).toBe(200);
    const res = await get(user());
    expect(res.statusCode).toBe(429);
    expect(res.json().error.code).toBe('RATE_LIMITED');
    expect(res.headers['retry-after']).toBeTruthy();
  });

  it('limits per user, not per address', async () => {
    await build({ rateLimitMax: 2 });
    for (let i = 0; i < 2; i++) expect((await get(user({ sub: 'a' }))).statusCode).toBe(200);
    expect((await get(user({ sub: 'a' }))).statusCode).toBe(429);
    expect((await get(user({ sub: 'b' }))).statusCode).toBe(200);
  });

  it('defaults to 100 requests per minute per user', async () => {
    await build();
    const t = user();
    for (let i = 0; i < 100; i++) expect((await get(t)).statusCode).toBe(200);
    expect((await get(t)).statusCode).toBe(429);
  });

  it('counts bad tokens and unauthenticated requests per address', async () => {
    await build({ rateLimitMax: 2 });
    await get('a.b.c');
    await get('a.b.c');
    expect((await get('a.b.c')).statusCode).toBe(429);
    await app.close();
    await build({ rateLimitMax: 2 });
    await get();
    await get();
    expect((await get()).statusCode).toBe(429);
  });

  it('uses the injected clock for the window', async () => {
    let t = 1_000_000;
    await build({ rateLimitMax: 1, rateLimitWindowMs: 60_000, now: () => t });
    const tok = user({ exp: Math.floor(Date.now() / 1000) + 9_999_999 });
    expect((await get(tok)).statusCode).toBe(200);
    expect((await get(tok)).statusCode).toBe(429);
    t += 60_001;
    expect((await get(tok)).statusCode).toBe(200);
  });

  it('allows only the configured origin and answers preflight', async () => {
    await build();
    const ok = await app.inject({
      method: 'OPTIONS', url: '/me',
      headers: { origin: 'http://localhost:5173', 'access-control-request-method': 'GET' },
    });
    expect(ok.statusCode).toBe(204);
    expect(ok.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    const bad = await app.inject({ url: '/me', headers: { origin: 'http://evil.example', authorization: `Bearer ${user()}` } });
    expect(bad.headers['access-control-allow-origin']).toBeUndefined();
  });
});
