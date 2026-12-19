import type { FastifyPluginAsync } from 'fastify';
import type { Server, Socket } from 'socket.io';
import { z } from 'zod';
import { getDirectoryLookup, type Actor } from '../../access/can.js';
import { AppError } from '../../errors.js';
import { createJwksCache, type FetchLike } from '../../plugins/auth/jwks.js';
import { verifyToken } from '../../plugins/auth/verify.js';
import { chatEvents } from '../chat/events.js';
import { BODY_MAX, mayRead, markRead, prisma, sendMessage, unreadCount, type MessageDto } from '../chat/service.js';

// Chat over Socket.IO (T034, spec 03 section 7, contract "Real-time chat"). Persist first, then
// emit. Every join, every delivery and a short sweep re-check access, so a reassigned-away agent
// gets `access_revoked` and nothing more. Message text and tokens are never logged.

export interface ChatSocketOptions {
  jwksUrl?: string;
  audience?: string;
  issuer?: string;
  fetch?: FetchLike;
  now?: () => number;
  /** How often open rooms are re-checked for lost access. */
  sweepMs?: number;
}

const Join = z.object({ conversationId: z.string().uuid() });
const Send = z.object({
  conversationId: z.string().uuid(),
  clientMessageId: z.string().min(1).max(64),
  body: z.string().min(1).max(BODY_MAX).refine((s) => s.trim().length > 0),
});
const Read = z.object({ conversationId: z.string().uuid(), lastReadMessageId: z.string().uuid() });

type Ack = ((res: Record<string, unknown>) => void) | undefined;

interface SocketData {
  userId: string;
  conversations: Set<string>;
}

const room = (conversationId: string) => `conv:${conversationId}`;
const userRoom = (userId: string) => `user:${userId}`;

function codeOf(e: unknown): string {
  if (e instanceof AppError) return e.code;
  if (e instanceof z.ZodError) return 'VALIDATION';
  return 'INTERNAL';
}

/** The caller as the projection knows them now (live role and status). */
async function liveActor(userId: string): Promise<Actor | null> {
  const me = await (await getDirectoryLookup()).get(userId);
  return me && me.status === 'Active' ? me : null;
}

/** Everyone who should get unread updates for a conversation, except the sender. */
async function participants(conversationId: string): Promise<string[]> {
  const p = await prisma();
  const conv = await p.conversation.findUnique({ where: { id: conversationId }, select: { clientUserId: true } });
  if (!conv) return [];
  const client = await p.directoryUser.findUnique({ where: { userId: conv.clientUserId }, select: { reportsTo: true } });
  const esc = await p.escalation.findFirst({ where: { conversationId, status: 'Open' }, select: { managerUserId: true } });
  return [conv.clientUserId, client?.reportsTo, esc?.managerUserId].filter((x): x is string => !!x);
}

function revoke(socket: Socket, conversationId: string): void {
  const data = socket.data as SocketData;
  data.conversations.delete(conversationId);
  void socket.leave(room(conversationId));
  socket.emit('access_revoked', { conversationId });
}

/** Re-checks one socket's access to a conversation; revokes it when lost. */
async function stillAllowed(socket: Socket, conversationId: string): Promise<boolean> {
  const data = socket.data as SocketData;
  const actor = await liveActor(data.userId);
  if (actor && (await mayRead(actor, conversationId))) return true;
  revoke(socket, conversationId);
  return false;
}

/** Sends a stored message to everyone in the room who may still read it. */
export async function deliver(io: Server, conversationId: string, message: MessageDto): Promise<void> {
  const sockets = await io.in(room(conversationId)).fetchSockets();
  await Promise.all(
    sockets.map(async (remote) => {
      const socket = io.sockets.sockets.get(remote.id);
      if (socket && (await stillAllowed(socket, conversationId))) socket.emit('message:new', message);
    }),
  );
}

async function pushUnread(io: Server, conversationId: string, exceptUserId: string | null): Promise<void> {
  for (const userId of await participants(conversationId)) {
    if (userId === exceptUserId) continue;
    io.to(userRoom(userId)).emit('conversation:unread', { conversationId, unreadCount: await unreadCount(conversationId, userId) });
  }
}

/**
 * Emitter for other writers (attachments T033b, AI handoff T043): they store the message, then
 * call chatEvents.emit('message', ...) or this function; both reach the room the same way.
 */
export function emitMessage(conversationId: string, message: MessageDto, senderUserId: string | null): void {
  chatEvents.emit('message', { conversationId, message, senderUserId });
}

