// T042 AI assistant with the fake provider, against Postgres. Unit parts run without Postgres.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { REFUSAL, checkReply } from '../../src/modules/ai/filter.js';
import { loadKnowledge, retrieve } from '../../src/modules/ai/knowledge.js';
import { FakeAiProvider, GeminiProvider, IDK, providerFromEnv, type Turn } from '../../src/modules/ai/provider.js';
import { ask } from '../../src/modules/ai/service.js';
import { bearer, fetchJwks, migrate, people, reachable, resetChat, testDbUrl, type Person } from '../chat/helpers.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const kb = loadKnowledge();

describe('knowledge, filter and provider choice', () => {
  it('loads the FAQ files and retrieves by keyword', () => {
    expect(kb.length).toBeGreaterThanOrEqual(15);
    expect(retrieve('What is a beneficiary?')[0]?.id).toBe('beneficiary');
    expect(retrieve('how do I file a claim')[0]?.id).toBe('claims');
    expect(retrieve('best pizza in Manila')).toEqual([]);
  });

  // Found on the emulator: "What is the weather today" got the term-life answer through the
  // keyword "what is". Question words alone never match; the topic words still do.
  it('everyday phrasings and one-letter typos reach the right file; near words do not', () => {
    const want: Array<[string, string]> = [
      ['clam status', 'claim-status'],
      ['beneficary meaning', 'beneficiary'],
      ['forgot my pasword', 'account'],
      ['estimte', 'estimate'],
      ['who gets the money if i die', 'beneficiary'],
      ['change my beneficiaries', 'beneficiary'],
      ['how much will my family get', 'coverage-amount'],
      ['agent requested changes', 'estimate-review'],
      ['how is premium calculated', 'premium-factors'],
      ['longer term cheaper?', 'premium-factors'],
      ['are you ai or human', 'ai-limits'],
      ['is this whole life', 'what-is-term-life'],
    ];
    for (const [q, id] of want) expect(retrieve(q)[0]?.id, q).toBe(id);
    for (const q of ['who won the game last night', 'i lost my phone', 'what is your name', 'my name is elena', 'How tall is Mount Apo?']) {
      expect(retrieve(q), q).toEqual([]);
    }
  });

  it('question words alone match nothing; the topic still does', () => {
    for (const q of ['What is the weather today?', 'Why is the sky blue?', 'When is Christmas?', 'How tall is Mount Apo?', 'Where can I buy shoes?']) {
      expect(retrieve(q), q).toEqual([]);
    }
    expect(retrieve('What is term life insurance?')[0]?.id).toBe('what-is-term-life');
    expect(retrieve('Why is my premium higher?')[0]?.id).toBe('premium-factors');
  });

  it('replaces unknown peso figures and claim decisions', () => {
    expect(checkReply('Your premium would be ₱1,818.88 a month.', kb)).toEqual({ body: REFUSAL, refused: true });
    expect(checkReply('It costs 2,000 pesos.', kb).refused).toBe(true);
    expect(checkReply('Your claim is approved.', kb).refused).toBe(true);
    expect(checkReply('A beneficiary receives the coverage amount.', kb)).toEqual({ body: 'A beneficiary receives the coverage amount.', refused: false });
  });

  it('uses the fake provider without a real key', () => {
    expect(providerFromEnv({}).name).toBe('fake');
    expect(providerFromEnv({ GEMINI_API_KEY: 'your-gemini-key-here' }).name).toBe('fake');
    expect(providerFromEnv({ GEMINI_API_KEY: 'k' }).name).toBe('gemini');
  });

  it('a slow or refusing Gemini fails fast, so the reply falls back to the FAQ', async () => {
    const hang = ((_u: string, init: RequestInit) =>
      new Promise((_, reject) => init.signal!.addEventListener('abort', () => reject(init.signal!.reason)))) as unknown as typeof fetch;
    const started = Date.now();
    await expect(new GeminiProvider('k', 'm', hang, 50).reply([{ role: 'User', body: 'hi' }], [])).rejects.toThrow();
    expect(Date.now() - started).toBeLessThan(2000);
    const badKey = (async () => new Response('{"error":{"status":"INVALID_ARGUMENT"}}', { status: 400 })) as unknown as typeof fetch;
    await expect(new GeminiProvider('bad', 'm', badKey).reply([{ role: 'User', body: 'hi' }], [])).rejects.toThrow('provider status 400');
  });

  it('Gemini request carries the rules and passages, key in a header', async () => {
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Hi.' }] } }] }), { status: 200 }));
    const g = new GeminiProvider('secret', 'm1', fetchFn as unknown as typeof fetch);
    expect(await g.reply([{ role: 'User', body: 'hello' }], kb.slice(0, 1))).toBe('Hi.');
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain('/models/m1:generateContent');
    expect(url).not.toContain('secret');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('secret');
    const sent = JSON.parse(String(init.body));
    expect(sent.systemInstruction.parts[0].text).toContain('Do not give legal or financial advice');
    expect(sent.systemInstruction.parts[0].text).toContain(kb[0]!.title);
    const bad = new GeminiProvider('k', 'm', (async () => new Response('{}', { status: 429 })) as unknown as typeof fetch);
    await expect(bad.reply([], [])).rejects.toThrow();
  });
});

