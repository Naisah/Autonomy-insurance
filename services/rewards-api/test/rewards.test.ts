import { createPrivateKey, generateKeyPairSync, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { AppError, errorBody } from '../src/errors.js';
import { deliverPendingOutbox, MAX_OUTBOX_ATTEMPTS, syncStatusOf } from '../src/modules/rewards/outbox.js';
import { rewardsApiRoutes } from '../src/modules/rewards/routes.js';
import { levelForPoints, nextLevelInfo, pointsForSteps } from '../src/modules/rewards/rules.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const vectors = JSON.parse(
  readFileSync(path.resolve(here, '../../../packages/contracts/test-vectors/rewards.json'), 'utf8'),
) as {
  dailyPoints: { vectors: { steps: number; expectedPoints: number }[] };
  levels: { vectors: { points: number; expectedStatus: string }[] };
};

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', use: 'sig', alg: 'RS256' };
const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url');
const signJwt = (claims: Record<string, unknown>) => {
  const iat = Math.floor(Date.now() / 1000);
  const head = b64({ alg: 'RS256', typ: 'JWT', kid: 'k1' });
  const body = b64({ iss: 'autonomy-auth', iat, exp: iat + 300, ...claims });
  const sig = sign('RSA-SHA256', Buffer.from(`${head}.${body}`), createPrivateKey(privateKey.export({ type: 'pkcs8', format: 'pem' }))).toString('base64url');
  return `${head}.${body}.${sig}`;
};

const fakeFetch = async () =>
  new Response(JSON.stringify({ keys: [jwk] }), { status: 200, headers: { 'content-type': 'application/json' } });

describe('rewards-api rules (T051, T052)', () => {
  it('daily points match all T015 vectors', () => {
    for (const v of vectors.dailyPoints.vectors) {
      expect(pointsForSteps(v.steps)).toBe(v.expectedPoints);
    }
  });

  it('level thresholds match all T015 vectors and nextLevelInfo', () => {
    for (const v of vectors.levels.vectors) {
      expect(levelForPoints(v.points)).toBe(v.expectedStatus);
    }
    expect(nextLevelInfo(199)).toEqual({ nextLevel: 'Silver', pointsToNextLevel: 1 });
    expect(nextLevelInfo(600)).toEqual({ nextLevel: null, pointsToNextLevel: null });
  });
});

describe('rewards-api auth (T050)', () => {
  it('rejects core-api audience and non-Client roles', async () => {
    const app = Fastify();
    app.setErrorHandler((err: Error, req, reply) => {
      if (err instanceof AppError) return reply.code(err.statusCode).send(errorBody(err.code, err.message, req.id));
      return reply.code(500).send(errorBody('INTERNAL', err.message, req.id));
    });
    await app.register(rewardsApiRoutes({ fetch: fakeFetch }));

    const wrongAud = signJwt({ sub: 'u1', aud: 'core-api', role: 'Client', sid: 's1' });
    const agentTok = signJwt({ sub: 'u2', aud: 'rewards-api', role: 'Agent', sid: 's2' });

    const r1 = await app.inject({ method: 'GET', url: '/rewards/today', headers: { authorization: `Bearer ${wrongAud}` } });
    expect(r1.statusCode).toBe(401);

    const r2 = await app.inject({ method: 'GET', url: '/rewards/today', headers: { authorization: `Bearer ${agentTok}` } });
    expect(r2.statusCode).toBe(403);
  });
});

describe('rewards-api outbox (T053)', () => {
  it('maps outbox rows to Synced, Pending, Failed and handles 201/4xx/5xx', async () => {
    expect(syncStatusOf({ deliveredAt: new Date(), attempts: 0, lastError: null })).toBe('Synced');
    expect(syncStatusOf({ deliveredAt: null, attempts: 1, lastError: 'HTTP 503' })).toBe('Pending');
    expect(syncStatusOf({ deliveredAt: null, attempts: MAX_OUTBOX_ATTEMPTS, lastError: 'HTTP 400' })).toBe('Failed');

    const updates: unknown[] = [];
    const fakePrisma = {
      outbox: {
        async findMany() {
          return [
            { id: 'o1', payload: { client_id: 'c1', period: '2026-12', points: 200, status: 'Silver' }, attempts: 0 },
            { id: 'o2', payload: { client_id: 'c2', period: '2026-12', points: 200, status: 'Silver' }, attempts: 0 },
            { id: 'o3', payload: { client_id: 'c3', period: '2026-12', points: 200, status: 'Silver' }, attempts: 0 },
          ];
        },
        async update(args: unknown) {
          updates.push(args);
        },
      },
    } as never;

    let call = 0;
    const delivered = await deliverPendingOutbox(fakePrisma, {
      getServiceToken: async () => 'svc-tok',
      fetch: (async () => {
        call++;
        if (call === 1) return new Response('{}', { status: 201 });
        if (call === 2) return new Response('{}', { status: 400 });
        return new Response('{}', { status: 503 });
      }) as typeof fetch,
    });

    expect(delivered).toBe(1);
    expect(updates).toHaveLength(3);
    expect((updates[0] as { data: { deliveredAt: unknown } }).data.deliveredAt).toBeInstanceOf(Date);
    expect((updates[1] as { data: { attempts: number } }).data.attempts).toBe(MAX_OUTBOX_ATTEMPTS);
    expect((updates[2] as { data: { attempts: number } }).data.attempts).toBe(1);
  });
});
