// Admin settings against Postgres (spec 04 section 7: keys `assignment`, `estimate.rate`). Skips without Postgres.
// Guards the bug where the route used the key `assignment.default`, which settings_key_check rejects, so Save failed with 500.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bearer, fetchJwks, migrate, people, reachable, resetChat, testDbUrl } from '../chat/helpers.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const DB = testDbUrl('autonomy_core_settings_test');
const up = await reachable(DB);
if (!up) console.warn('settings suite skipped: Postgres not reachable. Run `docker compose up -d postgres`.');

type Prisma = import('@prisma/client').PrismaClient;
let prisma: Prisma;
let app: FastifyInstance;

// Stub of auth: the token endpoint and PUT /internal/settings/assignment.
const authCalls: unknown[] = [];
let authUp = true;
const servicesFetch = (async (url: string | URL, init: RequestInit = {}) => {
  if (!authUp) throw new TypeError('fetch failed');
  if (String(url).endsWith('/service/token')) return new Response(JSON.stringify({ accessToken: 'svc' }), { status: 200 });
  authCalls.push({ url: String(url), method: init.method, auth: (init.headers as Record<string, string>).authorization, body: JSON.parse(String(init.body)) });
  return new Response(JSON.stringify({ defaultMaxClients: 0, agentsUpdated: 0, served: 0 }), { status: 200 });
}) as typeof fetch;

describe.skipIf(!up)('assignment setting (Postgres)', () => {
  beforeAll(async () => {
    migrate(DB);
    const { PrismaClient } = await import('@prisma/client');
    prisma = new PrismaClient();
    const { buildApp } = await import('../../src/app.js');
    const { settingsRoutes } = await import('../../src/modules/settings/routes.js');
    app = await buildApp({ modulesDir: path.join(here, 'no-modules') });
    await app.register(settingsRoutes({ fetch: fetchJwks, rateLimitMax: 100_000, servicesFetch }));
    await app.ready();
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  beforeEach(async () => {
    await prisma.$executeRawUnsafe('TRUNCATE TABLE "settings"');
    authCalls.length = 0;
    authUp = true;
    await resetChat(prisma);
  });

  it('Admin saves the default client limit under the `assignment` key and reads it back', async () => {
    const put = await app.inject({ method: 'PUT', url: '/settings/assignment', headers: bearer(people.admin), payload: { defaultMaxClients: 12 } });
    expect(put.statusCode).toBe(200);
    expect((await prisma.setting.findUniqueOrThrow({ where: { key: 'assignment' } })).value).toEqual({ defaultMaxClients: 12 });
    const get = await app.inject({ url: '/settings/assignment', headers: bearer(people.admin) });
    expect(get.json()).toEqual({ defaultMaxClients: 12 });
    // Spec 02 F3: the limit takes effect in auth, which assigns the clients.
    expect(authCalls).toEqual([
      { url: expect.stringMatching(/\/internal\/settings\/assignment$/), method: 'PUT', auth: 'Bearer svc', body: { defaultMaxClients: 12 } },
    ]);
  });

  it('auth down: the limit is not saved, so core-api and auth never disagree', async () => {
    authUp = false;
    const put = await app.inject({ method: 'PUT', url: '/settings/assignment', headers: bearer(people.admin), payload: { defaultMaxClients: 12 } });
    expect(put.statusCode).toBe(500);
    expect(put.json().error.message).toMatch(/limit was not changed/);
    expect(await prisma.setting.findUnique({ where: { key: 'assignment' } })).toBeNull();
  });

  it('reads the seeded `assignment` row', async () => {
    await prisma.setting.create({ data: { key: 'assignment', value: { defaultMaxClients: 9 } } });
    expect((await app.inject({ url: '/settings/assignment', headers: bearer(people.admin) })).json()).toEqual({ defaultMaxClients: 9 });
  });

  // Guards the bug where PUT /settings/estimate-rate took `baseRatePer1000` instead of the contract's
  // EstimateRateInput, so the Admin Settings page got 400 on every save.
  const rate = { baseRate: 0.75, ageFactorPerYear: 0.03, ageFreeUntil: 26, termFactorPerYear: 0.01 };

  it('GET estimate-rate returns the contract shape when nothing is saved', async () => {
    const r = await app.inject({ url: '/settings/estimate-rate', headers: bearer(people.admin) });
    expect(r.json()).toMatchObject({ baseRate: 0.7, ageFactorPerYear: 0.032, ageFreeUntil: 25, termFactorPerYear: 0.012, formulaVersion: 'v1' });
  });

  it('Admin saves the estimate rate with the contract body and gets the next formula version', async () => {
    await prisma.setting.create({ data: { key: 'estimate.rate', value: { baseRate: 0.7, ageFactorPerYear: 0.032, ageFreeUntil: 25, termFactorPerYear: 0.012, formulaVersion: 'v1' } } });
    const put = await app.inject({ method: 'PUT', url: '/settings/estimate-rate', headers: bearer(people.admin), payload: rate });
    expect(put.statusCode).toBe(200);
    expect(put.json()).toMatchObject({ ...rate, formulaVersion: 'v2' });
    expect((await app.inject({ url: '/settings/estimate-rate', headers: bearer(people.elena) })).json()).toMatchObject({ ...rate, formulaVersion: 'v2' });
  });

  it('saving the same rate again keeps its formula version', async () => {
    const v1 = { baseRate: 0.7, ageFactorPerYear: 0.032, ageFreeUntil: 25, termFactorPerYear: 0.012 };
    const put = await app.inject({ method: 'PUT', url: '/settings/estimate-rate', headers: bearer(people.admin), payload: v1 });
    expect(put.statusCode).toBe(200);
    expect(put.json()).toMatchObject({ ...v1, formulaVersion: 'v1' });
  });

  it('rejects a rate outside the contract limits', async () => {
    const put = await app.inject({ method: 'PUT', url: '/settings/estimate-rate', headers: bearer(people.admin), payload: { ...rate, ageFreeUntil: 70 } });
    expect(put.statusCode).toBe(400);
  });

  // Contract RewardTier and claims_payout_delay_check: 0 to 60 days. The route allowed 90, and a saved
  // 90 then made every approval for that level fail with a 500.
  it('rejects reward tier days over 60', async () => {
    const rules = (await app.inject({ method: 'GET', url: '/settings/reward-rules', headers: bearer(people.admin) })).json();
    const body = { dailyPoints: rules.dailyPoints, tiers: rules.tiers, applyEffects: rules.applyEffects };
    const withDelay = (days: number) => ({ ...body, tiers: body.tiers.map((t: { status: string }) => (t.status === 'Gold' ? { ...t, payoutDelayDays: days } : t)) });
    expect((await app.inject({ method: 'PUT', url: '/settings/reward-rules', headers: bearer(people.admin), payload: withDelay(61) })).statusCode).toBe(400);
    expect((await app.inject({ method: 'PUT', url: '/settings/reward-rules', headers: bearer(people.admin), payload: withDelay(60) })).statusCode).toBe(200);
  });
});
