import { createPrivateKey, createPublicKey, generateKeyPairSync, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { setDirectoryLookup } from '../../src/access/can.js';
import { AppError, errorBody } from '../../src/errors.js';
import { rewardEffectsRoutes } from '../../src/modules/reward-effects/routes.js';
import { rewardsRoutes } from '../../src/modules/rewards/routes.js';
import { DEFAULT_FULL_RULES, expectedStatusForPoints } from '../../src/modules/rewards/service.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const vectors = JSON.parse(
  readFileSync(path.resolve(here, '../../../../packages/contracts/test-vectors/rewards.json'), 'utf8'),
) as { levels: { vectors: { points: number; expectedStatus: string }[] } };

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', use: 'sig', alg: 'RS256' };
const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url');
const signJwt = (claims: Record<string, unknown>) => {
  const iat = Math.floor(Date.now() / 1000);
  const head = b64({ alg: 'RS256', typ: 'JWT', kid: 'k1' });
  const body = b64({ iss: 'autonomy-auth', aud: 'core-api', iat, exp: iat + 300, ...claims });
  const sig = sign('RSA-SHA256', Buffer.from(`${head}.${body}`), createPrivateKey(privateKey.export({ type: 'pkcs8', format: 'pem' }))).toString('base64url');
  return `${head}.${body}.${sig}`;
};

const fakeFetch = async () =>
  new Response(JSON.stringify({ keys: [jwk] }), { status: 200, headers: { 'content-type': 'application/json' } });

async function makeApp() {
  const app = Fastify();
  app.setErrorHandler((err: Error, req, reply) => {
    if (err instanceof AppError) return reply.code(err.statusCode).send(errorBody(err.code, err.message, req.id));
    return reply.code(500).send(errorBody('INTERNAL', err.message, req.id));
  });
  await app.register(rewardsRoutes({ fetch: fakeFetch }));
  await app.register(rewardEffectsRoutes({ fetch: fakeFetch }));
  return app;
}

describe('rewards intake and effects (T044, T045)', () => {
  afterEach(() => {
    setDirectoryLookup(undefined);
  });

  it('matches all level threshold vectors', () => {
    for (const v of vectors.levels.vectors) {
      expect(expectedStatusForPoints(v.points, DEFAULT_FULL_RULES)).toBe(v.expectedStatus);
    }
  });

  it('rejects a user token on POST /api/rewards/results and rejects a service token on GET /me/reward-effects', async () => {
    setDirectoryLookup({
      async get(userId) {
        if (userId === '7b0c7f0e-5d7e-4d32-9a65-2f4f9c1f8a12') {
          return { userId, role: 'Agent', reportsTo: null, status: 'Active' };
        }
        return { userId, role: 'Client', reportsTo: null, status: 'Active' };
      },
    });
    const app = await makeApp();
    const clientToken = signJwt({ sub: '7b0c7f0e-5d7e-4d32-9a65-2f4f9c1f8a11', role: 'Client', sid: 's1' });
    const agentToken = signJwt({ sub: '7b0c7f0e-5d7e-4d32-9a65-2f4f9c1f8a12', role: 'Agent', sid: 's2' });
    const serviceToken = signJwt({ sub: 'rewards-api', scope: 'reward:write' });

    const r1 = await app.inject({
      method: 'POST',
      url: '/api/rewards/results',
      headers: { authorization: `Bearer ${clientToken}` },
      payload: { client_id: '7b0c7f0e-5d7e-4d32-9a65-2f4f9c1f8a11', period: '2026-12', points: 200, status: 'Silver' },
    });
    expect([401, 403]).toContain(r1.statusCode);

    const r2 = await app.inject({
      method: 'GET',
      url: '/me/reward-effects',
      headers: { authorization: `Bearer ${serviceToken}` },
    });
    expect([401, 403]).toContain(r2.statusCode);

    const r3 = await app.inject({
      method: 'GET',
      url: '/me/reward-effects',
      headers: { authorization: `Bearer ${agentToken}` },
    });
    expect(r3.statusCode).toBe(403);
  });
});
