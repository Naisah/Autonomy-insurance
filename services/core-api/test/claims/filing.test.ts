// Client claim filing rules (spec 02 D1) against Postgres. Skips without Postgres.
// Guards two gaps found by hand: an amount like 0.001 rounded to 0 in the database and failed
// with 500, and a lapsed policy took claims. Also keeps D1 as written: a policy approved today
// starts on the 1st of next month, and a claim on it is still accepted.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bearer, fetchJwks, migrate, people, reachable, resetChat, testDbUrl } from '../chat/helpers.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const DB = testDbUrl('autonomy_core_claims_filing_test');
const up = await reachable(DB);
if (!up) console.warn('claims filing suite skipped: Postgres not reachable. Run `docker compose up -d postgres`.');

type Prisma = import('@prisma/client').PrismaClient;
let prisma: Prisma;
let app: FastifyInstance;
let policyId: string;

const file = (body: object) =>
  app.inject({ method: 'POST', url: '/claims', headers: bearer(people.elena), payload: { policyId, claimType: 'Disability', description: 'Hospital stay', ...body } });

describe.skipIf(!up)('client claim filing rules (Postgres)', () => {
  beforeAll(async () => {
    migrate(DB);
    const { PrismaClient } = await import('@prisma/client');
    prisma = new PrismaClient();
    const { buildApp } = await import('../../src/app.js');
    const { estimateRoutes } = await import('../../src/modules/estimates/routes.js');
    const { estimateReviewRoutes } = await import('../../src/modules/estimate-review/routes.js');
    const { claimsRoutes } = await import('../../src/modules/claims/routes.js');
    const { claimsReviewRoutes } = await import('../../src/modules/claims-review/routes.js');
    app = await buildApp({ modulesDir: path.join(here, 'no-modules') });
    for (const r of [estimateRoutes, estimateReviewRoutes, claimsRoutes, claimsReviewRoutes]) await app.register(r({ fetch: fetchJwks, rateLimitMax: 100_000 }));
    await app.ready();
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  beforeEach(async () => {
    await prisma.$executeRawUnsafe('TRUNCATE TABLE "claim_events", "claim_documents", "claims", "premium_schedule_items", "policies", "estimates" CASCADE');
    await resetChat(prisma);
    const est = (await app.inject({ method: 'POST', url: '/estimates', headers: bearer(people.elena), payload: { age: 30, coverageAmount: 2_000_000, termYears: 20 } })).json().id as string;
    await app.inject({ method: 'POST', url: `/estimates/${est}/send`, headers: bearer(people.elena) });
    policyId = (await app.inject({ method: 'POST', url: `/agent/estimates/${est}/approve`, headers: bearer(people.agentA) })).json().policy.id;
    // Older events below are covered: the policy is given an earlier start.
    await prisma.policy.update({ where: { id: policyId }, data: { startDate: new Date('2026-01-01T00:00:00Z') } });
  });

  // BUG-2026-12-25-1: an event before the policy started is not covered. A policy approved today
  // starts on the 1st of next month, so it takes no claims until then.
  it('refuses an event before the policy started; the start date itself is covered', async () => {
    await prisma.policy.update({ where: { id: policyId }, data: { startDate: new Date('2026-11-01T00:00:00Z') } });
    const before = await file({ eventDate: '2026-10-31', amountRequested: 1000 });
    expect(before.statusCode).toBe(400);
    expect(before.json().error.message).toBe('The event date is before your policy started on 2026-11-01, so it is not covered');
    expect((await file({ eventDate: '2026-11-01', amountRequested: 1000 })).statusCode).toBe(201);
  });

  it('a draft cannot be moved to a date before the policy started', async () => {
    await prisma.policy.update({ where: { id: policyId }, data: { startDate: new Date('2026-11-01T00:00:00Z') } });
    const id = (await file({ eventDate: '2026-11-02', amountRequested: 1000 })).json().id as string;
    const res = await app.inject({ method: 'PATCH', url: `/claims/${id}`, headers: bearer(people.elena), payload: { eventDate: '2026-10-01' } });
    expect(res.statusCode).toBe(400);
  });

  it('refuses amounts the database cannot store, with a message instead of 500', async () => {
    for (const amountRequested of [0.001, 10.005]) {
      const res = await file({ eventDate: '2026-07-01', amountRequested });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.message).toBe('Enter an amount of at least 0.01 with up to 2 decimals');
    }
    expect((await file({ eventDate: '2026-07-01', amountRequested: 1234.56 })).statusCode).toBe(201);
    expect(await prisma.claim.count()).toBe(1);
  });

  // The contract's Money type is a string ("1234.56"); the apps send numbers. Both are taken.
  it('takes the amount as a contract Money string as well as a number', async () => {
    const res = await file({ eventDate: '2026-07-01', amountRequested: '1234.56' as unknown as number });
    expect(res.statusCode).toBe(201);
    expect(res.json().amountRequested).toBe('1234.56');
    for (const bad of ['12,000', 'abc', '-5', '1.234']) {
      const r = await file({ eventDate: '2026-07-01', amountRequested: bad as unknown as number });
      expect(r.statusCode, bad).toBe(400);
    }
  });

  // Guards the race where an agent's Approve and Reject sent at once both succeeded: the claim
  // ended Approved with "Rejected" in its history, and repeats wrote duplicate history lines.
  it('one decision wins when several arrive at once; the others are told the claim changed', async () => {
    const filed = (await file({ eventDate: '2026-07-01', amountRequested: 1000 })).json();
    const submits = await Promise.all([1, 2, 3].map(() => app.inject({ method: 'POST', url: `/claims/${filed.id}/submit`, headers: bearer(people.elena) })));
    expect(submits.map((r) => r.statusCode)).toEqual([200, 200, 200]);
    const decide = (body: object) => app.inject({ method: 'POST', url: `/agent/claims/${filed.id}/decision`, headers: bearer(people.agentA), payload: body });
    expect((await decide({ action: 'StartReview' })).statusCode).toBe(200);
    const both = await Promise.all([decide({ action: 'Approve', amountApproved: 900 }), decide({ action: 'Reject', note: 'No' }), decide({ action: 'Approve', amountApproved: 900 })]);
    const codes = both.map((r) => r.statusCode).sort();
    expect(codes).toEqual([200, 409, 409]);
    expect(both.find((r) => r.statusCode === 409)!.json().error.message).toMatch(/changed while you were working on it/);
    const events = await prisma.claimEvent.findMany({ where: { claimId: filed.id }, orderBy: { createdAt: 'asc' } });
    expect(events.map((e) => e.toStatus)).toEqual(['Draft', 'Submitted', 'UnderReview', both.find((r) => r.statusCode === 200)!.json().status]);
  });

  it('refuses a new claim on a lapsed policy', async () => {
    await prisma.policy.update({ where: { id: policyId }, data: { status: 'Lapsed' } });
    const res = await file({ eventDate: '2026-07-01', amountRequested: 1000 });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.message).toBe('Claims can only be filed on an active policy');
  });

  // Review of the draft and documents steps (BUG-2026-12-24-9).
  const draft = async () => (await file({ eventDate: '2026-07-01', amountRequested: 1000 })).json().id as string;
  const doc = { fileName: 'bill.pdf', fileSizeBytes: 2048, mimeType: 'application/pdf' };

  it('a draft whose policy lapsed since cannot be submitted, and gets no number', async () => {
    const id = await draft();
    await prisma.policy.update({ where: { id: policyId }, data: { status: 'Lapsed' } });
    const res = await app.inject({ method: 'POST', url: `/claims/${id}/submit`, headers: bearer(people.elena) });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.message).toMatch(/no longer active/);
    expect(await prisma.claim.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'Draft', claimNumber: null });
  });

  it("another client's draft cannot be read, changed, given documents or submitted", async () => {
    const id = await draft();
    const other = bearer(people.bianca);
    expect((await app.inject({ url: `/claims/${id}`, headers: other })).statusCode).toBe(404);
    expect((await app.inject({ method: 'PATCH', url: `/claims/${id}`, headers: other, payload: { description: 'x' } })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: `/claims/${id}/documents`, headers: other, payload: doc })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: `/claims/${id}/submit`, headers: other })).statusCode).toBe(404);
    expect(await prisma.claimDocument.count()).toBe(0);
  });

  it('documents are added only to a Draft or a claim that needs information, at most 10', async () => {
    const id = await draft();
    for (let i = 0; i < 10; i++) {
      expect((await app.inject({ method: 'POST', url: `/claims/${id}/documents`, headers: bearer(people.elena), payload: doc })).statusCode).toBe(201);
    }
    const eleventh = await app.inject({ method: 'POST', url: `/claims/${id}/documents`, headers: bearer(people.elena), payload: doc });
    expect(eleventh.statusCode).toBe(400);
    await app.inject({ method: 'POST', url: `/claims/${id}/submit`, headers: bearer(people.elena) });
    const late = await app.inject({ method: 'POST', url: `/claims/${id}/documents`, headers: bearer(people.elena), payload: doc });
    expect(late.statusCode).toBe(409);
    expect(await prisma.claimDocument.count({ where: { claimId: id } })).toBe(10);
  });
});