const DB = testDbUrl('autonomy_core_ai_test');
const up = await reachable(DB);
if (!up) console.warn('AI suite skipped: Postgres not reachable. Run `docker compose up -d postgres`.');

type Prisma = import('@prisma/client').PrismaClient;
let prisma: Prisma;
let app: FastifyInstance;
let script: (h: Turn[]) => string | Promise<string> = (h) => `You asked: ${h.at(-1)!.body}`;

const call = (who: Person, method: 'GET' | 'POST' | 'DELETE', url: string, payload?: object) =>
  app.inject({ method, url, headers: bearer(who), ...(payload ? { payload } : {}) });
const askAi = (who: Person, body: string) => call(who, 'POST', '/ai/conversation/messages', { body });

describe.skipIf(!up)('AI routes (Postgres)', () => {
  beforeAll(async () => {
    migrate(DB);
    const { PrismaClient } = await import('@prisma/client');
    prisma = new PrismaClient();
    const { buildApp } = await import('../../src/app.js');
    const { aiRoutes } = await import('../../src/modules/ai/routes.js');
    const { chatRoutes } = await import('../../src/modules/chat/routes.js');
    app = await buildApp({ modulesDir: path.join(here, 'no-modules') });
    await app.register(aiRoutes({ fetch: fetchJwks, rateLimitMax: 100_000 }, new FakeAiProvider((h) => script(h))));
    await app.register(chatRoutes({ fetch: fetchJwks, rateLimitMax: 100_000 }));
    await app.ready();
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  beforeEach(async () => {
    script = (h) => `You asked: ${h.at(-1)!.body}`;
    await prisma.$executeRawUnsafe('TRUNCATE TABLE "ai_messages", "ai_conversations" CASCADE');
    await resetChat(prisma);
  });

  it('saves both messages; the chat is private to its owner; clear deletes it', async () => {
    const res = await askAi(people.elena, 'What is term life?');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ userMessage: { role: 'User', body: 'What is term life?' }, reply: { role: 'Assistant', refused: false }, handoffSuggested: false, source: 'model' });
    expect((await call(people.elena, 'GET', '/ai/conversation')).json().messages).toHaveLength(2);
    expect((await call(people.paolo, 'GET', '/ai/conversation')).json().messages).toHaveLength(0);
    for (const who of [people.agentA, people.manager, people.admin]) expect((await call(who, 'GET', '/ai/conversation')).statusCode).toBe(403);
    expect((await call(people.elena, 'DELETE', '/ai/conversation/messages')).statusCode).toBe(204);
    expect((await call(people.elena, 'GET', '/ai/conversation')).json().messages).toHaveLength(0);
  });

  it('validates the body', async () => {
    expect((await askAi(people.elena, '   ')).statusCode).toBe(400);
    expect((await askAi(people.elena, 'x'.repeat(1001))).statusCode).toBe(400);
  });

  it('the 21st message in an hour is 429', async () => {
    for (let i = 0; i < 20; i++) expect((await askAi(people.elena, `q${i}`)).statusCode).toBe(200);
    const res = await askAi(people.elena, 'one more');
    expect(res.statusCode).toBe(429);
    expect(res.json().error.code).toBe('RATE_LIMITED');
    expect((await askAi(people.paolo, 'hi')).statusCode).toBe(200);
  });

  it('the filter replaces a personal peso figure', async () => {
    script = () => 'Your premium is ₱1,818.88 a month.';
    const res = (await askAi(people.elena, 'How much will I pay?')).json();
    expect(res.reply).toMatchObject({ body: REFUSAL, refused: true });
  });

  it('falls back to the knowledge base when the provider fails', async () => {
    script = () => {
      throw new Error('down');
    };
    const hit = (await askAi(people.elena, 'What is a beneficiary?')).json();
    expect(hit.source).toBe('fallback');
    expect(hit.reply.body).toContain('beneficiary');
    const miss = (await askAi(people.elena, 'best pizza nearby')).json();
    expect(miss.reply.body).toContain('your agent can');
  });

  it('a provider failure is reported without the message text', async () => {
    const reasons: string[] = [];
    const failing = new FakeAiProvider(() => {
      throw new Error('provider status 400');
    });
    const out = await ask(failing, people.elena.userId, 'What is a beneficiary?', new Date(), (r) => reasons.push(r));
    expect(out.source).toBe('fallback');
    expect(reasons).toEqual(['provider status 400']);
  });

  it('two "I don\'t know" answers in a row suggest the handoff; a real answer resets it', async () => {
    script = () => IDK;
    expect((await askAi(people.elena, 'a')).json().handoffSuggested).toBe(false);
    expect((await askAi(people.elena, 'b')).json().handoffSuggested).toBe(true);
    script = () => 'Term life covers a fixed number of years.';
    expect((await askAi(people.elena, 'c')).json().handoffSuggested).toBe(false);
    script = () => IDK;
    expect((await askAi(people.elena, 'd')).json().handoffSuggested).toBe(false);
  });
});
