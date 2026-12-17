// T027 availability and client limits against Postgres (stories A4, F1).
// Skips (not fails) without Postgres.
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

// Own database, so this file can run in parallel with the other Postgres suites.
const base = new URL(process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/autonomy_auth_test');
base.pathname = '/autonomy_auth_availability_test';
process.env.TEST_DATABASE_URL = base.toString();

const support = await import('../acceptance/support.js');
const { buildApp } = await import('../../src/app.js');

const dbUp = await support.postgresReachable();
if (!dbUp) console.warn('availability suite skipped: Postgres not reachable. Run `docker compose up -d postgres`.');

const DB_TIMEOUT = 120_000;
const TEST_TIMEOUT = 30_000;
let app: FastifyInstance;
let ids: { adminId: string; managerId: string; agentId: string };

async function login(email: string): Promise<{ authorization: string }> {
  const res = await app.inject({ method: 'POST', url: '/auth/login', payload: { email, password: 'Passw0rdOk' } });
  expect(res.statusCode).toBe(200);
  return { authorization: `Bearer ${(res.json() as { accessToken: string }).accessToken}` };
}

const setAvailability = (headers: Record<string, string>, payload: object) =>
  app.inject({ method: 'PUT', url: '/me/availability', headers, payload });

async function waiting(email: string, at = new Date()) {
  const u = await support.seedUser({ email, role: 'Client' });
  await support.testDb().user.update({ where: { id: u.id }, data: { waitingSince: at } });
  return u;
}

describe.skipIf(!dbUp)('PUT /me/availability and client limits (Postgres)', () => {
  beforeAll(async () => {
    await support.prepareTestDatabase();
    app = await buildApp();
  }, DB_TIMEOUT);

  afterAll(async () => {
    await app?.close();
    await support.disconnectTestDatabase();
  });

  beforeEach(async () => {
    await support.resetTestData();
    ids = await support.seedAgentHierarchy();
  });

  it('an agent sets their own availability and gets the contract User back', async () => {
    const res = await setAvailability(await login('agent@example.com'), { availability: 'Away' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ id: ids.agentId, role: 'Agent', availability: 'Away', maxClients: 10 });
    expect(JSON.stringify(res.json())).not.toMatch(/passwordHash|argon2/);
    const events = await support.testDb().authEvent.findMany();
    expect(events.map((e) => e.type)).toEqual(['agent.availability']);
  }, TEST_TIMEOUT);

  it('an agent can set only their own availability: an id in the body is rejected', async () => {
    const other = await support.seedUser({ email: 'other@example.com', role: 'Agent', reportsTo: ids.managerId });
    const res = await setAvailability(await login('agent@example.com'), { availability: 'Away', userId: other.id });
    expect(res.statusCode).toBe(400);
    expect((await support.testDb().user.findUniqueOrThrow({ where: { id: other.id } })).availability).toBe('Available');
  }, TEST_TIMEOUT);

  it('returns 403 for a client, a manager and an admin, and 401 without a token', async () => {
    await support.seedUser({ email: 'client@example.com', role: 'Client', reportsTo: ids.agentId });
    for (const email of ['client@example.com', 'manager@example.com', 'admin@example.com']) {
      expect((await setAvailability(await login(email), { availability: 'Away' })).statusCode).toBe(403);
    }
    expect((await setAvailability({}, { availability: 'Away' })).statusCode).toBe(401);
  }, TEST_TIMEOUT);

  it('rejects an unknown value', async () => {
    expect((await setAvailability(await login('agent@example.com'), { availability: 'Busy' })).statusCode).toBe(400);
  }, TEST_TIMEOUT);

  it('an Away agent keeps existing clients and gets no new ones; becoming Available serves the queue', async () => {
    const mine = await support.seedUser({ email: 'mine@example.com', role: 'Client', reportsTo: ids.agentId });
    const auth = await login('agent@example.com');
    await setAvailability(auth, { availability: 'Away' });
    const reg = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { fullName: 'New Client', email: 'new@example.com', password: 'Passw0rdOk', acceptTerms: true },
    });
    expect((reg.json() as { user: { agentStatus: string } }).user.agentStatus).toBe('Waiting');
    const p = support.testDb();
    expect((await p.user.findUniqueOrThrow({ where: { id: mine.id } })).reportsTo).toBe(ids.agentId);

    await setAvailability(auth, { availability: 'Available' });
    const fresh = await p.user.findUniqueOrThrow({ where: { email: 'new@example.com' } });
    expect(fresh.reportsTo).toBe(ids.agentId);
    expect(fresh.waitingSince).toBeNull();
  }, TEST_TIMEOUT);

  it('a manager changes the limit of their own agent but not another team’s', async () => {
    const otherManager = await support.seedUser({ email: 'm2@example.com', role: 'Manager', reportsTo: ids.adminId });
    const otherAgent = await support.seedUser({ email: 'a2@example.com', role: 'Agent', reportsTo: otherManager.id });
    const auth = await login('manager@example.com');
    const mine = await app.inject({ method: 'PATCH', url: `/users/${ids.agentId}`, headers: auth, payload: { maxClients: 15 } });
    expect(mine.statusCode).toBe(200);
    expect((mine.json() as { maxClients: number }).maxClients).toBe(15);
    const theirs = await app.inject({ method: 'PATCH', url: `/users/${otherAgent.id}`, headers: auth, payload: { maxClients: 15 } });
    expect([403, 404]).toContain(theirs.statusCode);
    expect((await support.testDb().user.findUniqueOrThrow({ where: { id: otherAgent.id } })).maxClients).toBe(10);
  }, TEST_TIMEOUT);

  it('raising a limit assigns waiting clients, oldest first, up to the new limit', async () => {
    const p = support.testDb();
    await p.user.update({ where: { id: ids.agentId }, data: { maxClients: 1 } });
    await support.seedUser({ email: 'has@example.com', role: 'Client', reportsTo: ids.agentId });
    const second = await waiting('second@example.com', new Date(Date.UTC(2026, 11, 2)));
    const first = await waiting('first@example.com', new Date(Date.UTC(2026, 11, 1)));

    const res = await app.inject({
      method: 'PATCH',
      url: `/users/${ids.agentId}`,
      headers: await login('manager@example.com'),
      payload: { maxClients: 2 },
    });
    expect(res.statusCode).toBe(200);
    expect((res.json() as { clientCount: number }).clientCount).toBe(2);
    expect((await p.user.findUniqueOrThrow({ where: { id: first.id } })).reportsTo).toBe(ids.agentId);
    expect((await p.user.findUniqueOrThrow({ where: { id: second.id } })).reportsTo).toBeNull();
  }, TEST_TIMEOUT);
});
