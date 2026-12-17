// T026 agent assignment and the waiting queue against Postgres (spec 03 section 5.1).
// Skips (not fails) without Postgres.
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

// Own database, so this file can run in parallel with the other Postgres suites.
const base = new URL(process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/autonomy_auth_test');
base.pathname = '/autonomy_auth_assignment_test';
process.env.TEST_DATABASE_URL = base.toString();

const support = await import('../acceptance/support.js');
const { buildApp } = await import('../../src/app.js');
const { serveQueue } = await import('../../src/modules/assignment/assign.js');
const { setAssignHook } = await import('../../src/modules/register/assignment.js');
const { getAccountsStore } = await import('../../src/modules/accounts/store.js');

const dbUp = await support.postgresReachable();
if (!dbUp) console.warn('assignment suite skipped: Postgres not reachable. Run `docker compose up -d postgres`.');

const DB_TIMEOUT = 120_000;
const TEST_TIMEOUT = 30_000;
let app: FastifyInstance;
let managerId: string;

const register = (email: string) =>
  app.inject({
    method: 'POST',
    url: '/auth/register',
    payload: { fullName: `Client ${email.split('@')[0]}`, email, password: 'Passw0rdOk', acceptTerms: true },
  });

const agentOf = async (email: string) => (await support.testDb().user.findUniqueOrThrow({ where: { email } })).reportsTo;

async function agent(email: string, opts: { availability?: 'Available' | 'Away'; maxClients?: number; status?: 'Active' | 'Deactivated' } = {}) {
  return support.seedUser({ email, role: 'Agent', reportsTo: managerId, ...opts });
}

async function client(email: string, agentId: string | null, waitingSince?: Date) {
  const u = await support.seedUser({ email, role: 'Client', reportsTo: agentId });
  if (waitingSince) await support.testDb().user.update({ where: { id: u.id }, data: { waitingSince } });
  return u;
}

describe.skipIf(!dbUp)('agent assignment and waiting queue (Postgres)', () => {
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
    setAssignHook(undefined);
    const admin = await support.seedUser({ email: 'admin@example.com', role: 'Admin' });
    managerId = (await support.seedUser({ email: 'manager@example.com', role: 'Manager', reportsTo: admin.id })).id;
  });

  it('the agent with the fewest clients wins; ties go to the oldest account', async () => {
    const older = await agent('older@example.com');
    const newer = await agent('newer@example.com');
    const busy = await agent('busy@example.com');
    await client('c-busy@example.com', busy.id);

    expect((await register('one@example.com')).statusCode).toBe(201);
    expect(await agentOf('one@example.com')).toBe(older.id); // tie at 0: oldest
    await register('two@example.com');
    expect(await agentOf('two@example.com')).toBe(newer.id); // newer has 0, older and busy have 1
    await register('three@example.com');
    expect(await agentOf('three@example.com')).toBe(older.id); // all at 1: oldest
  }, TEST_TIMEOUT);

  it('Away, full and deactivated agents are skipped; with nobody left the client waits', async () => {
    await agent('away@example.com', { availability: 'Away' });
    await agent('gone@example.com', { status: 'Deactivated' });
    const full = await agent('full@example.com', { maxClients: 1 });
    await client('c-full@example.com', full.id);

    const res = await register('ana@example.com');
    expect(res.statusCode).toBe(201);
    expect((res.json() as { user: { agentStatus: string } }).user.agentStatus).toBe('Waiting');
    const ana = await support.testDb().user.findUniqueOrThrow({ where: { email: 'ana@example.com' } });
    expect(ana.reportsTo).toBeNull();
    expect(ana.waitingSince).not.toBeNull();
  }, TEST_TIMEOUT);

  it('the registration answer shows the assigned agent', async () => {
    const a = await agent('a@example.com');
    const res = await register('ana@example.com');
    expect((res.json() as { user: { agentStatus: string; reportsTo: { id: string } } }).user).toMatchObject({
      agentStatus: 'Assigned',
      reportsTo: { id: a.id },
    });
  }, TEST_TIMEOUT);

  it('two simultaneous registrations cannot overfill an agent', async () => {
    const only = await agent('only@example.com', { maxClients: 1 });
    const results = await Promise.all(Array.from({ length: 6 }, (_, i) => register(`r${i}@example.com`)));
    expect(results.every((r) => r.statusCode === 201)).toBe(true);
    const p = support.testDb();
    expect(await p.user.count({ where: { reportsTo: only.id } })).toBe(1);
    expect(await p.user.count({ where: { role: 'Client', reportsTo: null, waitingSince: { not: null } } })).toBe(5);
  }, TEST_TIMEOUT);

  it('waiting clients are served oldest first when room appears, with user.reassigned events', async () => {
    const t = (min: number) => new Date(Date.UTC(2026, 11, 1, 9, min));
    const late = await client('late@example.com', null, t(30));
    const early = await client('early@example.com', null, t(10));
    const mid = await client('mid@example.com', null, t(20));
    const a = await agent('a@example.com', { maxClients: 2 });

    const p = support.testDb();
    const served = await p.$transaction((tx) => serveQueue(tx));
    expect(served).toEqual([early.id, mid.id]);
    expect((await p.user.findUniqueOrThrow({ where: { id: early.id } })).waitingSince).toBeNull();
    expect((await p.user.findUniqueOrThrow({ where: { id: late.id } })).reportsTo).toBeNull();
    expect(await p.user.count({ where: { reportsTo: a.id } })).toBe(2);
    const types = (await p.authEvent.findMany()).map((e) => [e.type, (e.payload as { userId: string }).userId]);
    expect(types).toEqual([
      ['user.reassigned', early.id],
      ['user.reassigned', mid.id],
    ]);
  }, TEST_TIMEOUT);

  it('creating an agent through the API serves the queue', async () => {
    const w = await client('w@example.com', null, new Date());
    const login = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'admin@example.com', password: 'Passw0rdOk' },
    });
    const token = (login.json() as { accessToken: string }).accessToken;
    const res = await app.inject({
      method: 'POST',
      url: '/users',
      headers: { authorization: `Bearer ${token}` },
      payload: { fullName: 'New Agent', email: 'new@example.com', role: 'Agent', reportsTo: managerId, temporaryPassword: 'Temp0rarYok' },
    });
    expect(res.statusCode).toBe(201);
    const id = (res.json() as { id: string; clientCount: number }).id;
    expect((res.json() as { clientCount: number }).clientCount).toBe(1);
    expect((await support.testDb().user.findUniqueOrThrow({ where: { id: w.id } })).reportsTo).toBe(id);
  }, TEST_TIMEOUT);

  it('reactivating an agent and moving a client away from a full agent serve the queue', async () => {
    const off = await agent('off@example.com', { status: 'Deactivated' });
    const full = await agent('full@example.com', { maxClients: 1 });
    const moved = await client('moved@example.com', full.id);
    const w1 = await client('w1@example.com', null, new Date(Date.UTC(2026, 11, 1)));
    const w2 = await client('w2@example.com', null, new Date(Date.UTC(2026, 11, 2)));
    const login = await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'admin@example.com', password: 'Passw0rdOk' } });
    const auth = { authorization: `Bearer ${(login.json() as { accessToken: string }).accessToken}` };

    expect((await app.inject({ method: 'PATCH', url: `/users/${off.id}`, headers: auth, payload: { status: 'Active' } })).statusCode).toBe(200);
    const p = support.testDb();
    expect((await p.user.findUniqueOrThrow({ where: { id: w1.id } })).reportsTo).toBe(off.id);
    expect((await p.user.findUniqueOrThrow({ where: { id: w2.id } })).reportsTo).toBe(off.id);

    // Fill "off" too, then move the client away from the full agent: the queue is served.
    await p.user.update({ where: { id: off.id }, data: { maxClients: 2 } });
    const w3 = await client('w3@example.com', null, new Date());
    // Client moves go through the reassign route (a later task); it calls the same store update.
    expect(await (await getAccountsStore()).update(moved.id, { reportsTo: off.id }, new Date())).not.toBeNull();
    expect((await p.user.findUniqueOrThrow({ where: { id: w3.id } })).reportsTo).toBe(full.id);
  }, TEST_TIMEOUT);
});
