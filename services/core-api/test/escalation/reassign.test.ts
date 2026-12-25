// Manager reassign against Postgres (contract reassignClient). Skips without Postgres.
// Guards the bug where reassign changed only core-api's directory copy: auth, the single writer
// of reports_to, kept the old agent, so the next directory event put the client back.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bearer, fetchJwks, migrate, people, reachable, resetChat, testDbUrl, type Person } from '../chat/helpers.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const DB = testDbUrl('autonomy_core_reassign_test');
const up = await reachable(DB);
if (!up) console.warn('reassign suite skipped: Postgres not reachable. Run `docker compose up -d postgres`.');

type Prisma = import('@prisma/client').PrismaClient;
let prisma: Prisma;
let app: FastifyInstance;

type Sent = { url: string; method: string; body: unknown; auth?: string };
let sent: Sent[] = [];
let authStatus = 204;
let deliverFirst = false;
const servicesFetch = (async (url: string | URL, init: RequestInit = {}) => {
  const u = String(url);
  sent.push({ url: u, method: init.method ?? 'GET', body: init.body ? JSON.parse(String(init.body)) : undefined, auth: (init.headers as Record<string, string>)?.authorization });
  if (u.endsWith('/service/token')) return new Response(JSON.stringify({ accessToken: 'svc', tokenType: 'Bearer', expiresIn: 900 }), { status: 200 });
  // Like auth delivering user.reassigned during the PUT, before the route's own update.
  if (deliverFirst && u.includes('/reports-to')) {
    const { getDirectoryStore } = await import('../../src/modules/directory/store.js');
    const v = (await prisma.directoryUser.findUniqueOrThrow({ where: { userId: people.elena.userId } })).version;
    await (await getDirectoryStore()).apply([{ type: 'user.reassigned', userId: people.elena.userId, version: v + 1, occurredAt: new Date().toISOString(), user: { reportsTo: (JSON.parse(String(init.body)) as { reportsTo: string }).reportsTo } }], new Date());
  }
  return new Response(null, { status: authStatus });
}) as typeof fetch;

const reassign = (agentId: string, who: Person = people.manager) =>
  app.inject({ method: 'POST', url: `/clients/${people.elena.userId}/reassign`, headers: bearer(who), payload: { agentId } });
const agentOf = async () => (await prisma.directoryUser.findUniqueOrThrow({ where: { userId: people.elena.userId } })).reportsTo;

describe.skipIf(!up)('manager reassign (Postgres)', () => {
  beforeAll(async () => {
    migrate(DB);
    const { PrismaClient } = await import('@prisma/client');
    prisma = new PrismaClient();
    const { buildApp } = await import('../../src/app.js');
    const { escalationRoutes } = await import('../../src/modules/escalation/routes.js');
    app = await buildApp({ modulesDir: path.join(here, 'no-modules') });
    await app.register(escalationRoutes({ fetch: fetchJwks, rateLimitMax: 100_000, servicesFetch }));
    await app.ready();
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  beforeEach(async () => {
    sent = [];
    authStatus = 204;
    await resetChat(prisma);
  });

  it('asks auth to move the client with a service token, then updates the local copy', async () => {
    const res = await reassign(people.agentB.userId);
    expect(res.statusCode).toBe(204);
    expect(sent.map((s) => s.url.replace(/^https?:\/\/[^/]+/, ''))).toEqual(['/service/token', `/internal/users/${people.elena.userId}/reports-to`]);
    expect((sent[0]!.body as { clientId: string }).clientId).toBe('core-api-auth');
    expect(sent[1]).toMatchObject({ method: 'PUT', body: { reportsTo: people.agentB.userId }, auth: 'Bearer svc' });
    expect(await agentOf()).toBe(people.agentB.userId);
  });

  it('keeps the client where they were when auth refuses', async () => {
    authStatus = 500;
    expect((await reassign(people.agentB.userId)).statusCode).toBe(500);
    expect(await agentOf()).toBe(people.agentA.userId);
  });

  it('refuses an agent outside the team before calling auth', async () => {
    await prisma.directoryUser.update({ where: { userId: people.agentB.userId }, data: { reportsTo: people.otherManager.userId } });
    expect((await reassign(people.agentB.userId)).statusCode).toBe(403);
    expect(sent).toEqual([]);
  });

  // BUG-2026-12-25-1: Admin can move a client to any active agent, in any team (spec 02 A4).
  it('lets the Admin move a client to an agent in another team', async () => {
    await prisma.directoryUser.update({ where: { userId: people.agentB.userId }, data: { reportsTo: people.otherManager.userId } });
    expect((await reassign(people.agentB.userId, people.admin)).statusCode).toBe(204);
    expect(await agentOf()).toBe(people.agentB.userId);
  });

  it('an open escalation moves with the client to the new team manager', async () => {
    await prisma.directoryUser.update({ where: { userId: people.agentB.userId }, data: { reportsTo: people.otherManager.userId } });
    const conv = await prisma.conversation.upsert({ where: { clientUserId: people.elena.userId }, update: {}, create: { clientUserId: people.elena.userId } });
    const esc = await prisma.escalation.create({ data: { conversationId: conv.id, escalatedByUserId: people.agentA.userId, managerUserId: people.manager.userId, reason: 'r', status: 'Open' } });
    expect((await reassign(people.agentB.userId, people.admin)).statusCode).toBe(204);
    expect((await prisma.escalation.findUniqueOrThrow({ where: { id: esc.id } })).managerUserId).toBe(people.otherManager.userId);
  });

  it('tells the client in their chat who their new agent is, once', async () => {
    const conv = await prisma.conversation.upsert({ where: { clientUserId: people.elena.userId }, update: {}, create: { clientUserId: people.elena.userId } });
    expect((await reassign(people.agentB.userId)).statusCode).toBe(204);
    const agentB = await prisma.directoryUser.findUniqueOrThrow({ where: { userId: people.agentB.userId } });
    const lines = await prisma.message.findMany({ where: { conversationId: conv.id, kind: 'System' } });
    expect(lines.map((m) => m.body)).toEqual([`${agentB.fullName} is now your agent.`]);
  });

  it('writes the line once when auth delivers its event before the route updates its copy', async () => {
    const conv = await prisma.conversation.upsert({ where: { clientUserId: people.elena.userId }, update: {}, create: { clientUserId: people.elena.userId } });
    deliverFirst = true;
    try {
      expect((await reassign(people.agentB.userId)).statusCode).toBe(204);
    } finally {
      deliverFirst = false;
    }
    const lines = await prisma.message.findMany({ where: { conversationId: conv.id, kind: 'System' } });
    expect(lines).toHaveLength(1);
  });

  it('refuses a move to the agent the client already has, and to someone who is not an active agent', async () => {
    expect((await reassign(people.agentA.userId, people.admin)).statusCode).toBe(400);
    expect((await reassign(people.manager.userId, people.admin)).statusCode).toBe(404);
    await prisma.directoryUser.update({ where: { userId: people.agentB.userId }, data: { status: 'Deactivated' } });
    expect((await reassign(people.agentB.userId, people.admin)).statusCode).toBe(404);
    expect(sent).toEqual([]);
  });

  it('agents and clients still cannot move clients', async () => {
    expect((await reassign(people.agentB.userId, people.agentA)).statusCode).toBe(403);
    expect((await reassign(people.agentB.userId, people.elena)).statusCode).toBe(403);
  });
});