export function chatSocket(opts: ChatSocketOptions = {}): FastifyPluginAsync {
  return async (app) => {
    const io = app.io;
    const audience = opts.audience ?? process.env.JWT_AUDIENCE ?? 'core-api';
    const issuer = opts.issuer ?? process.env.JWT_ISSUER ?? 'autonomy-auth';
    const jwks = createJwksCache({
      url: opts.jwksUrl ?? process.env.AUTH_JWKS_URL ?? 'http://localhost:4001/.well-known/jwks.json',
      fetch: opts.fetch,
      now: opts.now,
    });

    // Handshake: a user access token for core-api. Service tokens and anything invalid are refused.
    io.use(async (socket, next) => {
      const token = (socket.handshake.auth as { token?: unknown } | undefined)?.token;
      try {
        const c = typeof token === 'string' ? await verifyToken(token, (kid) => jwks.getKey(kid), { audience, issuer, now: opts.now }) : null;
        if (!c || c.scope !== undefined || typeof c.sid !== 'string' || typeof c.role !== 'string') return next(new Error('UNAUTHORIZED'));
        if (!(await liveActor(c.sub))) return next(new Error('UNAUTHORIZED'));
        socket.data = { userId: c.sub, conversations: new Set<string>() } satisfies SocketData;
        return next();
      } catch {
        return next(new Error('UNAUTHORIZED'));
      }
    });

    io.on('connection', (socket) => {
      const data = socket.data as SocketData;
      void socket.join(userRoom(data.userId));

      socket.on('conversation:join', async (payload: unknown, ack: Ack) => {
        try {
          const { conversationId } = Join.parse(payload);
          const actor = await liveActor(data.userId);
          if (!actor) throw new AppError('UNAUTHORIZED', 'Sign in again');
          if (!(await mayRead(actor, conversationId))) throw new AppError('NOT_FOUND', 'Not found');
          data.conversations.add(conversationId);
          await socket.join(room(conversationId));
          ack?.({ ok: true });
        } catch (e) {
          ack?.({ ok: false, code: codeOf(e) });
        }
      });

      socket.on('message:send', async (payload: unknown, ack: Ack) => {
        let clientMessageId: string | undefined;
        try {
          const input = Send.parse(payload);
          clientMessageId = input.clientMessageId;
          const actor = await liveActor(data.userId);
          if (!actor) throw new AppError('UNAUTHORIZED', 'Sign in again');
          // Persist first. A new message reaches the room through chatEvents; a repeat only re-acks.
          const res = await sendMessage(actor, input.conversationId, { body: input.body, clientMessageId: input.clientMessageId });
          const confirm = { clientMessageId: input.clientMessageId, id: res.message.id, createdAt: res.message.createdAt };
          socket.emit('message:ack', confirm);
          ack?.({ ok: true, ...confirm });
        } catch (e) {
          ack?.({ ok: false, code: codeOf(e), clientMessageId });
        }
      });

      socket.on('conversation:read', async (payload: unknown, ack: Ack) => {
        try {
          const input = Read.parse(payload);
          const actor = await liveActor(data.userId);
          if (!actor) throw new AppError('UNAUTHORIZED', 'Sign in again');
          await markRead(actor, input.conversationId, input.lastReadMessageId);
          ack?.({ ok: true });
        } catch (e) {
          ack?.({ ok: false, code: codeOf(e) });
        }
      });
    });

    const onMessage = ({ conversationId, message, senderUserId }: { conversationId: string; message: MessageDto; senderUserId: string | null }) => {
      void (async () => {
        await deliver(io, conversationId, message);
        await pushUnread(io, conversationId, senderUserId);
      })().catch((e: unknown) => app.log.error({ errName: (e as Error).name }, 'chat delivery failed'));
    };
    const onRead = ({ conversationId, userId }: { conversationId: string; userId: string }) => {
      void unreadCount(conversationId, userId)
        .then((n) => io.to(userRoom(userId)).emit('conversation:unread', { conversationId, unreadCount: n }))
        .catch((e: unknown) => app.log.error({ errName: (e as Error).name }, 'unread update failed'));
    };
    chatEvents.on('message', onMessage);
    chatEvents.on('read', onRead);

    // Sweep: a reassignment changes reports_to through the directory projection; open rooms are
    // re-checked so the old agent is removed without waiting for the next message.
    let sweeping = false;
    const timer = setInterval(() => {
      if (sweeping) return;
      sweeping = true;
      const work = [...io.sockets.sockets.values()].flatMap((s) => [...(s.data as SocketData).conversations].map((c) => stillAllowed(s, c)));
      void Promise.allSettled(work).finally(() => (sweeping = false));
    }, opts.sweepMs ?? 2000);
    timer.unref();

    app.addHook('onClose', async () => {
      clearInterval(timer);
      chatEvents.off('message', onMessage);
      chatEvents.off('read', onRead);
    });
  };
}

export default chatSocket();
