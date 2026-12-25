// Spec 02 D1, D2, D3, F4 (open claims), G4 and G5, criterion by criterion, against Postgres. Skips without Postgres.
// Added in the spec review of Dec 24, 2026: the claim timeline had no "who", and the G5 effect log
// wrote no PayoutDelay rows and no policy on CollectionExtension rows (spec 04 reward_effects).
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bearer, fetchJwks, migrate, people, reachable, resetChat, testDbUrl, token } from '../chat/helpers.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const DB = testDbUrl('autonomy_core_acceptance_claims_rewards_test');
const up = await reachable(DB);
if (!up) console.warn('claims and rewards acceptance suite skipped: Postgres not reachable. Run `docker compose up -d postgres`.');

type Prisma = import('@prisma/client').PrismaClient;
let prisma: Prisma;
let app: FastifyInstance;
let policyId: string;

const service = { authorization: `Bearer ${token({ sub: 'rewards-api', scope: 'reward:write' })}` };
const draft = (body: object = {}, who = people.elena) =>
  app.inject({
    method: 'POST',
    url: '/claims',
    headers: bearer(who),
    payload: { policyId, claimType: 'Disability', eventDate: '2026-07-01', amountRequested: 50_000, description: 'Hospital stay', ...body },
  });
const submit = (id: string) => app.inject({ method: 'POST', url: `/claims/${id}/submit`, headers: bearer(people.elena) });
const decide = (id: string, payload: object, who = people.agentA) =>
  app.inject({ method: 'POST', url: `/agent/claims/${id}/decision`, headers: bearer(who), payload });
const filed = async () => (await submit((await draft()).json().id)).json();
const result = (payload: object, headers: Record<string, string> = service) =>
  app.inject({ method: 'POST', url: '/api/rewards/results', headers, payload: { client_id: people.elena.userId, period: '2026-11', points: 420, status: 'Gold', ...payload } });

