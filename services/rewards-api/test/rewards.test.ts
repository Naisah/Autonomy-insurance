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
import { fillStepDays, stepRange } from '../src/modules/rewards/service.js';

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

// Guards a short core-api outage ending delivery: five tries in about a minute made the row Failed,
// and a result whose points did not change was never queued again (spec 03: retries, sync pending).
describe('rewards-api outbox while core-api is down', () => {
  it('keeps a row Pending and retrying after many 5xx and network errors; a 4xx is still Failed', async () => {
    const row = { id: 'o1', payload: { client_id: 'c1', period: '2026-12', points: 200, status: 'Silver' }, attempts: MAX_OUTBOX_ATTEMPTS - 1 };
    const updates: { data: { attempts: number; nextAttemptAt?: Date; lastError: string } }[] = [];
    const fakePrisma = {
      outbox: {
        findMany: async () => [row],
        update: async (args: (typeof updates)[number]) => void updates.push(args),
      },
    } as never;
    const now = new Date('2026-12-25T00:00:00Z');
    const deps = (res: () => Promise<Response>) => ({ getServiceToken: async () => 'svc', fetch: res as unknown as typeof fetch });

    await deliverPendingOutbox(fakePrisma, deps(async () => new Response('{}', { status: 503 })), now);
    await deliverPendingOutbox(fakePrisma, deps(async () => { throw new TypeError('fetch failed'); }), now);
    for (const u of updates) {
      expect(u.data.attempts).toBe(MAX_OUTBOX_ATTEMPTS - 1);
      expect(syncStatusOf({ deliveredAt: null, attempts: u.data.attempts, lastError: u.data.lastError })).toBe('Pending');
      expect(u.data.nextAttemptAt!.getTime() - now.getTime()).toBe(32_000);
    }

    await deliverPendingOutbox(fakePrisma, deps(async () => new Response('{}', { status: 400 })), now);
    expect(syncStatusOf({ deliveredAt: null, ...updates[2]!.data })).toBe('Failed');
  });
});

describe('rewards-api step days (G2 weekly bars)', () => {
  it('lists every day in the range, filling days with no record and locking past days', () => {
    const days = stepRange('2026-12-20', '2026-12-23');
    expect(days).toEqual(['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23']);
    const rows = [{ day: new Date('2026-12-21T00:00:00Z'), steps: 8200, points: 20, source: 'Sensor' as const, locked: false }];
    expect(fillStepDays(days, rows, '2026-12-22')).toEqual([
      { day: '2026-12-20', steps: 0, points: 0, source: 'Sensor', locked: true },
      { day: '2026-12-21', steps: 8200, points: 20, source: 'Sensor', locked: true },
      { day: '2026-12-22', steps: 0, points: 0, source: 'Sensor', locked: false },
      { day: '2026-12-23', steps: 0, points: 0, source: 'Sensor', locked: false },
    ]);
  });

  it('rejects bad dates, a reversed range and a range that is too long', () => {
    expect(() => stepRange('2026-02-30', '2026-03-01')).toThrow(AppError);
    expect(() => stepRange('yesterday', '2026-03-01')).toThrow(AppError);
    expect(() => stepRange('2026-03-02', '2026-03-01')).toThrow(/after/);
    expect(stepRange('2026-01-01', '2026-04-03')).toHaveLength(93);
    expect(() => stepRange('2026-01-01', '2026-04-04')).toThrow(/at most 93/);
  });

  it('GET /rewards/steps needs from and to', async () => {
    const app = Fastify();
    app.setErrorHandler((err: Error, req, reply) => {
      if (err instanceof AppError) return reply.code(err.statusCode).send(errorBody(err.code, err.message, req.id));
      if (err.name === 'ZodError') return reply.code(400).send(errorBody('VALIDATION', 'Invalid input', req.id));
      return reply.code(500).send(errorBody('INTERNAL', err.message, req.id));
    });
    await app.register(rewardsApiRoutes({ fetch: fakeFetch }));
    const tok = signJwt({ sub: 'u1', aud: 'rewards-api', role: 'Client', sid: 's1' });
    const res = await app.inject({ method: 'GET', url: '/rewards/steps?from=2026-12-20', headers: { authorization: `Bearer ${tok}` } });
    expect(res.statusCode).toBe(400);
    const bad = await app.inject({ method: 'GET', url: '/rewards/steps?from=2026-12-22&to=2026-12-20', headers: { authorization: `Bearer ${tok}` } });
    expect(bad.statusCode).toBe(400);
  });

  // Contract and spec 04: 0 to 100,000 steps a day. The route allowed 200,000, which the
  // database check then refused with a 500.
  it('PUT /rewards/steps refuses more than 100,000 steps', async () => {
    const app = Fastify();
    app.setErrorHandler((err: Error, req, reply) => {
      if (err instanceof AppError) return reply.code(err.statusCode).send(errorBody(err.code, err.message, req.id));
      if (err.name === 'ZodError') return reply.code(400).send(errorBody('VALIDATION', 'Invalid input', req.id));
      return reply.code(500).send(errorBody('INTERNAL', err.message, req.id));
    });
    await app.register(rewardsApiRoutes({ fetch: fakeFetch }));
    const tok = signJwt({ sub: 'u1', aud: 'rewards-api', role: 'Client', sid: 's1' });
    const res = await app.inject({ method: 'PUT', url: '/rewards/steps', headers: { authorization: `Bearer ${tok}` }, payload: { steps: 100_001, source: 'Sensor' } });
    expect(res.statusCode).toBe(400);
  });
});