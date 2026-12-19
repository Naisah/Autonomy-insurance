// T043 handoff: one Handoff summary in the client's chat; staff never see the AI transcript.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { summarize } from '../../src/modules/ai/handoff.js';
import { FakeAiProvider } from '../../src/modules/ai/provider.js';
import { bearer, fetchJwks, migrate, people, reachable, resetChat, testDbUrl, type Person } from '../chat/helpers.js';

const here = path.dirname(fileURLToPath(import.meta.url));

describe('summary', () => {
  it('lists the questions, trimmed', () => {
    expect(summarize([])).toBe('The client asked to talk to their agent from the AI assistant.');
    const s = summarize(['How do claims work?', 'x'.repeat(300)]);
    expect(s).toContain('- How do claims work?');
    expect(s.split('\n').at(-1)!.length).toBeLessThanOrEqual(202);
  });
});

const DB = testDbUrl('autonomy_core_handoff_test');
const up = await reachable(DB);

type Prisma = import('@prisma/client').PrismaClient;
let prisma: Prisma;
let app: FastifyInstance;
const call = (who: Person, method: 'GET' | 'POST', url: string, payload?: object) =>
  app.inject({ method, url, headers: bearer(who), ...(payload ? { payload } : {}) });

describe.skipIf(!up)('handoff (Postgres)', () => {
  beforeAll(async () => {
    migrate(DB);
    const { PrismaClient } = await import('@prisma/client');
    prisma = new PrismaClient();
    const { buildApp } = await import('../../src/app.js');
    const { aiRoutes } = await import('../../src/modules/ai/routes.js');
    const { chatRoutes } = await import('../../src/modules/chat/routes.js');
    app = await buildApp({ modulesDir: path.join(here, 'no-modules') });
    await app.register(aiRoutes({ fetch: fetchJwks, rateLimitMax: 100_000 }, new FakeAiProvider(() => 'Answer from the assistant.')));
    await app.register(chatRoutes({ fetch: fetchJwks, rateLimitMax: 100_000 }));
    await app.ready();
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  beforeEach(async () => {
    await prisma.$executeRawUnsafe('TRUNCATE TABLE "ai_messages", "ai_conversations" CASCADE');
    await resetChat(prisma);
  });

  it('posts one Handoff summary the assigned agent can read, without the AI answers', async () => {
    await call(people.elena, 'POST', '/ai/conversation/messages', { body: 'How do I file a claim?' });
    const res = await call(people.elena, 'POST', '/ai/conversation/handoff');
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ agentStatus: 'Assigned', message: { kind: 'Handoff' } });
    expect(res.json().message.body).toContain('How do I file a claim?');
    expect(res.json().message.body).not.toContain('Answer from the assistant.');

    const conv = (await call(people.agentA, 'GET', '/conversations')).json().items.find((c: { client: { id: string } }) => c.client.id === people.elena.userId);
    const history = (await call(people.agentA, 'GET', `/conversations/${conv.id}/messages`)).json().items;
    const handoffs = history.filter((m: { kind: string }) => m.kind === 'Handoff');
    expect(handoffs).toHaveLength(1);
    expect(JSON.stringify(history)).not.toContain('Answer from the assistant.');
    expect((await call(people.agentA, 'GET', '/ai/conversation')).statusCode).toBe(403);
  });

  it('a waiting client still gets the summary queued', async () => {
    const res = await call(people.waiting, 'POST', '/ai/conversation/handoff');
    expect(res.statusCode).toBe(201);
    expect(res.json().agentStatus).toBe('Waiting');
    const n = await prisma.message.count({ where: { kind: 'Handoff', conversation: { clientUserId: people.waiting.userId } } });
    expect(n).toBe(1);
  });
});