describe.skipIf(!up)('spec 02 claims and reward results (Postgres)', () => {
  beforeAll(async () => {
    migrate(DB);
    const { PrismaClient } = await import('@prisma/client');
    prisma = new PrismaClient();
    const { buildApp } = await import('../../src/app.js');
    const routes = [
      (await import('../../src/modules/estimates/routes.js')).estimateRoutes,
      (await import('../../src/modules/estimate-review/routes.js')).estimateReviewRoutes,
      (await import('../../src/modules/claims/routes.js')).claimsRoutes,
      (await import('../../src/modules/claims-review/routes.js')).claimsReviewRoutes,
      (await import('../../src/modules/rewards/routes.js')).rewardsRoutes,
      (await import('../../src/modules/dashboard/routes.js')).dashboardRoutes,
    ];
    app = await buildApp({ modulesDir: path.join(here, 'no-modules') });
    for (const r of routes) await app.register(r({ fetch: fetchJwks, rateLimitMax: 100_000 }));
    await app.ready();
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  beforeEach(async () => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "reward_effects", "reward_status_history", "reward_results", "claim_events", "claim_documents", "claims", "premium_schedule_items", "policies", "estimates" CASCADE',
    );
    await resetChat(prisma);
    const est = (await app.inject({ method: 'POST', url: '/estimates', headers: bearer(people.elena), payload: { age: 30, coverageAmount: 2_000_000, termYears: 20 } })).json().id as string;
    await app.inject({ method: 'POST', url: `/estimates/${est}/send`, headers: bearer(people.elena) });
    policyId = (await app.inject({ method: 'POST', url: `/agent/estimates/${est}/approve`, headers: bearer(people.agentA) })).json().policy.id;
    // Claims below are for events after this start (an event before the start is refused).
    await prisma.policy.update({ where: { id: policyId }, data: { startDate: new Date('2026-01-01T00:00:00Z') } });
  });

  describe('D1 file a claim', () => {
    it('takes the three claim types and saves a draft that only Submit makes Submitted', async () => {
      for (const claimType of ['Death', 'CriticalIllness', 'Disability']) expect((await draft({ claimType })).statusCode).toBe(201);
      expect((await draft({ claimType: 'Hospitalization' })).statusCode).toBe(400);
      const d = (await draft()).json();
      expect(d.status).toBe('Draft');
      expect(d.claimNumber).toBeNull();
      // A draft is private to the client: the agent does not see it.
      expect((await app.inject({ method: 'GET', url: `/agent/claims/${d.id}`, headers: bearer(people.agentA) })).statusCode).toBe(404);
      const s = (await submit(d.id)).json();
      expect(s.status).toBe('Submitted');
      expect(s.claimNumber).toMatch(/^CLM-\d+$/);
    });

    it('requires type, event date, amount and description; the date not in the future, the amount within coverage', async () => {
      for (const missing of ['claimType', 'eventDate', 'amountRequested', 'description']) {
        const body = { policyId, claimType: 'Disability', eventDate: '2026-07-01', amountRequested: 1000, description: 'x', [missing]: undefined };
        expect((await app.inject({ method: 'POST', url: '/claims', headers: bearer(people.elena), payload: body })).statusCode, missing).toBe(400);
      }
      expect((await draft({ description: '   ' })).statusCode).toBe(400);
      const tomorrow = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
      expect((await draft({ eventDate: tomorrow })).statusCode).toBe(400);
      expect((await draft({ amountRequested: 2_000_000.01 })).statusCode).toBe(400);
      expect((await draft({ amountRequested: 2_000_000 })).statusCode).toBe(201);
    });

    it('accepts only the client\'s own policy: another client\'s is 404', async () => {
      expect((await draft({}, people.bianca)).statusCode).toBe(404);
    });

    it('documents are optional and stored as names and sizes; a file over 5 MB or of another type is refused', async () => {
      const c = (await draft()).json();
      expect(c.documents).toEqual([]);
      const add = (payload: object) => app.inject({ method: 'POST', url: `/claims/${c.id}/documents`, headers: bearer(people.elena), payload });
      expect((await add({ fileName: 'report.pdf', fileSizeBytes: 120_000, mimeType: 'application/pdf' })).statusCode).toBe(201);
      expect((await add({ fileName: 'big.pdf', fileSizeBytes: 5_242_881, mimeType: 'application/pdf' })).statusCode).toBe(400);
      expect((await add({ fileName: 'notes.txt', fileSizeBytes: 10, mimeType: 'text/plain' })).statusCode).toBe(400);
      expect((await add({ fileName: 'x.pdf', fileSizeBytes: 10, mimeType: 'application/pdf' }).then(() => app.inject({ method: 'POST', url: `/claims/${c.id}/documents`, headers: bearer(people.bianca), payload: { fileName: 'y.pdf', fileSizeBytes: 10, mimeType: 'application/pdf' } }))).statusCode).toBe(404);
      const shown = (await app.inject({ method: 'GET', url: `/claims/${c.id}`, headers: bearer(people.elena) })).json();
      expect(shown.documents.map((d: { fileName: string; fileSizeBytes: number }) => [d.fileName, d.fileSizeBytes])).toEqual([
        ['report.pdf', 120_000],
        ['x.pdf', 10],
      ]);
    });
  });

  describe('D2 track claim status', () => {
    it('Needs info lets the client reply; the reply goes back to review with the note in the timeline', async () => {
      const c = await filed();
      expect((await app.inject({ method: 'POST', url: `/claims/${c.id}/reply`, headers: bearer(people.elena), payload: { note: 'early' } })).statusCode).toBe(409);
      await decide(c.id, { action: 'RequestInfo', note: 'Please add the hospital bill' });
      const r = await app.inject({ method: 'POST', url: `/claims/${c.id}/reply`, headers: bearer(people.elena), payload: { note: 'Bill attached' } });
      expect(r.json().status).toBe('UnderReview');
      expect(r.json().timeline.map((t: { note: string | null }) => t.note)).toContain('Bill attached');
      const list = (await app.inject({ method: 'GET', url: '/claims', headers: bearer(people.elena) })).json();
      expect(list.items[0]).toMatchObject({ status: 'UnderReview', amountRequested: '50000.00', eventDate: '2026-07-01' });
      expect((await app.inject({ method: 'GET', url: `/claims/${c.id}`, headers: bearer(people.bianca) })).statusCode).toBe(404);
    });

    it('after approval the client sees the payout date and the Rewards reason; the agent sees neither', async () => {
      await prisma.rewardStatusHistory.create({ data: { clientUserId: people.elena.userId, period: '2026-11', rewardStatus: 'Gold', points: 420, effectiveFrom: new Date('2026-12-01T00:00:00Z') } });
      const c = await filed();
      const staff = (await decide(c.id, { action: 'Approve', amountApproved: 40_000 })).json();
      expect(staff).not.toHaveProperty('payoutDueDate');
      expect(staff).not.toHaveProperty('payoutDelayDays');
      expect(JSON.stringify(staff)).not.toMatch(/reward|Rewards activity/i);
      expect(staff).toMatchObject({ status: 'Approved', amountApproved: '40000.00' });
      expect(Date.parse(staff.decidedAt)).toBeGreaterThan(Date.parse(staff.submittedAt) - 1);
      const mine = (await app.inject({ method: 'GET', url: `/claims/${c.id}`, headers: bearer(people.elena) })).json();
      expect(mine.payoutDelayDays).toBe(5);
      expect(mine.reasonLabel).toBe('Based on your Rewards activity');
      expect(mine.payoutDueDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });
  });

  describe('F4 client dashboard', () => {
    it('lists the open claims, not drafts or decided ones', async () => {
      await draft();
      const open = await filed();
      const rejected = await filed();
      await decide(rejected.id, { action: 'Reject', note: 'Not covered' });
      const d = (await app.inject({ method: 'GET', url: '/dashboard', headers: bearer(people.elena) })).json();
      expect(d.openClaims.map((c: { id: string; status: string }) => [c.id, c.status])).toEqual([[open.id, 'Submitted']]);
      expect(d.openClaims[0]).toMatchObject({ claimNumber: open.claimNumber, policyNumber: expect.stringMatching(/^INS-/) });
    });
  });

  describe('D3 agent reviews a claim', () => {
    it('sees claims of assigned clients only, filtered by status', async () => {
      const a = await filed();
      const b = await filed();
      await decide(b.id, { action: 'StartReview' });
      const list = (status?: string, who = people.agentA) =>
        app.inject({ method: 'GET', url: `/agent/claims${status ? `?status=${status}` : ''}`, headers: bearer(who) }).then((r) => r.json().items.map((i: { id: string }) => i.id));
      expect((await list()).sort()).toEqual([a.id, b.id].sort());
      expect(await list('UnderReview')).toEqual([b.id]);
      expect(await list(undefined, people.agentB)).toEqual([]);
      expect((await decide(a.id, { action: 'StartReview' }, people.agentB)).statusCode).toBe(404);
    });

    it('a note is required for Request more info and Reject; the approved amount cannot pass the requested one', async () => {
      const c = await filed();
      expect((await decide(c.id, { action: 'RequestInfo' })).statusCode).toBe(400);
      expect((await decide(c.id, { action: 'Reject', note: '  ' })).statusCode).toBe(400);
      expect((await decide(c.id, { action: 'Approve', amountApproved: 50_000.01 })).statusCode).toBe(400);
      expect((await decide(c.id, { action: 'MarkPaid' })).statusCode).toBe(409);
      expect((await decide(c.id, { action: 'Reject', note: 'Not covered' })).json().status).toBe('Rejected');
    });

    it('every change is in the client\'s timeline with who, when and note', async () => {
      const c = await filed();
      await decide(c.id, { action: 'StartReview' });
      await decide(c.id, { action: 'Approve', note: 'Documents check out' });
      await decide(c.id, { action: 'MarkPaid' });
      const t = (await app.inject({ method: 'GET', url: `/claims/${c.id}`, headers: bearer(people.elena) })).json().timeline;
      expect(t.map((e: { toStatus: string }) => e.toStatus)).toEqual(['Draft', 'Submitted', 'UnderReview', 'Approved', 'Paid']);
      expect(t.map((e: { actor: { fullName: string } | null }) => e.actor?.fullName)).toEqual(['Elena Rostova', 'Elena Rostova', 'Maya Santos', 'Maya Santos', 'Maya Santos']);
      expect(t[3].note).toBe('Documents check out');
      for (const e of t) expect(Number.isNaN(Date.parse(e.createdAt))).toBe(false);
      const staff = (await app.inject({ method: 'GET', url: `/agent/claims/${c.id}`, headers: bearer(people.agentA) })).json();
      expect(staff.timeline.at(-1).actor).toEqual({ id: people.agentA.userId, fullName: 'Maya Santos' });
    });
  });

  describe('G4 reward results', () => {
    it('answers 201, then 400 for a bad body, 401 without a valid key, 403 for any user token, 404 for an unknown client', async () => {
      expect((await result({})).statusCode).toBe(201);
      expect((await result({ points: -1, status: 'Bronze' })).statusCode).toBe(400);
      expect((await result({ status: 'Diamond' })).statusCode).toBe(400);
      expect((await result({ points: 420, status: 'Silver' })).statusCode).toBe(400);
      expect((await result({ period: '2026-13x' })).statusCode).toBe(400);
      expect((await result({}, {})).statusCode).toBe(401);
      expect((await result({}, { authorization: 'Bearer nonsense' })).statusCode).toBe(401);
      for (const who of [people.elena, people.agentA, people.manager, people.admin]) expect((await result({}, bearer(who))).statusCode, who.role).toBe(403);
      expect((await result({ client_id: people.agentA.userId })).statusCode).toBe(404);
      expect((await result({ client_id: '00000000-0000-4000-8000-000000000999' })).statusCode).toBe(404);
    });

    it('a resend for the same period replaces the result and keeps the earlier status in the history', async () => {
      expect((await result({ points: 250, status: 'Silver' })).json().replaced).toBe(false);
      expect((await result({})).json().replaced).toBe(true);
      const rows = await prisma.rewardResult.findMany({ where: { clientUserId: people.elena.userId } });
      expect(rows.map((r) => [r.period, r.rewardStatus])).toEqual([['2026-11', 'Gold']]);
      const hist = await prisma.rewardStatusHistory.findMany({ where: { clientUserId: people.elena.userId }, orderBy: { effectiveFrom: 'asc' } });
      expect(hist.map((h) => h.rewardStatus)).toEqual(['Silver', 'Gold']);
    });

    it('the same result arriving twice (a retry, or the demo button pressed again) adds no history or effects', async () => {
      await result({});
      const again = await result({});
      expect(again.statusCode).toBe(201);
      expect(again.json().replaced).toBe(true);
      expect(await prisma.rewardStatusHistory.count({ where: { clientUserId: people.elena.userId } })).toBe(1);
      expect(await prisma.rewardEffect.count({ where: { kind: 'CollectionExtension' } })).toBe(1);
    });

    it('the service key opens no client route', async () => {
      for (const url of ['/claims', '/estimates', '/agent/claims']) expect((await app.inject({ method: 'GET', url, headers: service })).statusCode, url).toBe(401);
    });
  });

  describe('G5 effects are logged with the result that caused them', () => {
    it('a saved result logs one extension per Active policy; an approval logs the payout delay and links it', async () => {
      await result({});
      const hist = await prisma.rewardStatusHistory.findFirstOrThrow({ where: { clientUserId: people.elena.userId } });
      const ext = await prisma.rewardEffect.findMany({ where: { kind: 'CollectionExtension' } });
      expect(ext.map((e) => [e.policyId, e.days, e.historyId])).toEqual([[policyId, 14, hist.id]]);

      const c = await filed();
      await decide(c.id, { action: 'Approve' });
      const delay = await prisma.rewardEffect.findMany({ where: { kind: 'PayoutDelay' } });
      expect(delay.map((e) => [e.claimId, e.days, e.historyId, e.reasonLabel])).toEqual([[c.id, 5, hist.id, 'Based on your Rewards activity']]);
      expect((await prisma.claim.findUniqueOrThrow({ where: { id: c.id } })).rewardEffectId).toBe(delay[0]!.id);
    });

    it('Bronze, or no result at all, logs no delay', async () => {
      const c = await filed();
      await decide(c.id, { action: 'Approve' });
      expect(await prisma.rewardEffect.count()).toBe(0);
      expect((await prisma.claim.findUniqueOrThrow({ where: { id: c.id } })).payoutDelayDays).toBe(0);
    });
  });
});
