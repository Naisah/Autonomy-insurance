// T038 policies and schedules against Postgres, plus the status lookup rule. DB suite skips without Postgres.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { manilaToday, statusOn } from '../../src/modules/policies/service.js';
import { bearer, fetchJwks, migrate, people, reachable, resetChat, testDbUrl, type Person } from '../chat/helpers.js';

const here = path.dirname(fileURLToPath(import.meta.url));

describe('status on a date', () => {
  const h = [
    { rewardStatus: 'Silver' as const, effectiveFrom: new Date('2026-10-01T02:00:00Z') },
    { rewardStatus: 'Gold' as const, effectiveFrom: new Date('2026-11-30T20:00:00Z') }, // Dec 1, 04:00 in Manila
  ];
  it('uses the latest row saved on or before the date, else Bronze', () => {
    expect(statusOn(h, new Date('2026-09-30T00:00:00Z'))).toBe('Bronze');
    expect(statusOn(h, new Date('2026-10-01T00:00:00Z'))).toBe('Silver');
    expect(statusOn(h, new Date('2026-11-30T00:00:00Z'))).toBe('Silver');
    expect(statusOn(h, new Date('2026-12-01T00:00:00Z'))).toBe('Gold');
    expect(statusOn([], new Date('2026-12-01T00:00:00Z'))).toBe('Bronze');
  });
  it('today is the Manila date', () => {
    expect(manilaToday(new Date('2026-12-19T17:00:00Z')).toISOString()).toBe('2026-12-20T00:00:00.000Z');
  });
});

const DB = testDbUrl('autonomy_core_policies_test');
const up = await reachable(DB);
if (!up) console.warn('policies suite skipped: Postgres not reachable. Run `docker compose up -d postgres`.');

type Prisma = import('@prisma/client').PrismaClient;
let prisma: Prisma;
let app: FastifyInstance;

const REWARD_FIELDS = ['rewardNote', 'rewardStatus', 'rewardPoints', 'payoutDelayDays', 'payoutDueDate', 'reasonLabel', 'effectiveDueDate'];
const call = (who: Person, method: 'GET' | 'POST', url: string, payload?: object) =>
  app.inject({ method, url, headers: bearer(who), ...(payload ? { payload } : {}) });
const day = (s: string) => new Date(`${s}T00:00:00Z`);

/** A policy for Elena whose schedule starts on [start] (moved there after approval). */
async function policyFor(start = '2026-11-01', termYears = 10) {
  const id = (await call(people.elena, 'POST', '/estimates', { age: 30, coverageAmount: 2_000_000, termYears })).json().id;
  await call(people.elena, 'POST', `/estimates/${id}/send`);
  const pol = (await call(people.agentA, 'POST', `/agent/estimates/${id}/approve`)).json().policy;
  const items = await prisma.premiumScheduleItem.findMany({ where: { policyId: pol.id }, orderBy: { sequence: 'asc' } });
  const s = day(start);
  for (const it of items) {
    await prisma.premiumScheduleItem.update({ where: { id: it.id }, data: { dueDate: new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + it.sequence - 1, 1)) } });
  }
  await prisma.policy.update({ where: { id: pol.id }, data: { startDate: s } });
  return pol.id as string;
}

