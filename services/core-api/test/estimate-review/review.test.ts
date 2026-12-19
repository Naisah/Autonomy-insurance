// T037 agent estimate review against Postgres. Skips without Postgres.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { nextMonthStart } from '../../src/modules/estimate-review/service.js';
import { bearer, fetchJwks, migrate, people, reachable, resetChat, testDbUrl, type Person } from '../chat/helpers.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const DB = testDbUrl('autonomy_core_review_test');
const up = await reachable(DB);
if (!up) console.warn('estimate review suite skipped: Postgres not reachable. Run `docker compose up -d postgres`.');

type Prisma = import('@prisma/client').PrismaClient;
let prisma: Prisma;
let app: FastifyInstance;

const REWARD_FIELDS = ['rewardNote', 'rewardStatus', 'rewardPoints', 'payoutDelayDays', 'payoutDueDate', 'reasonLabel'];
const call = (who: Person, method: 'GET' | 'POST' | 'PATCH', url: string, payload?: object) =>
  app.inject({ method, url, headers: bearer(who), ...(payload ? { payload } : {}) });

async function sentEstimate(who: Person = people.elena, input = { age: 30, coverageAmount: 2_000_000, termYears: 20 }) {
  const id = (await call(who, 'POST', '/estimates', input)).json().id as string;
  expect((await call(who, 'POST', `/estimates/${id}/send`)).statusCode).toBe(200);
  return id;
}

describe('nextMonthStart', () => {
  it('uses the Asia/Manila calendar', () => {
    expect(nextMonthStart(new Date('2026-12-19T03:00:00Z')).toISOString()).toBe('2027-01-01T00:00:00.000Z');
    // Nov 30, 17:00 UTC is already Dec 1 in Manila.
    expect(nextMonthStart(new Date('2026-11-30T17:00:00Z')).toISOString()).toBe('2027-01-01T00:00:00.000Z');
    expect(nextMonthStart(new Date('2026-11-30T15:00:00Z')).toISOString()).toBe('2026-12-01T00:00:00.000Z');
  });
});

