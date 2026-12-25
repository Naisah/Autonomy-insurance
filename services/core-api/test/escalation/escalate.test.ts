// Agent escalation (contract escalateConversation, story B4) against Postgres. Skips without Postgres.
// Guards the bug where the client's chat showed the agent's internal reason.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bearer, fetchJwks, migrate, people, reachable, resetChat, testDbUrl } from '../chat/helpers.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const DB = testDbUrl('autonomy_core_escalate_test');
const up = await reachable(DB);
if (!up) console.warn('escalate suite skipped: Postgres not reachable. Run `docker compose up -d postgres`.');

type Prisma = import('@prisma/client').PrismaClient;
let prisma: Prisma;
let app: FastifyInstance;
let events: typeof import('../../src/modules/chat/events.js');

describe.skipIf(!up)('agent escalation (Postgres)', () => {
  beforeAll(async () => {
    migrate(DB);
    const { PrismaClient } = await import('@prisma/client');
    prisma = new PrismaClient();
    const { buildApp } = await import('../../src/app.js');
    const { escalationRoutes } = await import('../../src/modules/escalation/routes.js');
    const { chatRoutes } = await import('../../src/modules/chat/routes.js');
    events = await import('../../src/modules/chat/events.js');
    app = await buildApp({ modulesDir: path.join(here, 'no-modules') });
    await app.register(chatRoutes({ fetch: fetchJwks, rateLimitMax: 100_000 }));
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

  it('the client sees that a manager joined, not the reason; the note goes out live; a second one is 409', async () => {
    const list = await app.inject({ method: 'GET', url: '/conversations', headers: bearer(people.elena) });
    const conv = list.json().items[0].id as string;
    const live: string[] = [];
    const on = (e: { message: { body: string } }) => live.push(e.message.body);
    events.chatEvents.on('message', on);
    try {
      const res = await app.inject({ method: 'POST', url: `/conversations/${conv}/escalate`, headers: bearer(people.agentA), payload: { reason: 'Client wants a refund outside policy' } });
      expect(res.statusCode).toBe(201);
      expect(res.json()).toMatchObject({ reason: 'Client wants a refund outside policy', status: 'Open' });
    } finally {
      events.chatEvents.off('message', on);
    }
    expect(live).toEqual(['A manager has been added to this chat']);
    const hist = await app.inject({ method: 'GET', url: `/conversations/${conv}/messages`, headers: bearer(people.elena) });
    const bodies = hist.json().items.map((m: { body: string }) => m.body);
    expect(bodies).toContain('A manager has been added to this chat');
    expect(bodies.join(' ')).not.toContain('refund');
    const again = await app.inject({ method: 'POST', url: `/conversations/${conv}/escalate`, headers: bearer(people.agentA), payload: { reason: 'Again' } });
    expect(again.statusCode).toBe(409);
  });

  // Guards the races where escalating twice at once answered 500, and resolving twice at once
  // wrote two "resolved" lines into the client's chat.
  it('escalate and resolve sent together: one wins, the rest get 409, the chat gets one line each', async () => {
    const conv = (await app.inject({ method: 'GET', url: '/conversations', headers: bearer(people.elena) })).json().items[0].id as string;
    const send = () => app.inject({ method: 'POST', url: `/conversations/${conv}/escalate`, headers: bearer(people.agentA), payload: { reason: 'Race' } });
    const sent = await Promise.all([send(), send(), send()]);
    expect(sent.map((r) => r.statusCode).sort()).toEqual([201, 409, 409]);
    const id = sent.find((r) => r.statusCode === 201)!.json().id as string;
    const resolve = () => app.inject({ method: 'POST', url: `/escalations/${id}/resolve`, headers: bearer(people.manager), payload: {} });
    const done = await Promise.all([resolve(), resolve(), resolve()]);
    expect(done.map((r) => r.statusCode).sort()).toEqual([200, 409, 409]);
    const lines = await prisma.message.count({ where: { conversationId: conv, kind: 'System', body: { startsWith: 'Escalation resolved' } } });
    expect(lines).toBe(1);
  });
});