describe.skipIf(!up)('policies (Postgres)', () => {
  beforeAll(async () => {
    migrate(DB);
    const { PrismaClient } = await import('@prisma/client');
    prisma = new PrismaClient();
    const { buildApp } = await import('../../src/app.js');
    const { estimateRoutes } = await import('../../src/modules/estimates/routes.js');
    const { estimateReviewRoutes } = await import('../../src/modules/estimate-review/routes.js');
    const { policyRoutes } = await import('../../src/modules/policies/routes.js');
    const { dashboardRoutes } = await import('../../src/modules/dashboard/routes.js');
    app = await buildApp({ modulesDir: path.join(here, 'no-modules') });
    for (const r of [estimateRoutes, estimateReviewRoutes, policyRoutes, dashboardRoutes]) await app.register(r({ fetch: fetchJwks, rateLimitMax: 100_000 }));
    await app.ready();
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  beforeEach(async () => {
    await prisma.$executeRawUnsafe('TRUNCATE TABLE "reward_effects", "reward_status_history", "premium_schedule_items", "policies", "estimates", "settings" CASCADE');
    await resetChat(prisma);
  });

  it('client list and detail; schedule total is term x 12', async () => {
    const id = await policyFor('2027-01-01', 10);
    const list = (await call(people.elena, 'GET', '/policies')).json();
    expect(list.items).toHaveLength(1);
    expect(list.items[0]).toMatchObject({ id, policyNumber: 'INS-4829', productName: '10-Year Term Life', agent: { fullName: 'Maya Santos' }, rewardStatus: 'Bronze', rewardNote: null, beneficiaries: [] });
    const sch = (await call(people.elena, 'GET', `/policies/${id}/schedule?limit=360`)).json();
    expect(sch.total).toBe(120);
    expect(sch.items).toHaveLength(120);
    expect(sch.items[0]).toMatchObject({ sequence: 1, dueDate: '2027-01-01', effectiveDueDate: '2027-01-01', displayStatus: 'Upcoming', reasonLabel: null, amount: list.items[0].monthlyPremium });
    const page = (await call(people.elena, 'GET', `/policies/${id}/schedule?from=2028-01-01&limit=2`)).json();
    expect(page.items.map((i: { dueDate: string }) => i.dueDate)).toEqual(['2028-01-01', '2028-02-01']);
  });

  it('extension follows the status on each due date; Overdue only past the extended date', async () => {
    const id = await policyFor('2026-11-01', 10);
    // Gold from Nov 20 (Manila): Nov 1 is Bronze, Dec 1 onward is Gold (+14).
    await prisma.rewardStatusHistory.create({ data: { clientUserId: people.elena.userId, period: '2026-10', rewardStatus: 'Gold', points: 450, effectiveFrom: new Date('2026-11-20T01:00:00Z') } });
    const today = manilaToday();
    const sch = (await call(people.elena, 'GET', `/policies/${id}/schedule?limit=4`)).json().items;
    expect(sch[0]).toMatchObject({ dueDate: '2026-11-01', effectiveDueDate: '2026-11-01', reasonLabel: null });
    expect(sch[1]).toMatchObject({ dueDate: '2026-12-01', effectiveDueDate: '2026-12-15', reasonLabel: 'Based on your Rewards activity' });
    for (const it of sch) {
      const passed = new Date(`${it.effectiveDueDate}T00:00:00Z`) < today;
      expect(it.displayStatus).toBe(passed ? 'Overdue' : 'Upcoming');
    }
    const pol = (await call(people.elena, 'GET', `/policies/${id}`)).json();
    expect(pol.rewardStatus).toBe('Gold');
    expect(pol.nextPayment.sequence).toBe(1);
    expect(pol.rewardNote).toBeNull(); // the next unpaid premium (Nov 1) was due while Bronze

    await call(people.elena, 'POST', `/policies/${id}/schedule/${sch[0].id}/pay`);
    const after = (await call(people.elena, 'GET', `/policies/${id}`)).json();
    expect(after.nextPayment).toMatchObject({ sequence: 2, effectiveDueDate: '2026-12-15' });
    expect(after.rewardNote).toBe('Due date extended by 14 days. Based on your Rewards activity.');
  });

  it('Platinum gives +21; applyEffects off gives none', async () => {
    const id = await policyFor('2027-01-01', 10);
    await prisma.rewardStatusHistory.create({ data: { clientUserId: people.elena.userId, period: '2026-11', rewardStatus: 'Platinum', points: 600, effectiveFrom: new Date('2026-12-01T00:00:00Z') } });
    expect((await call(people.elena, 'GET', `/policies/${id}/schedule?limit=1`)).json().items[0].effectiveDueDate).toBe('2027-01-22');
    await prisma.setting.create({ data: { key: 'reward.rules', value: { tiers: [{ status: 'Platinum', extensionDays: 21 }], applyEffects: false } } });
    expect((await call(people.elena, 'GET', `/policies/${id}/schedule?limit=1`)).json().items[0]).toMatchObject({ effectiveDueDate: '2027-01-01', reasonLabel: null });
  });

  it('demo pay marks Paid once; a second pay is 409', async () => {
    const id = await policyFor('2027-01-01');
    const item = (await call(people.elena, 'GET', `/policies/${id}/schedule?limit=1`)).json().items[0];
    const paid = await call(people.elena, 'POST', `/policies/${id}/schedule/${item.id}/pay`);
    expect(paid.statusCode).toBe(200);
    expect(paid.json()).toMatchObject({ displayStatus: 'Paid' });
    expect(paid.json().paidAt).toBeTruthy();
    expect((await call(people.elena, 'POST', `/policies/${id}/schedule/${item.id}/pay`)).statusCode).toBe(409);
  });

  it('another client gets 404; the agent sees original dates and no reward fields', async () => {
    const id = await policyFor('2026-11-01');
    await prisma.rewardStatusHistory.create({ data: { clientUserId: people.elena.userId, period: '2026-10', rewardStatus: 'Gold', points: 450, effectiveFrom: new Date('2026-10-20T00:00:00Z') } });
    expect((await call(people.paolo, 'GET', `/policies/${id}`)).statusCode).toBe(404);
    expect((await call(people.paolo, 'GET', `/policies/${id}/schedule`)).statusCode).toBe(404);
    const item = (await call(people.elena, 'GET', `/policies/${id}/schedule?limit=1`)).json().items[0];
    expect((await call(people.paolo, 'POST', `/policies/${id}/schedule/${item.id}/pay`)).statusCode).toBe(404);

    const staff = await call(people.agentA, 'GET', `/agent/clients/${people.elena.userId}/policies`);
    expect(staff.statusCode).toBe(200);
    expect(staff.json().items[0]).toMatchObject({ id, client: { fullName: 'Elena Rostova' }, nextDueDate: '2026-11-01', paidCount: 0 });
    for (const f of REWARD_FIELDS) expect(JSON.stringify(staff.json())).not.toContain(f);
    expect((await call(people.agentB, 'GET', `/agent/clients/${people.elena.userId}/policies`)).statusCode).toBe(404);
    expect((await call(people.agentA, 'GET', `/agent/clients/${people.agentB.userId}/policies`)).statusCode).toBe(404);
  });

  it('the client dashboard lists the policy, next payment and open estimates', async () => {
    const id = await policyFor('2027-01-01');
    await call(people.elena, 'POST', '/estimates', { age: 41, coverageAmount: 900_000, termYears: 30 });
    const d = (await call(people.elena, 'GET', '/dashboard')).json();
    expect(d.policies.map((x: { id: string }) => x.id)).toEqual([id]);
    expect(d.nextPayment).toMatchObject({ dueDate: '2027-01-01', displayStatus: 'Upcoming' });
    expect(d.draftEstimates).toHaveLength(1);
    expect(d.draftEstimates[0]).toMatchObject({ status: 'Draft', termYears: 30 });
    expect(d.rewardStatus).toBe('Bronze');
    const staff = (await call(people.agentA, 'GET', '/dashboard')).json();
    expect(staff.pendingEstimates).toBe(0);
  });

  it('roles: staff cannot read client policy routes; clients cannot read the agent route', async () => {
    for (const who of [people.agentA, people.manager, people.admin]) expect((await call(who, 'GET', '/policies')).statusCode).toBe(403);
    expect((await call(people.elena, 'GET', `/agent/clients/${people.elena.userId}/policies`)).statusCode).toBe(403);
  });
});
