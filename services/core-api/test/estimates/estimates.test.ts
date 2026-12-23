// T036 client estimates against Postgres, plus the premium vectors. DB suites skip without Postgres.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { breakdown, premiumCentavos, type Rate } from '../../src/modules/estimates/premium.js';
import { bearer, fetchJwks, migrate, people, reachable, resetChat, testDbUrl, type Person } from '../chat/helpers.js';

const here = path.dirname(fileURLToPath(import.meta.url));
type Vector = {
  age: number;
  coverageAmount: number;
  termYears: number;
  expectedCentavos: number;
  expectedMonthlyPremium: string;
  expectedBreakdown?: { base: string; ageAdjustment: string; termAdjustment: string; monthlyPremium: string };
};
const vectorFile = JSON.parse(readFileSync(path.resolve(here, '../../../../packages/contracts/test-vectors/premium.json'), 'utf8')) as {
  vectors: Vector[];
  customRate: { rate: Rate; vectors: Vector[] };
};
const vectors = vectorFile.vectors;
const custom = vectorFile.customRate;

describe('premium formula v1', () => {
  it('matches every shared vector', () => {
    expect(vectors.length).toBeGreaterThanOrEqual(20);
    for (const v of vectors) {
      expect(Number(premiumCentavos(v))).toBe(v.expectedCentavos);
      expect(breakdown(v).monthlyPremium).toBe(v.expectedMonthlyPremium);
    }
  });

  it('breakdown parts add up to the total, with no discount line', () => {
    for (const v of vectors) {
      const b = breakdown(v);
      const c = (s: string) => Math.round(Number(s) * 100);
      expect(c(b.base) + c(b.ageAdjustment) + c(b.termAdjustment)).toBe(c(b.monthlyPremium));
      expect(Object.keys(b).sort()).toEqual(['ageAdjustment', 'base', 'formulaVersion', 'monthlyPremium', 'termAdjustment']);
    }
    expect(breakdown({ age: 30, coverageAmount: 2_000_000, termYears: 20 }).monthlyPremium).toBe('1818.88');
  });

  it('an Admin-saved rate gives the shared custom-rate vectors', () => {
    expect(custom.vectors.length).toBeGreaterThanOrEqual(5);
    for (const v of custom.vectors) {
      expect(Number(premiumCentavos(v, custom.rate))).toBe(v.expectedCentavos);
      expect(breakdown(v, custom.rate)).toEqual({ ...v.expectedBreakdown, formulaVersion: custom.rate.formulaVersion });
    }
  });
});

const DB = testDbUrl('autonomy_core_estimates_test');
const up = await reachable(DB);
if (!up) console.warn('estimates suite skipped: Postgres not reachable. Run `docker compose up -d postgres`.');

type Prisma = import('@prisma/client').PrismaClient;
let prisma: Prisma;
let app: FastifyInstance;

const call = (who: Person, method: 'GET' | 'POST' | 'PATCH', url: string, payload?: object) =>
  app.inject({ method, url, headers: bearer(who), ...(payload ? { payload } : {}) });
const elenaInput = { age: 30, coverageAmount: 2_000_000, termYears: 20 };

