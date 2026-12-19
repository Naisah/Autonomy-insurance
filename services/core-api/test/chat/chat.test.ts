// T033 chat REST against Postgres. Skips (not fails) without Postgres.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bearer, fetchJwks, id, migrate, people, reachable, resetChat, testDbUrl, type Person } from './helpers.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const DB = testDbUrl('autonomy_core_chat_test');
const up = await reachable(DB);
if (!up) console.warn('chat suite skipped: Postgres not reachable. Run `docker compose up -d postgres`.');

type Prisma = import('@prisma/client').PrismaClient;
let prisma: Prisma;
let app: FastifyInstance;

const get = (who: Person, url: string) => app.inject({ method: 'GET', url, headers: bearer(who) });
const post = (who: Person, url: string, payload: unknown) => app.inject({ method: 'POST', url, headers: bearer(who), payload: payload as object });

async function convOf(client: Person): Promise<string> {
  const res = await get(client, '/conversations');
  expect(res.statusCode).toBe(200);
  return res.json().items[0].id;
}

let n = 0;
const send = (who: Person, conv: string, body = 'Hello', clientMessageId = `c-${++n}`) =>
  post(who, `/conversations/${conv}/messages`, { body, clientMessageId });

describe.skipIf(!up)('chat REST (Postgres)', () => {
  beforeAll(async () => {
    migrate(DB);
    const { PrismaClient } = await import('@prisma/client');
    prisma = new PrismaClient();
    const { buildApp } = await import('../../src/app.js');
    const { chatRoutes } = await import('../../src/modules/chat/routes.js');
    app = await buildApp({ modulesDir: path.join(here, 'no-modules') });
    await app.register(chatRoutes({ fetch: fetchJwks, rateLimitMax: 100_000 }));
    await app.ready();
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  beforeEach(async () => {
    await resetChat(prisma);
  });

  it('a client gets exactly one conversation, created on first use', async () => {
    const a = await convOf(people.elena);
    const b = await convOf(people.elena);
    expect(a).toBe(b);
    const res = await get(people.elena, `/conversations/${a}`);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ id: a, client: { id: people.elena.userId, fullName: 'Elena Rostova' }, agent: { id: people.agentA.userId }, unreadCount: 0, openEscalation: null });
  });

  it('client and agent exchange messages; history comes newest first with sender and role', async () => {
    const conv = await convOf(people.elena);
    expect((await send(people.elena, conv, 'Hi Maya')).statusCode).toBe(201);
    const r2 = await send(people.agentA, conv, 'Hi Elena');
    expect(r2.statusCode).toBe(201);
    expect(r2.json()).toMatchObject({ conversationId: conv, kind: 'Text', body: 'Hi Elena', sender: { id: people.agentA.userId, fullName: 'Maya Santos' }, senderRole: 'Agent', attachment: null });
    const h = await get(people.elena, `/conversations/${conv}/messages`);
    expect(h.statusCode).toBe(200);
    expect(h.json().items.map((m: { body: string }) => m.body)).toEqual(['Hi Elena', 'Hi Maya']);
    expect(h.json().hasMore).toBe(false);
  });

  it('a client cannot read or write another client\'s conversation (404)', async () => {
    const elenaConv = await convOf(people.elena);
    expect((await get(people.paolo, `/conversations/${elenaConv}`)).statusCode).toBe(404);
    expect((await get(people.paolo, `/conversations/${elenaConv}/messages`)).statusCode).toBe(404);
    expect((await send(people.paolo, elenaConv)).statusCode).toBe(404);
    expect((await get(people.paolo, `/conversations/${id(777)}`)).statusCode).toBe(404);
    expect((await get(people.paolo, '/conversations/not-a-uuid')).statusCode).toBe(404);
  });

  it('an agent sees only assigned clients; search and unread filter work', async () => {
    const elenaConv = await convOf(people.elena);
    await convOf(people.bianca);
    await send(people.elena, elenaConv, 'Question');
    const all = await get(people.agentA, '/conversations');
    expect(all.statusCode).toBe(200);
    const names = all.json().items.map((c: { client: { fullName: string } }) => c.client.fullName);
    expect(names.sort()).toEqual(['Elena Rostova', 'Paolo Reyes']);
    const search = await get(people.agentA, '/conversations?q=pao');
    expect(search.json().items.map((c: { client: { fullName: string } }) => c.client.fullName)).toEqual(['Paolo Reyes']);
    const unread = await get(people.agentA, '/conversations?unreadOnly=true');
    expect(unread.json().items).toHaveLength(1);
    expect(unread.json().items[0]).toMatchObject({ id: elenaConv, unreadCount: 1, lastMessage: { body: 'Question' } });
    // Agent B cannot open Elena's conversation.
    expect((await get(people.agentB, `/conversations/${elenaConv}`)).statusCode).toBe(404);
  });

  it('reassignment: the new agent sees the full history and the old agent loses access', async () => {
    const conv = await convOf(people.elena);
    await send(people.elena, conv, 'one');
    await send(people.agentA, conv, 'two');
    await prisma.directoryUser.update({ where: { userId: people.elena.userId }, data: { reportsTo: people.agentB.userId } });
    const hist = await get(people.agentB, `/conversations/${conv}/messages`);
    expect(hist.statusCode).toBe(200);
    expect(hist.json().items.map((m: { body: string }) => m.body)).toEqual(['two', 'one']);
    for (const res of [await get(people.agentA, `/conversations/${conv}/messages`), await send(people.agentA, conv, 'still here?')]) {
      expect([403, 404]).toContain(res.statusCode);
    }
  });

  it('a waiting client can read but gets NO_AGENT_ASSIGNED on send', async () => {
    const conv = await convOf(people.waiting);
    const res = await send(people.waiting, conv);
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('NO_AGENT_ASSIGNED');
    expect((await get(people.waiting, `/conversations/${conv}/messages`)).statusCode).toBe(200);
    const summary = await get(people.waiting, `/conversations/${conv}`);
    expect(summary.json().agent).toBeNull();
  });

  it('a repeated clientMessageId stores one message and returns it', async () => {
    const conv = await convOf(people.elena);
    const a = await send(people.elena, conv, 'once', 'same-id');
    const b = await send(people.elena, conv, 'once', 'same-id');
    expect(a.statusCode).toBe(201);
    expect(b.statusCode).toBe(201);
    expect(b.json().id).toBe(a.json().id);
    expect(await prisma.message.count({ where: { conversationId: conv } })).toBe(1);
    // The same id from the other side is a different message.
    expect((await send(people.agentA, conv, 'reply', 'same-id')).json().id).not.toBe(a.json().id);
  });

  it('rejects empty, blank and over-long bodies', async () => {
    const conv = await convOf(people.elena);
    expect((await send(people.elena, conv, '')).statusCode).toBe(400);
    expect((await send(people.elena, conv, '   ')).statusCode).toBe(400);
    expect((await send(people.elena, conv, 'x'.repeat(2001))).statusCode).toBe(400);
    expect((await send(people.elena, conv, 'x'.repeat(2000))).statusCode).toBe(201);
  });

  it('history pages by 30 with hasMore and the before cursor', async () => {
    const conv = await convOf(people.elena);
    for (let i = 1; i <= 65; i++) await send(i % 2 ? people.elena : people.agentA, conv, `m${i}`);
    const p1 = (await get(people.elena, `/conversations/${conv}/messages`)).json();
    expect(p1.items).toHaveLength(30);
    expect(p1.items[0].body).toBe('m65');
    expect(p1.hasMore).toBe(true);
    const p2 = (await get(people.elena, `/conversations/${conv}/messages?before=${p1.items[29].id}`)).json();
    expect(p2.items[0].body).toBe('m35');
    expect(p2.hasMore).toBe(true);
    const p3 = (await get(people.elena, `/conversations/${conv}/messages?before=${p2.items[29].id}`)).json();
    expect(p3.items.map((m: { body: string }) => m.body)).toEqual(['m5', 'm4', 'm3', 'm2', 'm1']);
    expect(p3.hasMore).toBe(false);
    expect((await get(people.elena, `/conversations/${conv}/messages?limit=31`)).statusCode).toBe(400);
  });

  it('read position sets unread counts', async () => {
    const conv = await convOf(people.elena);
    await send(people.elena, conv, 'a');
    const last = (await send(people.elena, conv, 'b')).json();
    await send(people.agentA, conv, 'my own message does not count');
    expect((await get(people.agentA, `/conversations/${conv}`)).json().unreadCount).toBe(2);
    expect((await post(people.agentA, `/conversations/${conv}/read`, { lastReadMessageId: last.id })).statusCode).toBe(204);
    expect((await get(people.agentA, `/conversations/${conv}`)).json().unreadCount).toBe(0);
    expect((await get(people.elena, `/conversations/${conv}`)).json().unreadCount).toBe(1);
    // A message from another conversation is not accepted.
    const other = await convOf(people.paolo);
    const foreign = (await send(people.paolo, other, 'x')).json();
    expect((await post(people.agentA, `/conversations/${conv}/read`, { lastReadMessageId: foreign.id })).statusCode).toBe(404);
  });

  it('a manager reads only while an escalation is Open; Admin is always refused', async () => {
    const conv = await convOf(people.elena);
    await send(people.elena, conv, 'help');
    expect((await get(people.manager, `/conversations/${conv}/messages`)).statusCode).toBe(403);
    expect((await get(people.manager, '/conversations')).json().items).toEqual([]);
    const esc = await prisma.escalation.create({
      data: { conversationId: conv, escalatedByUserId: people.agentA.userId, managerUserId: people.manager.userId, reason: 'Needs a manager', status: 'Open' },
    });
    expect((await get(people.manager, `/conversations/${conv}/messages`)).statusCode).toBe(200);
    const list = (await get(people.manager, '/conversations')).json().items;
    expect(list).toHaveLength(1);
    expect(list[0].openEscalation).toMatchObject({ id: esc.id, reason: 'Needs a manager', status: 'Open', escalatedBy: { fullName: 'Maya Santos' } });
    expect((await send(people.manager, conv, 'Manager here')).statusCode).toBe(201);
    // A manager of another team never sees it.
    expect([403, 404]).toContain((await get(people.otherManager, `/conversations/${conv}/messages`)).statusCode);
    await prisma.escalation.update({ where: { id: esc.id }, data: { status: 'Resolved', resolvedAt: new Date(), resolvedByUserId: people.manager.userId } });
    expect((await get(people.manager, `/conversations/${conv}/messages`)).statusCode).toBe(403);
    for (const url of ['/conversations', `/conversations/${conv}`, `/conversations/${conv}/messages`]) {
      expect((await get(people.admin, url)).statusCode).toBe(403);
    }
    expect((await send(people.admin, conv)).statusCode).toBe(403);
  });

  it('message ids are time-ordered uuidv7', async () => {
    const conv = await convOf(people.elena);
    const a = (await send(people.elena, conv, 'a')).json().id as string;
    const b = (await send(people.elena, conv, 'b')).json().id as string;
    expect(a[14]).toBe('7');
    expect(b > a).toBe(true);
  });
});
