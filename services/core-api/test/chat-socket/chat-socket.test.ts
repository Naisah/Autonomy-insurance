// T034 chat over Socket.IO against Postgres and a real listening server. Skips without Postgres.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';
import { io as connect, type Socket } from 'socket.io-client';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bearer, fetchJwks, migrate, people, reachable, resetChat, testDbUrl, token, userToken, type Person } from '../chat/helpers.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const DB = testDbUrl('autonomy_core_chat_socket_test');
const up = await reachable(DB);
if (!up) console.warn('chat-socket suite skipped: Postgres not reachable. Run `docker compose up -d postgres`.');

type Prisma = import('@prisma/client').PrismaClient;
let prisma: Prisma;
let app: FastifyInstance;
let base: string;
const open: Socket[] = [];

function client(auth: unknown): Socket {
  const s = connect(base, { auth: auth as Record<string, unknown>, transports: ['websocket'], reconnection: false, forceNew: true });
  open.push(s);
  return s;
}

async function connected(who: Person): Promise<Socket> {
  const s = client({ token: userToken(who) });
  await new Promise<void>((resolve, reject) => {
    s.once('connect', () => resolve());
    s.once('connect_error', (e) => reject(e));
  });
  return s;
}

function next<T>(s: Socket, event: string, ms = 2000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`no ${event} within ${ms} ms`)), ms);
    s.once(event, (v: T) => (clearTimeout(t), resolve(v)));
  });
}

const call = <T = Record<string, unknown>>(s: Socket, event: string, payload: unknown) =>
  s.timeout(2000).emitWithAck(event, payload) as Promise<T>;

async function convOf(who: Person): Promise<string> {
  const res = await app.inject({ method: 'GET', url: '/conversations', headers: bearer(who) });
  return res.json().items[0].id;
}

