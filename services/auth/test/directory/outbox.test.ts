// T023 outbox against Postgres: events are written in the same transaction as the user change,
// carry a per-user version, and are delivered in order. Skips (not fails) without Postgres.
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

// Own database, so this file can run in parallel with the acceptance suite (both truncate).
const base = new URL(process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/autonomy_auth_test');
base.pathname = '/autonomy_auth_directory_test';
process.env.TEST_DATABASE_URL = base.toString();

const support = await import('../acceptance/support.js');
const { buildApp } = await import('../../src/app.js');
const { writeUserEvent } = await import('../../src/modules/directory/outbox.js');
const { DirectoryWorker, prismaOutboxStore } = await import('../../src/modules/directory/worker.js');
const { setAssignHook } = await import('../../src/modules/register/assignment.js');
type DirectoryEvent = import('../../src/modules/directory/outbox.js').DirectoryEvent;

const dbUp = await support.postgresReachable();
if (!dbUp) console.warn('directory outbox suite skipped: Postgres not reachable. Run `docker compose up -d postgres`.');

const DB_TIMEOUT = 120_000;
const TEST_TIMEOUT = 20_000;

let app: FastifyInstance;

async function events(): Promise<DirectoryEvent[]> {
  const rows = await support.testDb().authEvent.findMany({ orderBy: [{ createdAt: 'asc' }, { version: 'asc' }] });
  return rows.map((r) => r.payload as unknown as DirectoryEvent);
}

async function adminToken(email = 'admin@example.com'): Promise<string> {
  const res = await app.inject({ method: 'POST', url: '/auth/login', payload: { email, password: 'Passw0rdOk' } });
  return (res.json() as { accessToken: string }).accessToken;
}

describe.skipIf(!dbUp)('directory outbox (Postgres)', () => {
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
  });

  it('registering a waiting client writes user.created then client.waiting, versions 1 and 2', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { fullName: 'Ana Reyes', email: 'ana@example.com', password: 'Passw0rdOk', acceptTerms: true },
    });
    expect(res.statusCode).toBe(201);
    const list = await events();
    expect(list.map((e) => [e.type, e.version])).toEqual([
      ['user.created', 1],
      ['client.waiting', 2],
    ]);
    expect(list[0]!.user).toEqual({
      fullName: 'Ana Reyes',
      role: 'Client',
      reportsTo: null,
      status: 'Active',
      availability: null,
      maxClients: null,
    });
    // Directory snapshot only: no email or password hash anywhere in the payload.
    expect(JSON.stringify(list)).not.toMatch(/ana@example\.com|argon2/);
  }, TEST_TIMEOUT);

  it('a registration with an agent writes no client.waiting', async () => {
    const { agentId } = await support.seedAgentHierarchy();
    setAssignHook(async () => agentId);
    await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { fullName: 'Ana Reyes', email: 'ana@example.com', password: 'Passw0rdOk', acceptTerms: true },
    });
    const list = await events();
    expect(list.map((e) => e.type)).toEqual(['user.created']);
    expect(list[0]!.user.reportsTo).toBe(agentId);
  }, TEST_TIMEOUT);

  it('admin account changes write one event each, with increasing versions', async () => {
    const { managerId } = await support.seedAgentHierarchy();
    const other = await support.seedUser({
      email: 'manager2@example.com',
      role: 'Manager',
      reportsTo: (await support.testDb().user.findFirstOrThrow({ where: { role: 'Admin' } })).id,
    });
    const token = await adminToken();
    const auth = { authorization: `Bearer ${token}` };

    const created = await app.inject({
      method: 'POST',
      url: '/users',
      headers: auth,
      payload: { fullName: 'Nina Agent', email: 'nina@example.com', role: 'Agent', reportsTo: managerId, temporaryPassword: 'Temp0rarYok' },
    });
    expect(created.statusCode).toBe(201);
    const id = (created.json() as { id: string }).id;

    const patch = (payload: object) => app.inject({ method: 'PATCH', url: `/users/${id}`, headers: auth, payload });
    expect((await patch({ maxClients: 12 })).statusCode).toBe(200);
    expect((await patch({ reportsTo: other.id })).statusCode).toBe(200);
    expect((await patch({ status: 'Deactivated' })).statusCode).toBe(200);

    const mine = (await events()).filter((e) => e.userId === id);
    expect(mine.map((e) => [e.type, e.version])).toEqual([
      ['user.created', 1],
      ['user.updated', 2],
      ['user.reassigned', 3],
      ['user.deactivated', 4],
    ]);
    expect(mine[1]!.user.maxClients).toBe(12);
    expect(mine[2]!.user.reportsTo).toBe(other.id);
    expect(mine[3]!.user.status).toBe('Deactivated');
  }, TEST_TIMEOUT);

  it('a user change that rolls back writes no event', async () => {
    const { agentId } = await support.seedAgentHierarchy();
    const p = support.testDb();
    await expect(
      p.$transaction(async (tx) => {
        await tx.user.update({ where: { id: agentId }, data: { fullName: 'Renamed' } });
        await writeUserEvent(tx, 'user.updated', agentId);
        throw new Error('roll back');
      }),
    ).rejects.toThrow('roll back');
    expect(await p.authEvent.count()).toBe(0);
    expect((await p.user.findUniqueOrThrow({ where: { id: agentId } })).fullName).toBe('Alex Agent');
  }, TEST_TIMEOUT);

  it('concurrent changes to one user get distinct, gapless versions', async () => {
    const { agentId } = await support.seedAgentHierarchy();
    const p = support.testDb();
    await Promise.all(
      Array.from({ length: 8 }, () => p.$transaction(async (tx) => writeUserEvent(tx, 'user.updated', agentId))),
    );
    const versions = (await events()).map((e) => e.version).sort((a, b) => a - b);
    expect(versions).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  }, TEST_TIMEOUT);

  it('the worker delivers stored events in order, retries a failure, then marks them delivered', async () => {
    const { agentId, managerId } = await support.seedAgentHierarchy();
    const p = support.testDb();
    for (const [type, id] of [
      ['user.created', managerId],
      ['user.created', agentId],
      ['agent.availability', agentId],
    ] as const) {
      await p.$transaction(async (tx) => writeUserEvent(tx, type, id));
    }
    let down = true;
    const sent: string[] = [];
    const worker = new DirectoryWorker(prismaOutboxStore(p), async (batch) => {
      if (down) throw new Error('core-api down');
      sent.push(...batch.map((e) => `${e.type}:${e.version}`));
    });
    expect((await worker.deliverOnce()).failed).toBe(true);
    expect(await p.authEvent.count({ where: { deliveredAt: null } })).toBe(3);
    down = false;
    expect(await worker.deliverOnce()).toEqual({ delivered: 3, failed: false });
    expect(sent).toEqual(['user.created:1', 'user.created:1', 'agent.availability:2']);
    expect(await p.authEvent.count({ where: { deliveredAt: null } })).toBe(0);
  }, TEST_TIMEOUT);
});
