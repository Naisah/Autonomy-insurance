// T031 directory projection and POST /internal/directory-events against Postgres.
// Skips (not fails) without Postgres. Uses its own database, autonomy_core_directory_test.
import { execSync } from 'node:child_process';
import { generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { reachable as reachableDb } from '../chat/helpers.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const coreRoot = path.resolve(here, '../..');
const url = new URL(process.env.TEST_CORE_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/autonomy_core_test');
url.pathname = '/autonomy_core_directory_test';
const TEST_URL = url.toString();

// The shared probe retries: one short try sometimes timed out under a full parallel run.
const reachable = await reachableDb(TEST_URL);
if (!reachable) console.warn('directory projection suite skipped: Postgres not reachable. Run `docker compose up -d postgres`.');

// Test keys and tokens, verified through an injected JWKS fetch.
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url');
function token(claims: Record<string, unknown>, key: KeyObject = privateKey) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: 'RS256', typ: 'JWT', kid: 'k1' });
  const body = b64({ iss: 'autonomy-auth', iat: now, exp: now + 900, aud: 'core-api', ...claims });
  return `${head}.${body}.${sign('RSA-SHA256', Buffer.from(`${head}.${body}`), key).toString('base64url')}`;
}
const serviceToken = (scope = 'directory:write') => token({ sub: 'auth-directory', scope });
const fetchJwks = async () => ({
  ok: true,
  json: async () => ({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1', use: 'sig', alg: 'RS256' }] }),
});

type Prisma = import('@prisma/client').PrismaClient;
let prisma: Prisma;
let app: FastifyInstance;

const ids = {
  admin: '00000000-0000-4000-8000-000000000001',
  manager: '00000000-0000-4000-8000-000000000002',
  agent: '00000000-0000-4000-8000-000000000003',
  client: '00000000-0000-4000-8000-000000000004',
};

function ev(type: string, userId: string, version: number, user: Record<string, unknown> = {}) {
  return {
    type,
    userId,
    version,
    occurredAt: new Date().toISOString(),
    user: { fullName: 'Ana Reyes', role: 'Client', reportsTo: null, status: 'Active', availability: null, maxClients: null, ...user },
  };
}

const post = (events: unknown[], auth = `Bearer ${serviceToken()}`) =>
  app.inject({ method: 'POST', url: '/internal/directory-events', headers: { authorization: auth }, payload: { events } });

describe.skipIf(!reachable)('POST /internal/directory-events (Postgres)', () => {
  beforeAll(async () => {
    const admin = new URL(TEST_URL);
    admin.pathname = '/postgres';
    try {
      execSync(`psql "${admin}" -c 'CREATE DATABASE autonomy_core_directory_test'`, { stdio: 'pipe' });
    } catch {
      // already exists
    }
    execSync('npx prisma migrate deploy', { cwd: coreRoot, env: { ...process.env, DATABASE_URL: TEST_URL }, stdio: 'pipe' });
    process.env.DATABASE_URL = TEST_URL;
    const { PrismaClient } = await import('@prisma/client');
    prisma = new PrismaClient();
    const { buildApp } = await import('../../src/app.js');
    const { directoryRoutes } = await import('../../src/modules/directory/routes.js');
    app = await buildApp({ modulesDir: path.join(here, 'no-modules') });
    await app.register(directoryRoutes({ fetch: fetchJwks }));
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  beforeEach(async () => {
    await prisma.$executeRawUnsafe('TRUNCATE TABLE "notifications", "directory_users" CASCADE');
  });

  it('creates and updates projection rows by version', async () => {
    expect((await post([ev('user.created', ids.client, 1)])).statusCode).toBe(204);
    expect((await post([ev('user.updated', ids.client, 2, { fullName: 'Ana R. Reyes' })])).statusCode).toBe(204);
    const row = await prisma.directoryUser.findUniqueOrThrow({ where: { userId: ids.client } });
    expect(row).toMatchObject({ fullName: 'Ana R. Reyes', role: 'Client', status: 'Active', version: 2 });
  });

  it('ignores duplicates and out-of-order versions', async () => {
    await post([ev('user.created', ids.client, 1), ev('user.updated', ids.client, 3, { fullName: 'Newest' })]);
    // A late version 2 and a repeated version 3 change nothing.
    await post([ev('user.updated', ids.client, 2, { fullName: 'Older' }), ev('user.updated', ids.client, 3, { fullName: 'Dup' })]);
    const row = await prisma.directoryUser.findUniqueOrThrow({ where: { userId: ids.client } });
    expect(row).toMatchObject({ fullName: 'Newest', version: 3 });
  });

  it('makes a deactivation visible', async () => {
    await post([ev('user.created', ids.agent, 1, { role: 'Agent', availability: 'Available', maxClients: 10 })]);
    await post([ev('user.deactivated', ids.agent, 2, { role: 'Agent', status: 'Deactivated', availability: 'Available', maxClients: 10 })]);
    expect((await prisma.directoryUser.findUniqueOrThrow({ where: { userId: ids.agent } })).status).toBe('Deactivated');
  });

  it('applies agent.availability and user.reassigned', async () => {
    await post([
      ev('user.created', ids.agent, 1, { fullName: 'Maya Santos', role: 'Agent', reportsTo: ids.manager, availability: 'Available', maxClients: 10 }),
      ev('agent.availability', ids.agent, 2, { fullName: 'Maya Santos', role: 'Agent', reportsTo: ids.manager, availability: 'Away', maxClients: 10 }),
      ev('user.created', ids.client, 1),
      ev('user.reassigned', ids.client, 2, { reportsTo: ids.agent }),
    ]);
    expect((await prisma.directoryUser.findUniqueOrThrow({ where: { userId: ids.agent } })).availability).toBe('Away');
    expect((await prisma.directoryUser.findUniqueOrThrow({ where: { userId: ids.client } })).reportsTo).toBe(ids.agent);
  });

  it('moves an open escalation to the new manager when the agent changes team', async () => {
    const other = '00000000-0000-4000-8000-000000000005';
    await post([
      ev('user.created', ids.manager, 1, { fullName: 'Mia Manager', role: 'Manager', reportsTo: ids.admin }),
      ev('user.created', other, 1, { fullName: 'Omar Manager', role: 'Manager', reportsTo: ids.admin }),
      ev('user.created', ids.agent, 1, { fullName: 'Maya Santos', role: 'Agent', reportsTo: ids.manager, availability: 'Available', maxClients: 10 }),
      ev('user.created', ids.client, 1, { reportsTo: ids.agent }),
    ]);
    await prisma.$executeRawUnsafe('TRUNCATE TABLE "conversations" CASCADE');
    const conv = await prisma.conversation.create({ data: { clientUserId: ids.client } });
    const open = await prisma.escalation.create({ data: { conversationId: conv.id, escalatedByUserId: ids.agent, managerUserId: ids.manager, reason: 'r', status: 'Open' } });
    const done = await prisma.escalation.create({ data: { conversationId: conv.id, escalatedByUserId: ids.agent, managerUserId: ids.manager, reason: 'r', status: 'Resolved', resolvedByUserId: ids.manager, resolvedAt: new Date() } });

    await post([ev('user.reassigned', ids.agent, 2, { fullName: 'Maya Santos', role: 'Agent', reportsTo: other, availability: 'Available', maxClients: 10 })]);
    expect((await prisma.escalation.findUniqueOrThrow({ where: { id: open.id } })).managerUserId).toBe(other);
    // A resolved one stays with the manager who resolved it.
    expect((await prisma.escalation.findUniqueOrThrow({ where: { id: done.id } })).managerUserId).toBe(ids.manager);
  });

  it('writes "<agent> is now your agent." in the chat when a client gets a different agent', async () => {
    const other = '00000000-0000-4000-8000-000000000006';
    await post([
      ev('user.created', ids.agent, 1, { fullName: 'Maya Santos', role: 'Agent', reportsTo: ids.manager, availability: 'Available', maxClients: 10 }),
      ev('user.created', other, 1, { fullName: 'Jun Navarro', role: 'Agent', reportsTo: ids.manager, availability: 'Available', maxClients: 10 }),
      ev('user.created', ids.client, 1, { reportsTo: ids.agent }),
    ]);
    await prisma.$executeRawUnsafe('TRUNCATE TABLE "conversations" CASCADE');
    const conv = await prisma.conversation.create({ data: { clientUserId: ids.client } });
    await post([ev('user.updated', ids.client, 2, { reportsTo: ids.agent, fullName: 'Ana R.' })]); // same agent: no line
    const { chatEvents } = await import('../../src/modules/chat/events.js');
    const live: string[] = [];
    const listen = (m: { message: { body: string } }) => live.push(m.message.body);
    chatEvents.on('message', listen);
    await post([ev('user.reassigned', ids.client, 3, { reportsTo: other })]);
    await post([ev('user.reassigned', ids.client, 3, { reportsTo: other })]); // redelivery: ignored
    chatEvents.off('message', listen);
    expect(live).toEqual(['Jun Navarro is now your agent.']); // shown in open chats at once
    const lines = await prisma.message.findMany({ where: { conversationId: conv.id } });
    expect(lines.map((m) => [m.kind, m.body])).toEqual([['System', 'Jun Navarro is now your agent.']]);
  });

  it('client.waiting notifies the Admin and every active Manager once', async () => {
    await post([
      ev('user.created', ids.admin, 1, { fullName: 'Ada Admin', role: 'Admin' }),
      ev('user.created', ids.manager, 1, { fullName: 'Mia Manager', role: 'Manager', reportsTo: ids.admin }),
      ev('user.created', ids.client, 1),
      ev('client.waiting', ids.client, 2),
    ]);
    await post([ev('client.waiting', ids.client, 2)]); // redelivery: ignored, no second notification
    const notes = await prisma.notification.findMany({ orderBy: { recipientUserId: 'asc' } });
    expect(notes.map((n) => [n.recipientUserId, n.type, n.relatedUserId])).toEqual([
      [ids.admin, 'NoAgentAvailable', ids.client],
      [ids.manager, 'NoAgentAvailable', ids.client],
    ]);
    expect(notes[0]!.body).not.toMatch(/Ana/); // no names or chat content in the body
  });

  it('rejects user tokens, a missing token and the wrong scope', async () => {
    const userToken = token({ sub: ids.client, role: 'Client', sid: 's1' });
    // A valid user token is a known caller without permission (spec 02 X2).
    expect((await post([ev('user.created', ids.client, 1)], `Bearer ${userToken}`)).statusCode).toBe(403);
    expect((await post([ev('user.created', ids.client, 1)], '')).statusCode).toBe(401);
    expect((await post([ev('user.created', ids.client, 1)], `Bearer ${serviceToken('reward:write')}`)).statusCode).toBe(403);
    expect(await prisma.directoryUser.count()).toBe(0);
  });

  it('rejects a malformed batch and more than 100 events', async () => {
    expect((await post([{ type: 'user.exploded', userId: ids.client, version: 1, occurredAt: new Date().toISOString() }])).statusCode).toBe(400);
    expect((await post(Array.from({ length: 101 }, (_, i) => ev('user.updated', ids.client, i + 1)))).statusCode).toBe(400);
  });
});
