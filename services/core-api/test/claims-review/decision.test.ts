// T041 agent claim decisions against Postgres. Skips without Postgres.
// Guards the bug where Approve sent a field the Claim table does not have, so every approval failed with 500.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bearer, fetchJwks, migrate, people, reachable, resetChat, testDbUrl, type Person } from '../chat/helpers.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const DB = testDbUrl('autonomy_core_claims_review_test');
const up = await reachable(DB);
if (!up) console.warn('claims decision suite skipped: Postgres not reachable. Run `docker compose up -d postgres`.');

type Prisma = import('@prisma/client').PrismaClient;
let prisma: Prisma;
let app: FastifyInstance;

const call = (who: Person, method: 'GET' | 'POST', url: string, payload?: object) =>
  app.inject({ method, url, headers: bearer(who), ...(payload ? { payload } : {}) });

async function submittedClaim(): Promise<string> {
  const est = (await call(people.elena, 'POST', '/estimates', { age: 30, coverageAmount: 2_000_000, termYears: 20 })).json().id as string;
  await call(people.elena, 'POST', `/estimates/${est}/send`);
  const { policy } = (await call(people.agentA, 'POST', `/agent/estimates/${est}/approve`)).json();
  const claim = await prisma.claim.create({
    data: {
      claimNumber: 'CLM-9001',
      clientUserId: people.elena.userId,
      policyId: policy.id,
      claimType: 'Disability',
      eventDate: new Date('2026-12-10T00:00:00Z'),
      amountRequested: 50_000,
      description: 'Hospital stay',
      status: 'Submitted',
      submittedAt: new Date(),
      assignedAgentUserId: people.agentA.userId,
    },
  });
  return claim.id;
}

describe.skipIf(!up)('agent claim decisions (Postgres)', () => {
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
  });

  it('approve takes the amount as a contract Money string ("40000.00")', async () => {
    const id = await submittedClaim();
    await call(people.agentA, 'POST', `/agent/claims/${id}/decision`, { action: 'StartReview' });
    const res = await call(people.agentA, 'POST', `/agent/claims/${id}/decision`, { action: 'Approve', amountApproved: '40000.00' });
    expect(res.statusCode).toBe(200);
    expect(res.json().amountApproved).toBe('40000.00');
  });

  it('approve sets the payout date for the client only, and records when it was decided', async () => {
    const id = await submittedClaim();
    expect((await call(people.agentA, 'POST', `/agent/claims/${id}/decision`, { action: 'StartReview' })).statusCode).toBe(200);
    const res = await call(people.agentA, 'POST', `/agent/claims/${id}/decision`, { action: 'Approve', amountApproved: 40_000 });
    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe('Approved');
    expect(JSON.stringify(res.json())).not.toContain('payoutDueDate');

    const row = await prisma.claim.findUniqueOrThrow({ where: { id } });
    expect(row.decidedAt).toBeInstanceOf(Date);
    expect(row.payoutDueDate).toBeInstanceOf(Date);

    const client = (await call(people.elena, 'GET', `/claims/${id}`)).json();
    expect(client.payoutDueDate).toMatch(/^\d{4}-\d{2}-\d{2}/);
  });

  it('mark paid records when it was paid', async () => {
    const id = await submittedClaim();
    await call(people.agentA, 'POST', `/agent/claims/${id}/decision`, { action: 'Approve' });
    expect((await call(people.agentA, 'POST', `/agent/claims/${id}/decision`, { action: 'MarkPaid' })).statusCode).toBe(200);
    expect((await prisma.claim.findUniqueOrThrow({ where: { id } })).paidAt).toBeInstanceOf(Date);
  });

  // Guards the bug where claim numbers came from the clock (CLM-558897): spec 04 numbers them in order from CLM-1042.
  it('numbers claims at submit, in order from CLM-1042, also when several are submitted at once', async () => {
    const est = (await call(people.elena, 'POST', '/estimates', { age: 30, coverageAmount: 2_000_000, termYears: 20 })).json().id as string;
    await call(people.elena, 'POST', `/estimates/${est}/send`);
    const { policy } = (await call(people.agentA, 'POST', `/agent/estimates/${est}/approve`)).json();
    // A new policy starts next month; the claim below is for an event after an earlier start.
    await prisma.policy.update({ where: { id: policy.id }, data: { startDate: new Date('2026-01-01T00:00:00Z') } });
    const body = { policyId: policy.id, claimType: 'Disability', eventDate: '2026-12-01', amountRequested: 10_000, description: 'Hospital stay' };
    const draft = async () => {
      const r = await call(people.elena, 'POST', '/claims', body);
      expect(r.statusCode).toBe(201);
      // Spec 02 D1 and spec 04: a draft has no number yet.
      expect(r.json().claimNumber).toBeNull();
      return r.json().id as string;
    };
    const first = await call(people.elena, 'POST', `/claims/${await draft()}/submit`);
    expect(first.json().claimNumber).toBe('CLM-1042');
    const ids = [await draft(), await draft(), await draft()];
    const many = await Promise.all(ids.map((id) => call(people.elena, 'POST', `/claims/${id}/submit`)));
    expect(many.map((r) => r.statusCode)).toEqual([200, 200, 200]);
    expect(many.map((r) => r.json().claimNumber).sort()).toEqual(['CLM-1043', 'CLM-1044', 'CLM-1045']);
    // A repeated submit keeps its number.
    expect((await call(people.elena, 'POST', `/claims/${ids[0]}/submit`)).json().claimNumber).toBe(many[0]!.json().claimNumber);
  });

  // Guards an approval of 0.001 being stored as 0.00 (the column keeps 2 decimals), and the
  // contract's 1000-character limit on decision and reply notes (the code allowed 2000).
  it('refuses fractions of a centavo and notes over 1000 characters', async () => {
    const id = await submittedClaim();
    const tiny = await call(people.agentA, 'POST', `/agent/claims/${id}/decision`, { action: 'Approve', amountApproved: 0.001 });
    expect(tiny.statusCode).toBe(400);
    const long = await call(people.agentA, 'POST', `/agent/claims/${id}/decision`, { action: 'RequestInfo', note: 'x'.repeat(1001) });
    expect(long.statusCode).toBe(400);
    expect((await prisma.claim.findUniqueOrThrow({ where: { id } })).status).toBe('Submitted');

    expect((await call(people.agentA, 'POST', `/agent/claims/${id}/decision`, { action: 'RequestInfo', note: 'x'.repeat(1000) })).statusCode).toBe(200);
    expect((await call(people.elena, 'POST', `/claims/${id}/reply`, { note: 'y'.repeat(1001) })).statusCode).toBe(400);
    expect((await call(people.elena, 'POST', `/claims/${id}/reply`, { note: 'y'.repeat(1000) })).statusCode).toBe(200);
  });

  // Guards "Invalid state for Reject": the agent saw it when the claim had moved on in another tab.
  it('a decision the claim has moved past says where the claim is', async () => {
    const id = await submittedClaim();
    expect((await call(people.agentA, 'POST', `/agent/claims/${id}/decision`, { action: 'Approve' })).statusCode).toBe(200);
    const late = await call(people.agentA, 'POST', `/agent/claims/${id}/decision`, { action: 'Reject', note: 'Not covered' });
    expect(late.statusCode).toBe(409);
    expect(late.json().error.message).toBe("This claim is approved now, so you can't reject it. Reload to see where it is now.");
  });
});