describe.skipIf(!up)('chat over Socket.IO (Postgres)', () => {
  beforeAll(async () => {
    migrate(DB);
    const { PrismaClient } = await import('@prisma/client');
    prisma = new PrismaClient();
    const { buildApp } = await import('../../src/app.js');
    const { chatRoutes } = await import('../../src/modules/chat/routes.js');
    const { chatSocket } = await import('../../src/modules/chat-socket/routes.js');
    app = await buildApp({ modulesDir: path.join(here, 'no-modules') });
    await app.register(chatRoutes({ fetch: fetchJwks, rateLimitMax: 100_000 }));
    await app.register(chatSocket({ fetch: fetchJwks, sweepMs: 200 }));
    await app.listen({ port: 0, host: '127.0.0.1' });
    base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  beforeEach(async () => {
    await resetChat(prisma);
  });

  afterEach(() => {
    for (const s of open.splice(0)) s.disconnect();
  });

  it('a message reaches the other side within 2 seconds, both ways, with an ack first', async () => {
    const conv = await convOf(people.elena);
    const elena = await connected(people.elena);
    const maya = await connected(people.agentA);
    expect(await call(elena, 'conversation:join', { conversationId: conv })).toEqual({ ok: true });
    expect(await call(maya, 'conversation:join', { conversationId: conv })).toEqual({ ok: true });

    const started = Date.now();
    const arrived = next<{ body: string; sender: { fullName: string } }>(maya, 'message:new');
    const acked = next<{ clientMessageId: string; id: string }>(elena, 'message:ack');
    elena.emit('message:send', { conversationId: conv, clientMessageId: 'e-1', body: 'Hello Maya' });
    const [ack, msg] = await Promise.all([acked, arrived]);
    expect(Date.now() - started).toBeLessThan(2000);
    expect(ack.clientMessageId).toBe('e-1');
    expect(msg).toMatchObject({ id: ack.id, body: 'Hello Maya', sender: { fullName: 'Elena Rostova' } });

    const back = new Promise<{ body: string }>((resolve) => elena.on('message:new', (m: { body: string }) => m.body === 'Hi Elena' && resolve(m)));
    maya.emit('message:send', { conversationId: conv, clientMessageId: 'm-1', body: 'Hi Elena' });
    expect((await back).body).toBe('Hi Elena');
  });

  it('a resend after reconnect gives one stored message and the same ack', async () => {
    const conv = await convOf(people.elena);
    const first = await connected(people.elena);
    await call(first, 'conversation:join', { conversationId: conv });
    const a = await call<{ ok: boolean; id: string }>(first, 'message:send', { conversationId: conv, clientMessageId: 'retry-1', body: 'once' });
    first.disconnect();
    const again = await connected(people.elena);
    await call(again, 'conversation:join', { conversationId: conv });
    const b = await call<{ ok: boolean; id: string }>(again, 'message:send', { conversationId: conv, clientMessageId: 'retry-1', body: 'once' });
    expect(a.ok && b.ok).toBe(true);
    expect(b.id).toBe(a.id);
    expect(await prisma.message.count({ where: { conversationId: conv } })).toBe(1);
  });

  it('refuses a missing, invalid, expired or service token', async () => {
    for (const auth of [{}, { token: 'nope' }, { token: token({ sub: people.elena.userId, role: 'Client', sid: 'x' }, { expSeconds: -10 }) }, { token: token({ sub: 'svc', scope: 'directory:write' }) }]) {
      const s = client(auth);
      const err = await new Promise<Error>((resolve) => s.once('connect_error', resolve));
      expect(err.message).toBe('UNAUTHORIZED');
    }
  });

  it('rejects joining another client\'s room, and Admin joining any room', async () => {
    const conv = await convOf(people.elena);
    const paolo = await connected(people.paolo);
    expect(await call(paolo, 'conversation:join', { conversationId: conv })).toEqual({ ok: false, code: 'NOT_FOUND' });
    const admin = await connected(people.admin);
    expect((await call<{ ok: boolean }>(admin, 'conversation:join', { conversationId: conv })).ok).toBe(false);
    expect((await call<{ ok: boolean; code: string }>(paolo, 'message:send', { conversationId: conv, clientMessageId: 'x', body: 'hi' })).code).toBe('NOT_FOUND');
  });

  it('a waiting client gets NO_AGENT_ASSIGNED on send', async () => {
    const conv = await convOf(people.waiting);
    const s = await connected(people.waiting);
    expect(await call(s, 'conversation:join', { conversationId: conv })).toEqual({ ok: true });
    expect(await call(s, 'message:send', { conversationId: conv, clientMessageId: 'w', body: 'hi' })).toEqual({ ok: false, code: 'NO_AGENT_ASSIGNED', clientMessageId: 'w' });
  });

  it('after reassignment the old agent gets access_revoked and no further messages', async () => {
    const conv = await convOf(people.elena);
    const elena = await connected(people.elena);
    const maya = await connected(people.agentA);
    await call(elena, 'conversation:join', { conversationId: conv });
    await call(maya, 'conversation:join', { conversationId: conv });
    const revoked = next<{ conversationId: string }>(maya, 'access_revoked');
    await prisma.directoryUser.update({ where: { userId: people.elena.userId }, data: { reportsTo: people.agentB.userId } });
    expect(await revoked).toEqual({ conversationId: conv });
    let leaked = false;
    maya.on('message:new', () => (leaked = true));
    const ben = await connected(people.agentB);
    expect(await call(ben, 'conversation:join', { conversationId: conv })).toEqual({ ok: true });
    const got = next<{ body: string }>(ben, 'message:new');
    elena.emit('message:send', { conversationId: conv, clientMessageId: 'after', body: 'new agent?' });
    expect((await got).body).toBe('new agent?');
    await new Promise((r) => setTimeout(r, 300));
    expect(leaked).toBe(false);
  });

  it('REST sends reach the room, and the other side gets an unread count; read clears it', async () => {
    const conv = await convOf(people.elena);
    const maya = await connected(people.agentA);
    await call(maya, 'conversation:join', { conversationId: conv });
    const arrived = next<{ id: string; body: string }>(maya, 'message:new');
    const unread = next<{ conversationId: string; unreadCount: number }>(maya, 'conversation:unread');
    const res = await app.inject({ method: 'POST', url: `/conversations/${conv}/messages`, headers: bearer(people.elena), payload: { body: 'via REST', clientMessageId: 'r-1' } });
    expect(res.statusCode).toBe(201);
    const msg = await arrived;
    expect(msg.body).toBe('via REST');
    expect(await unread).toEqual({ conversationId: conv, unreadCount: 1 });
    const cleared = next<{ unreadCount: number }>(maya, 'conversation:unread');
    expect(await call(maya, 'conversation:read', { conversationId: conv, lastReadMessageId: msg.id })).toEqual({ ok: true });
    expect((await cleared).unreadCount).toBe(0);
  });

  it('rejects an empty or over-long body without storing it', async () => {
    const conv = await convOf(people.elena);
    const s = await connected(people.elena);
    expect((await call<{ code: string }>(s, 'message:send', { conversationId: conv, clientMessageId: 'a', body: '' })).code).toBe('VALIDATION');
    expect((await call<{ code: string }>(s, 'message:send', { conversationId: conv, clientMessageId: 'b', body: 'x'.repeat(2001) })).code).toBe('VALIDATION');
    expect(await prisma.message.count()).toBe(0);
  });
});
