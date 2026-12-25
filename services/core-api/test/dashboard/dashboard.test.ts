// T039 GET /dashboard against Postgres. Skips without Postgres.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bearer, fetchJwks, migrate, people, reachable, resetChat, testDbUrl, type Person } from '../chat/helpers.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const DB = testDbUrl('autonomy_core_dashboard_test');
const up = await reachable(DB);
if (!up) console.warn('dashboard suite skipped: Postgres not reachable. Run `docker compose up -d postgres`.');

type Prisma = import('@prisma/client').PrismaClient;
let prisma: Prisma;
let app: FastifyInstance;

const REWARD_FIELDS = ['rewardNote', 'rewardStatus', 'rewardPoints', 'payoutDelayDays', 'payoutDueDate', 'reasonLabel'];
const get = (who: Person, url: string) => app.inject({ method: 'GET', url, headers: bearer(who) });
const dash = async (who: Person) => {
  const res = await get(who, '/dashboard');
  expect(res.statusCode).toBe(200);
  return res.json();
};
async function say(who: Person, text: string) {
  const conv = (await get(who, '/conversations')).json().items[0].id;
  await app.inject({ method: 'POST', url: `/conversations/${conv}/messages`, headers: bearer(who), payload: { body: text, clientMessageId: `${who.userId}-${text}` } });
  return conv as string;
}

describe.skipIf(!up)('GET /dashboard (Postgres)', () => {
  beforeAll(async () => {
    migrate(DB);
    const { PrismaClient } = await import('@prisma/client');
    prisma = new PrismaClient();
    const { buildApp } = await import('../../src/app.js');
    const { chatRoutes } = await import('../../src/modules/chat/routes.js');
    const { dashboardRoutes } = await import('../../src/modules/dashboard/routes.js');
    app = await buildApp({ modulesDir: path.join(here, 'no-modules') });
    await app.register(chatRoutes({ fetch: fetchJwks, rateLimitMax: 100_000 }));
    await app.register(dashboardRoutes({ fetch: fetchJwks, rateLimitMax: 100_000 }));
    const { escalationRoutes } = await import('../../src/modules/escalation/routes.js');
    await app.register(escalationRoutes({ fetch: fetchJwks, rateLimitMax: 100_000 }));
    await app.ready();
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  beforeEach(async () => {
    await resetChat(prisma);
  });

  it('client: assigned agent, unread count and empty lists', async () => {
    const d = await dash(people.elena);
    expect(d).toMatchObject({ role: 'Client', agentStatus: 'Assigned', agent: { id: people.agentA.userId, fullName: 'Maya Santos', availability: 'Available' }, unreadMessages: 0, policies: [], draftEstimates: [], openClaims: [] });
  });

  it('client: unread messages follow the conversation', async () => {
    const conv = await say(people.elena, 'hi');
    await app.inject({ method: 'POST', url: `/conversations/${conv}/messages`, headers: bearer(people.agentA), payload: { body: 'hello', clientMessageId: 'a1' } });
    expect((await dash(people.elena)).unreadMessages).toBe(1);
  });

  it('a waiting client gets agentStatus Waiting and agent null', async () => {
    const d = await dash(people.waiting);
    expect(d.agentStatus).toBe('Waiting');
    expect(d.agent).toBeNull();
  });

  it('agent: counts equal the lists, and no reward field', async () => {
    await say(people.elena, 'one');
    await say(people.bianca, 'other agent');
    const d = await dash(people.agentA);
    const list = (await get(people.agentA, '/conversations')).json().items;
    const unread = (await get(people.agentA, '/conversations?unreadOnly=true')).json().items;
    expect(d).toMatchObject({ role: 'Agent', availability: 'Available', maxClients: 10, pendingEstimates: 0, openClaims: 0 });
    expect(d.clientCount).toBe(list.length);
    expect(d.clientCount).toBe(2);
    expect(d.unreadConversations).toBe(unread.length);
    expect(d.unreadConversations).toBe(1);
    for (const f of REWARD_FIELDS) expect(JSON.stringify(d)).not.toContain(f);
  });

  it('manager: own team only, waiting clients and open escalations; no reward field', async () => {
    await say(people.elena, 'hello');
    const d = await dash(people.manager);
    expect(d.role).toBe('Manager');
    expect(d.agents.map((a: { fullName: string }) => a.fullName)).toEqual(['Ben Cruz', 'Maya Santos']);
    expect(d.agents.find((a: { fullName: string }) => a.fullName === 'Maya Santos')).toMatchObject({ clientCount: 2, openConversations: 1, maxClients: 10 });
    expect(d.waitingClients).toBe(1);
    expect(d.openEscalations).toBe(0);
    for (const f of REWARD_FIELDS) expect(JSON.stringify(d)).not.toContain(f);
    expect((await dash(people.otherManager)).agents).toEqual([]);
  });

  it('manager: GET /manager/team has the same counts as the dashboard', async () => {
    await say(people.elena, 'hello');
    const team = (await get(people.manager, '/manager/team')).json().agents;
    const d = await dash(people.manager);
    expect(team).toEqual(d.agents);
    expect(team.find((a: { fullName: string }) => a.fullName === 'Maya Santos').openConversations).toBe(1);
  });

  it('admin: counts only, no chat content', async () => {
    await say(people.elena, 'secret words');
    const d = await dash(people.admin);
    expect(d).toMatchObject({ role: 'Admin', waitingClients: 1, conversations: 1, messagesLast7Days: 1 });
    expect(d.usersByRole).toMatchObject({ Client: 4, Agent: 2, Manager: 2, Admin: 1 });
    expect(JSON.stringify(d)).not.toContain('secret words');
  });

  it('no token is 401', async () => {
    expect((await app.inject({ method: 'GET', url: '/dashboard' })).statusCode).toBe(401);
  });
});
