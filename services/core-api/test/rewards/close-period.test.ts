// Admin "Close period now (Demo)" (contract adminClosePeriodNow). No database: auth and rewards-api are stubbed.
import { generateKeyPairSync, sign } from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { setDirectoryLookup } from '../../src/access/can.js';
import { AppError, errorBody } from '../../src/errors.js';
import { rewardsRoutes } from '../../src/modules/rewards/routes.js';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', use: 'sig', alg: 'RS256' };
const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url');
const userToken = (role: string) => {
  const iat = Math.floor(Date.now() / 1000);
  const head = b64({ alg: 'RS256', typ: 'JWT', kid: 'k1' });
  const body = b64({ iss: 'autonomy-auth', aud: 'core-api', iat, exp: iat + 300, sub: '00000000-0000-4000-8000-000000000001', role, sid: 's1' });
  return `${head}.${body}.${sign('RSA-SHA256', Buffer.from(`${head}.${body}`), privateKey).toString('base64url')}`;
};
const jwksFetch = async () => new Response(JSON.stringify({ keys: [jwk] }), { status: 200 });

const calls: { url: string; init?: RequestInit }[] = [];
let tokenOk = true;
const services = async (url: string, init?: RequestInit) => {
  calls.push({ url, init });
  if (url.endsWith('/service/token')) return new Response(JSON.stringify({ accessToken: 'svc-token', expiresInSeconds: 900 }), { status: tokenOk ? 200 : 401 });
  return new Response(JSON.stringify({ period: '2026-12', queued: 6, delivered: 6 }), { status: 200 });
};

let app: FastifyInstance;
beforeAll(async () => {
  app = Fastify();
  app.setErrorHandler((err: Error, req, reply) => {
    if (err instanceof AppError) return reply.code(err.statusCode).send(errorBody(err.code, err.message, req.id));
    return reply.code(500).send(errorBody('INTERNAL', err.message, req.id));
  });
  await app.register(rewardsRoutes({ fetch: jwksFetch, servicesFetch: (u, i) => services(String(u), i) }));
  await app.ready();
});
afterAll(async () => app?.close());
afterEach(() => {
  calls.length = 0;
  tokenOk = true;
  delete process.env.DEMO_MODE;
  setDirectoryLookup(undefined);
});

// allowRoles reads the role from the directory, so each call sets the caller's row first.
const closeAs = (role: string) => {
  setDirectoryLookup({ async get(userId) { return { userId, role: role as 'Admin', reportsTo: null, status: 'Active' }; } });
  return app.inject({ method: 'POST', url: '/admin/rewards/close-period', headers: { authorization: `Bearer ${userToken(role)}` } });
};

describe('POST /admin/rewards/close-period', () => {
  it('Admin closes the period through rewards-api with a core-api service token', async () => {
    process.env.DEMO_MODE = 'true';
    const res = await closeAs('Admin');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ period: '2026-12', clientsClosed: 6 });
    expect(calls.map((c) => new URL(c.url).pathname)).toEqual(['/service/token', '/internal/rewards/close-period']);
    expect(JSON.parse(String(calls[0]!.init!.body))).toMatchObject({ clientId: 'core-api' });
    expect((calls[1]!.init!.headers as Record<string, string>).authorization).toBe('Bearer svc-token');
  });

  it('is Admin only and demo only', async () => {
    process.env.DEMO_MODE = 'true';
    expect((await closeAs('Manager')).statusCode).toBe(403);
    delete process.env.DEMO_MODE;
    expect((await closeAs('Admin')).statusCode).toBe(403);
    expect(calls).toEqual([]);
  });

  it('fails cleanly when core-api has no service account', async () => {
    process.env.DEMO_MODE = 'true';
    tokenOk = false;
    expect((await closeAs('Admin')).statusCode).toBe(500);
    expect(calls).toHaveLength(1);
  });
});