describe.skipIf(!up)('estimates routes (Postgres)', () => {
  beforeAll(async () => {
    migrate(DB);
    const { PrismaClient } = await import('@prisma/client');
    prisma = new PrismaClient();
    const { buildApp } = await import('../../src/app.js');
    const { estimateRoutes } = await import('../../src/modules/estimates/routes.js');
    app = await buildApp({ modulesDir: path.join(here, 'no-modules') });
    await app.register(estimateRoutes({ fetch: fetchJwks, rateLimitMax: 100_000 }));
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

  it('preview and save agree with every vector', async () => {
    for (const v of vectors.slice(0, 25)) {
      const input = { age: v.age, coverageAmount: v.coverageAmount, termYears: v.termYears };
      const prev = await call(people.elena, 'POST', '/estimates/preview', input);
      expect(prev.statusCode).toBe(200);
      expect(prev.json().monthlyPremium).toBe(v.expectedMonthlyPremium);
    }
    const saved = await call(people.elena, 'POST', '/estimates', elenaInput);
    expect(saved.statusCode).toBe(201);
    expect(saved.json()).toMatchObject({ status: 'Draft', monthlyPremium: '1818.88', formulaVersion: 'v1', coverageAmount: 2_000_000, policyId: null });
    expect(saved.json().breakdown.monthlyPremium).toBe('1818.88');
  });

  it('out-of-range inputs give 400 with a message per field', async () => {
    const res = await call(people.elena, 'POST', '/estimates', { age: 17, coverageAmount: 100, termYears: 15 });
    expect(res.statusCode).toBe(400);
    const err = res.json().error;
    expect(err.code).toBe('VALIDATION');
    expect(Object.keys(err.fields).sort()).toEqual(['age', 'coverageAmount', 'termYears']);
    expect(err.fields.age).toBe('Age must be 18 to 65');
    expect((await call(people.elena, 'POST', '/estimates/preview', { age: 66, coverageAmount: 500_000, termYears: 10 })).statusCode).toBe(400);
  });

  it('a waiting client can save but not send', async () => {
    const saved = await call(people.waiting, 'POST', '/estimates', elenaInput);
    expect(saved.statusCode).toBe(201);
    const sent = await call(people.waiting, 'POST', `/estimates/${saved.json().id}/send`);
    expect(sent.statusCode).toBe(409);
    expect(sent.json().error.code).toBe('NO_AGENT_ASSIGNED');
  });

  it('edit only in Draft or ChangesRequested; send moves to Sent once', async () => {
    const id = (await call(people.elena, 'POST', '/estimates', elenaInput)).json().id;
    const edited = await call(people.elena, 'PATCH', `/estimates/${id}`, { age: 40, coverageAmount: 1_000_000, termYears: 10 });
    expect(edited.statusCode).toBe(200);
    expect(edited.json()).toMatchObject({ age: 40, status: 'Draft' });

    const sent = await call(people.elena, 'POST', `/estimates/${id}/send`);
    expect(sent.statusCode).toBe(200);
    expect(sent.json().status).toBe('Sent');
    expect(sent.json().sentAt).toBeTruthy();

    expect((await call(people.elena, 'PATCH', `/estimates/${id}`, elenaInput)).statusCode).toBe(409);
    expect((await call(people.elena, 'POST', `/estimates/${id}/send`)).statusCode).toBe(409);

    // ChangesRequested can be edited (back to Draft) and sent again; the note stays readable.
    await prisma.estimate.update({ where: { id }, data: { status: 'ChangesRequested', reviewNote: 'Lower the coverage' } });
    const again = await call(people.elena, 'PATCH', `/estimates/${id}`, { age: 40, coverageAmount: 800_000, termYears: 10 });
    expect(again.json()).toMatchObject({ status: 'Draft', reviewNote: 'Lower the coverage' });
    expect((await call(people.elena, 'POST', `/estimates/${id}/send`)).json().status).toBe('Sent');
  });

  it('the stored premium does not change when read later', async () => {
    const id = (await call(people.elena, 'POST', '/estimates', elenaInput)).json().id;
    await prisma.estimate.update({ where: { id }, data: { monthlyPremium: '1700.00', formulaVersion: 'v0' } });
    expect((await call(people.elena, 'GET', `/estimates/${id}`)).json()).toMatchObject({ monthlyPremium: '1700.00', formulaVersion: 'v0' });
  });

  it('a new Admin rate prices new saves and sends; saved estimates keep their price', async () => {
    const old = (await call(people.elena, 'POST', '/estimates', elenaInput)).json();
    const sentOld = (await call(people.elena, 'POST', '/estimates', elenaInput)).json();
    await call(people.elena, 'POST', `/estimates/${sentOld.id}/send`);
    await prisma.setting.upsert({
      where: { key: 'estimate.rate' },
      update: { value: { ...custom.rate } as Record<string, string | number> },
      create: { key: 'estimate.rate', value: { ...custom.rate } as Record<string, string | number> },
    });
    try {
      const v = custom.vectors.find((x) => x.age === 30 && x.coverageAmount === 2_000_000 && x.termYears === 20)!;
      expect((await call(people.elena, 'POST', '/estimates/preview', elenaInput)).json().monthlyPremium).toBe(v.expectedMonthlyPremium);
      const fresh = (await call(people.elena, 'POST', '/estimates', elenaInput)).json();
      expect(fresh).toMatchObject({ monthlyPremium: v.expectedMonthlyPremium, formulaVersion: custom.rate.formulaVersion });
      expect((await call(people.elena, 'GET', `/estimates/${old.id}`)).json()).toMatchObject({ monthlyPremium: '1818.88', formulaVersion: 'v1' });
      expect((await call(people.elena, 'GET', `/estimates/${sentOld.id}`)).json()).toMatchObject({ monthlyPremium: '1818.88', formulaVersion: 'v1' });
      // A draft is re-priced when it is sent.
      expect((await call(people.elena, 'POST', `/estimates/${old.id}/send`)).json()).toMatchObject({ monthlyPremium: v.expectedMonthlyPremium, formulaVersion: custom.rate.formulaVersion });
    } finally {
      await prisma.setting.deleteMany({ where: { key: 'estimate.rate' } });
    }
  });

  it('duplicate copies the inputs into a new Draft', async () => {
    const id = (await call(people.elena, 'POST', '/estimates', elenaInput)).json().id;
    await call(people.elena, 'POST', `/estimates/${id}/send`);
    const copy = await call(people.elena, 'POST', `/estimates/${id}/duplicate`);
    expect(copy.statusCode).toBe(201);
    expect(copy.json()).toMatchObject({ ...elenaInput, status: 'Draft', monthlyPremium: '1818.88' });
    expect(copy.json().id).not.toBe(id);
  });

  it('a client sees only their own estimates', async () => {
    const id = (await call(people.elena, 'POST', '/estimates', elenaInput)).json().id;
    await call(people.paolo, 'POST', '/estimates', elenaInput);
    expect((await call(people.paolo, 'GET', `/estimates/${id}`)).statusCode).toBe(404);
    expect((await call(people.paolo, 'PATCH', `/estimates/${id}`, elenaInput)).statusCode).toBe(404);
    expect((await call(people.paolo, 'POST', `/estimates/${id}/send`)).statusCode).toBe(404);
    expect((await call(people.paolo, 'GET', `/estimates/not-a-uuid`)).statusCode).toBe(404);
    const list = (await call(people.elena, 'GET', '/estimates')).json();
    expect(list.items.map((e: { id: string }) => e.id)).toEqual([id]);
    const drafts = (await call(people.elena, 'GET', '/estimates?status=Sent')).json();
    expect(drafts.items).toEqual([]);
  });

  it('staff roles get 403', async () => {
    for (const who of [people.agentA, people.manager, people.admin]) {
      expect((await call(who, 'GET', '/estimates')).statusCode).toBe(403);
      expect((await call(who, 'POST', '/estimates/preview', elenaInput)).statusCode).toBe(403);
    }
  });
});
