// Client claim filing rules (spec 02 D1) against Postgres. Skips without Postgres.
// Guards three gaps found by hand: an event before the policy started was accepted, an amount
// like 0.001 rounded to 0 in the database and failed with 500, and a lapsed policy took claims.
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
    await prisma.policy.update({ where: { id: policyId }, data: { startDate: new Date('2026-06-01T00:00:00Z') } });
  });

  it('refuses an event before the policy started, naming the start date', async () => {
    const res = await file({ eventDate: '2026-05-31', amountRequested: 1000 });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.message).toBe('Event date cannot be before the policy started (2026-06-01)');
    expect((await file({ eventDate: '2026-06-01', amountRequested: 1000 })).statusCode).toBe(201);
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
});
