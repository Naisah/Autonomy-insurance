import { createPublicKey, verify } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { jwks } from '../../src/modules/jwks/keys.js';
import { hashPassword } from '../../src/modules/login/password.js';
import { setServiceAccountStore, type StoredServiceAccount } from '../../src/modules/service-token/store.js';

const SECRET = 'rewards-secret-for-tests-1';
const decode = (t: string) => {
  const [h, p, s] = t.split('.') as [string, string, string];
  return {
    header: JSON.parse(Buffer.from(h, 'base64url').toString()) as Record<string, unknown>,
    claims: JSON.parse(Buffer.from(p, 'base64url').toString()) as Record<string, unknown>,
    signed: `${h}.${p}`,
    sig: Buffer.from(s, 'base64url'),
  };
};

describe('POST /service/token', () => {
  let app: FastifyInstance;
  let accounts: StoredServiceAccount[];
  const request = (payload: object) => app.inject({ method: 'POST', url: '/service/token', payload });

  beforeEach(async () => {
    accounts = [
      {
        id: '11111111-1111-4111-8111-111111111111',
        name: 'rewards-api',
        secretHash: await hashPassword(SECRET),
        scopes: ['reward:write', 'reward:read-effects'],
        audience: 'core-api',
      },
    ];
    setServiceAccountStore({ findByName: async (n) => accounts.find((a) => a.name === n) ?? null });
    app = await buildApp();
  });
  afterEach(() => setServiceAccountStore(undefined));

  it('returns a 15 minute RS256 token with the right audience and scopes', async () => {
    const res = await request({ clientId: 'rewards-api', clientSecret: SECRET });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.expiresInSeconds).toBe(900);
    expect(body.scopes).toEqual(['reward:write', 'reward:read-effects']);
    expect(body).not.toHaveProperty('refreshToken');
    const { header, claims, signed, sig } = decode(body.accessToken);
    expect(header.alg).toBe('RS256');
    expect(claims.aud).toBe('core-api');
    expect(claims.sub).toBe(accounts[0]!.id);
    expect(claims.scope).toBe('reward:write reward:read-effects');
    expect(Number(claims.exp) - Number(claims.iat)).toBe(900);
    expect(claims).not.toHaveProperty('role');
    expect(claims).not.toHaveProperty('sid');
    const jwk = jwks().keys.find((k) => k.kid === header.kid)!;
    expect(verify('RSA-SHA256', Buffer.from(signed), createPublicKey({ key: jwk, format: 'jwk' }), sig)).toBe(true);
  });

  it('returns 401 for a wrong secret and for an unknown id, with the same message', async () => {
    const wrong = await request({ clientId: 'rewards-api', clientSecret: 'nope' });
    const unknown = await request({ clientId: 'ghost', clientSecret: SECRET });
    expect(wrong.statusCode).toBe(401);
    expect(unknown.statusCode).toBe(401);
    expect(wrong.json().error.code).toBe('UNAUTHORIZED');
    expect(wrong.json().error.message).toBe(unknown.json().error.message);
    expect(wrong.json()).not.toHaveProperty('accessToken');
  });

  it('returns 400 for a missing secret', async () => {
    expect((await request({ clientId: 'rewards-api' })).statusCode).toBe(400);
  });

  it('is rejected on a user route (/auth/me)', async () => {
    const { accessToken } = (await request({ clientId: 'rewards-api', clientSecret: SECRET })).json();
    const res = await app.inject({ method: 'GET', url: '/auth/me', headers: { authorization: `Bearer ${accessToken}` } });
    expect(res.statusCode).toBe(401);
  });

  it('stores and exposes only the secret hash', async () => {
    expect(accounts[0]!.secretHash).toMatch(/^\$argon2id\$/);
    expect(JSON.stringify(accounts[0])).not.toContain(SECRET);
    const res = await request({ clientId: 'rewards-api', clientSecret: SECRET });
    expect(res.body).not.toContain(SECRET);
  });
});