describe.skipIf(!up)('agent estimate review (Postgres)', () => {
  beforeAll(async () => {
    migrate(DB);
    const { PrismaClient } = await import('@prisma/client');
    prisma = new PrismaClient();
    const { buildApp } = await import('../../src/app.js');
    const { estimateRoutes } = await import('../../src/modules/estimates/routes.js');
    const { estimateReviewRoutes } = await import('../../src/modules/estimate-review/routes.js');
    const { chatRoutes } = await import('../../src/modules/chat/routes.js');
    app = await buildApp({ modulesDir: path.join(here, 'no-modules') });
    for (const r of [estimateRoutes, estimateReviewRoutes, chatRoutes]) await app.register(r({ fetch: fetchJwks, rateLimitMax: 100_000 }));
    await app.ready();
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  beforeEach(async () => {
    await prisma.$executeRawUnsafe('TRUNCATE TABLE "premium_schedule_items", "policies", "estimates" CASCADE');
    await resetChat(prisma);
  });

  it('pending list shows only my clients\' sent estimates, without drafts or reward fields', async () => {
    const mine = await sentEstimate(people.elena);
    await call(people.paolo, 'POST', '/estimates', { age: 40, coverageAmount: 1_000_000, termYears: 10 }); // draft only
    const other = await sentEstimate(people.bianca);
    const list = (await call(people.agentA, 'GET', '/agent/estimates')).json();
    expect(list.items.map((e: { id: string }) => e.id)).toEqual([mine]);
    expect(list.items[0]).toMatchObject({ client: { id: people.elena.userId, fullName: 'Elena Rostova' }, status: 'Sent', monthlyPremium: '1818.88' });
    for (const f of REWARD_FIELDS) expect(JSON.stringify(list)).not.toContain(f);
    expect((await call(people.agentA, 'GET', `/agent/estimates/${other}`)).statusCode).toBe(404);
    expect((await call(people.agentA, 'GET', '/agent/estimates?status=Draft')).json().items).toEqual([]);
  });

  it('approve creates one policy with term x 12 items; approving again returns the same policy', async () => {
    const id = await sentEstimate();
    const first = await call(people.agentA, 'POST', `/agent/estimates/${id}/approve`);
    expect(first.statusCode).toBe(200);
    const { estimate, policy } = first.json();
    expect(estimate.status).toBe('Approved');
    expect(policy).toMatchObject({ policyNumber: 'INS-4829', productName: '20-Year Term Life', coverageAmount: '2000000.00', monthlyPremium: '1818.88', status: 'Active', paidCount: 0, client: { fullName: 'Elena Rostova' } });
    expect(policy.startDate).toMatch(/^\d{4}-\d{2}-01$/);
    expect(policy.nextDueDate).toBe(policy.startDate);
    for (const f of REWARD_FIELDS) expect(JSON.stringify(first.json())).not.toContain(f);
    expect(await prisma.premiumScheduleItem.count({ where: { policyId: policy.id } })).toBe(240);

    const again = await call(people.agentA, 'POST', `/agent/estimates/${id}/approve`);
    expect(again.statusCode).toBe(200);
    expect(again.json().policy.id).toBe(policy.id);
    expect(await prisma.policy.count()).toBe(1);

    // The client sees Approved with the policy id, and a System message in chat.
    expect((await call(people.elena, 'GET', `/estimates/${id}`)).json()).toMatchObject({ status: 'Approved', policyId: policy.id });
    const conv = (await call(people.elena, 'GET', '/conversations')).json().items[0];
    expect(conv.lastMessage).toMatchObject({ kind: 'System', body: 'Your estimate was approved. Your policy number is INS-4829.' });
  });

  it('racing approvals still make one policy', async () => {
    const id = await sentEstimate();
    const res = await Promise.all(Array.from({ length: 4 }, () => call(people.agentA, 'POST', `/agent/estimates/${id}/approve`)));
    expect(res.map((r) => r.statusCode)).toEqual([200, 200, 200, 200]);
    expect(new Set(res.map((r) => r.json().policy.id)).size).toBe(1);
    expect(await prisma.policy.count()).toBe(1);
    expect(await prisma.premiumScheduleItem.count()).toBe(240);
  });

  it('two estimates approved at once get different policy numbers', async () => {
    const a = await sentEstimate(people.elena);
    const b = await sentEstimate(people.paolo, { age: 45, coverageAmount: 1_000_000, termYears: 10 });
    const [ra, rb] = await Promise.all([call(people.agentA, 'POST', `/agent/estimates/${a}/approve`), call(people.agentA, 'POST', `/agent/estimates/${b}/approve`)]);
    expect([ra.statusCode, rb.statusCode]).toEqual([200, 200]);
    expect(new Set([ra.json().policy.policyNumber, rb.json().policy.policyNumber])).toEqual(new Set(['INS-4829', 'INS-4830']));
    expect(await prisma.premiumScheduleItem.count({ where: { policyId: rb.json().policy.id } })).toBe(120);
  });

  it('only a Sent estimate can be approved; a policy exists only from an approved estimate', async () => {
    const draft = (await call(people.elena, 'POST', '/estimates', { age: 30, coverageAmount: 2_000_000, termYears: 20 })).json().id;
    expect((await call(people.agentA, 'POST', `/agent/estimates/${draft}/approve`)).statusCode).toBe(404);
    const id = await sentEstimate();
    await call(people.agentA, 'POST', `/agent/estimates/${id}/request-changes`, { note: 'Lower it' });
    expect((await call(people.agentA, 'POST', `/agent/estimates/${id}/approve`)).statusCode).toBe(409);
    expect(await prisma.policy.count()).toBe(0);
  });

  it('request changes needs a note; the client sees it and can edit and resend', async () => {
    const id = await sentEstimate();
    expect((await call(people.agentA, 'POST', `/agent/estimates/${id}/request-changes`, { note: '   ' })).statusCode).toBe(400);
    expect((await call(people.agentA, 'POST', `/agent/estimates/${id}/request-changes`, {})).statusCode).toBe(400);
    const res = await call(people.agentA, 'POST', `/agent/estimates/${id}/request-changes`, { note: 'Please confirm your age.' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'ChangesRequested', reviewNote: 'Please confirm your age.' });
    expect((await call(people.elena, 'GET', `/estimates/${id}`)).json()).toMatchObject({ status: 'ChangesRequested', reviewNote: 'Please confirm your age.' });
    expect((await call(people.elena, 'PATCH', `/estimates/${id}`, { age: 31, coverageAmount: 2_000_000, termYears: 20 })).statusCode).toBe(200);
    expect((await call(people.elena, 'POST', `/estimates/${id}/send`)).json().status).toBe('Sent');
    expect((await call(people.agentA, 'POST', `/agent/estimates/${id}/approve`)).statusCode).toBe(200);
  });

  it("another agent's client is 404 and other roles get 403", async () => {
    const id = await sentEstimate();
    expect((await call(people.agentB, 'POST', `/agent/estimates/${id}/approve`)).statusCode).toBe(404);
    expect((await call(people.agentB, 'POST', `/agent/estimates/${id}/request-changes`, { note: 'x' })).statusCode).toBe(404);
    for (const who of [people.elena, people.manager, people.admin]) {
      expect((await call(who, 'GET', '/agent/estimates')).statusCode).toBe(403);
      expect((await call(who, 'POST', `/agent/estimates/${id}/approve`)).statusCode).toBe(403);
    }
  });
});
