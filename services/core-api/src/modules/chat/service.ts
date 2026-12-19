import type { Prisma, PrismaClient } from '@prisma/client';
import { can, type Actor } from '../../access/can.js';
import { db } from '../../db.js';
import { AppError } from '../../errors.js';
import { chatEvents } from './events.js';
import { uuidv7 } from './uuid.js';

// Chat service (T033, spec 03 section 7). The REST routes, the socket server (T034) and the
// attachment and handoff writers use these functions so every path applies the same access
// rule: the client and their current agent, and the agent's manager only while an escalation
// is Open (access module, action 'chat'). Message text is never logged.

export const PAGE_SIZE = 30;
export const BODY_MAX = 2000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function prisma(): Promise<PrismaClient> {
  return (await db()) as unknown as PrismaClient;
}

export interface PersonRef {
  id: string;
  fullName: string;
}

export interface AttachmentDto {
  id: string;
  fileName: string;
  mimeType: 'image/jpeg' | 'image/png' | 'application/pdf';
  sizeBytes: number;
}

export interface MessageDto {
  id: string;
  conversationId: string;
  sender: PersonRef | null;
  senderRole: 'Client' | 'Agent' | 'Manager' | 'Admin' | null;
  kind: 'Text' | 'System' | 'Handoff' | 'Attachment';
  body: string;
  clientMessageId: string | null;
  createdAt: string;
  attachment: AttachmentDto | null;
}

export interface EscalationDto {
  id: string;
  conversationId: string;
  client: PersonRef;
  escalatedBy: PersonRef;
  reason: string;
  status: 'Open' | 'Resolved';
  createdAt: string;
  resolvedAt: string | null;
}

export interface ConversationSummaryDto {
  id: string;
  client: PersonRef;
  agent: PersonRef | null;
  lastMessage: MessageDto | null;
  unreadCount: number;
  openEscalation: EscalationDto | null;
}

const MIME: Record<string, AttachmentDto['mimeType']> = {
  ImageJpeg: 'image/jpeg',
  ImagePng: 'image/png',
  Pdf: 'application/pdf',
};

type MessageRow = Prisma.MessageGetPayload<{ include: { attachment: true } }>;
type People = Map<string, { fullName: string; role: MessageDto['senderRole'] }>;

async function people(p: PrismaClient, ids: (string | null | undefined)[]): Promise<People> {
  const want = [...new Set(ids.filter((x): x is string => !!x))];
  const rows = want.length
    ? await p.directoryUser.findMany({ where: { userId: { in: want } }, select: { userId: true, fullName: true, role: true } })
    : [];
  return new Map(rows.map((r) => [r.userId, { fullName: r.fullName, role: r.role }]));
}

function ref(map: People, id: string | null | undefined): PersonRef | null {
  if (!id) return null;
  return { id, fullName: map.get(id)?.fullName ?? 'Former user' };
}

export function toMessageDto(m: MessageRow, map: People): MessageDto {
  return {
    id: m.id,
    conversationId: m.conversationId,
    sender: ref(map, m.senderUserId),
    senderRole: m.senderUserId ? (map.get(m.senderUserId)?.role ?? null) : null,
    kind: m.kind,
    body: m.body,
    clientMessageId: m.clientMessageId,
    createdAt: m.createdAt.toISOString(),
    attachment: m.attachment
      ? { id: m.attachment.id, fileName: m.attachment.fileName, mimeType: MIME[m.attachment.mimeType]!, sizeBytes: m.attachment.sizeBytes }
      : null,
  };
}

export async function messageDtos(rows: MessageRow[]): Promise<MessageDto[]> {
  const map = await people(await prisma(), rows.map((r) => r.senderUserId));
  return rows.map((r) => toMessageDto(r, map));
}

/** The conversation of a client, created on first use (one per client, spec 04). */
export async function ensureConversation(clientUserId: string): Promise<{ id: string; clientUserId: string }> {
  const p = await prisma();
  return p.conversation.upsert({
    where: { clientUserId },
    update: {},
    create: { clientUserId },
    select: { id: true, clientUserId: true },
  });
}

export async function openEscalationOf(conversationId: string) {
  const p = await prisma();
  return p.escalation.findFirst({ where: { conversationId, status: 'Open' } });
}

export interface OpenedConversation {
  id: string;
  clientUserId: string;
  /** The client's current agent from the projection; null while the client waits. */
  agentUserId: string | null;
}

/**
 * Loads a conversation and checks the caller may read it (mode 'read') or post to it ('write').
 * Unknown ids and other clients' conversations are 404 (A5). A waiting client may read but
 * gets NO_AGENT_ASSIGNED on write.
 */
export async function openConversation(actor: Actor, conversationId: string, mode: 'read' | 'write'): Promise<OpenedConversation> {
  if (!UUID.test(conversationId)) throw new AppError('NOT_FOUND', 'Not found');
  const p = await prisma();
  const conv = await p.conversation.findUnique({ where: { id: conversationId }, select: { id: true, clientUserId: true } });
  if (!conv) throw new AppError('NOT_FOUND', 'Not found');
  const esc = actor.role === 'Manager' ? await openEscalationOf(conv.id) : null;
  const decision = await can(actor, 'chat', { kind: 'client', clientId: conv.clientUserId }, { openEscalation: !!esc && esc.managerUserId === actor.userId });
  if (decision === 'not_found') throw new AppError('NOT_FOUND', 'Not found');
  if (decision === 'forbidden') throw new AppError('FORBIDDEN', "You don't have access to this");
  const client = await p.directoryUser.findUnique({ where: { userId: conv.clientUserId }, select: { reportsTo: true } });
  const agentUserId = client?.reportsTo ?? null;
  if (mode === 'write' && actor.role === 'Client' && !agentUserId) {
    throw new AppError('NO_AGENT_ASSIGNED', "You're waiting for an agent");
  }
  return { id: conv.id, clientUserId: conv.clientUserId, agentUserId };
}

/** Same as openConversation but answers true or false (socket joins and re-checks). */
export async function mayRead(actor: Actor, conversationId: string): Promise<boolean> {
  try {
    await openConversation(actor, conversationId, 'read');
    return true;
  } catch {
    return false;
  }
}

export async function unreadCount(conversationId: string, userId: string): Promise<number> {
  const p = await prisma();
  const read = await p.conversationRead.findUnique({ where: { conversationId_userId: { conversationId, userId } } });
  return p.message.count({
    where: {
      conversationId,
      OR: [{ senderUserId: null }, { senderUserId: { not: userId } }],
      ...(read?.lastReadMessageId ? { id: { gt: read.lastReadMessageId } } : {}),
    },
  });
}

export interface SendInput {
  body: string;
  clientMessageId: string;
}

export interface SendResult {
  conversation: OpenedConversation;
  message: MessageDto;
  created: boolean;
}

function isUniqueViolation(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { code?: string }).code === 'P2002';
}

/** Stores a text message (persist first; the caller then emits). A repeated clientMessageId returns the stored one. */
export async function sendMessage(actor: Actor, conversationId: string, input: SendInput): Promise<SendResult> {
  const conversation = await openConversation(actor, conversationId, 'write');
  const p = await prisma();
  const key = { conversationId_senderUserId_clientMessageId: { conversationId, senderUserId: actor.userId, clientMessageId: input.clientMessageId } };
  const existing = await p.message.findUnique({ where: key, include: { attachment: true } });
  if (existing) return { conversation, message: (await messageDtos([existing]))[0]!, created: false };
  let row: MessageRow;
  try {
    row = await p.message.create({
      data: { id: uuidv7(), conversationId, senderUserId: actor.userId, kind: 'Text', body: input.body, clientMessageId: input.clientMessageId },
      include: { attachment: true },
    });
  } catch (e) {
    if (!isUniqueViolation(e)) throw e;
    const again = await p.message.findUnique({ where: key, include: { attachment: true } });
    if (!again) throw e;
    return { conversation, message: (await messageDtos([again]))[0]!, created: false };
  }
  const message = (await messageDtos([row]))[0]!;
  chatEvents.emit('message', { conversationId, message, senderUserId: actor.userId });
  return { conversation, message, created: true };
}

/** Saves the caller's read position. The message must belong to the conversation. */
export async function markRead(actor: Actor, conversationId: string, lastReadMessageId: string): Promise<void> {
  await openConversation(actor, conversationId, 'read');
  if (!UUID.test(lastReadMessageId)) throw new AppError('VALIDATION', 'Invalid request');
  const p = await prisma();
  const msg = await p.message.findFirst({ where: { id: lastReadMessageId, conversationId }, select: { id: true } });
  if (!msg) throw new AppError('NOT_FOUND', 'Not found');
  await p.conversationRead.upsert({
    where: { conversationId_userId: { conversationId, userId: actor.userId } },
    update: { lastReadMessageId },
    create: { conversationId, userId: actor.userId, lastReadMessageId },
  });
  chatEvents.emit('read', { conversationId, userId: actor.userId, lastReadMessageId });
}

export async function history(actor: Actor, conversationId: string, opts: { before?: string; limit?: number }) {
  await openConversation(actor, conversationId, 'read');
  const limit = Math.min(Math.max(opts.limit ?? PAGE_SIZE, 1), PAGE_SIZE);
  const p = await prisma();
  const rows = await p.message.findMany({
    where: { conversationId, ...(opts.before ? { id: { lt: opts.before } } : {}) },
    orderBy: { id: 'desc' },
    take: limit + 1,
    include: { attachment: true },
  });
  const page = rows.slice(0, limit);
  return { items: await messageDtos(page), hasMore: rows.length > limit };
}

async function escalationDto(p: PrismaClient, e: { id: string; conversationId: string; escalatedByUserId: string; reason: string; status: 'Open' | 'Resolved'; createdAt: Date; resolvedAt: Date | null }, clientUserId: string): Promise<EscalationDto> {
  const map = await people(p, [clientUserId, e.escalatedByUserId]);
  return {
    id: e.id,
    conversationId: e.conversationId,
    client: ref(map, clientUserId)!,
    escalatedBy: ref(map, e.escalatedByUserId)!,
    reason: e.reason,
    status: e.status,
    createdAt: e.createdAt.toISOString(),
    resolvedAt: e.resolvedAt ? e.resolvedAt.toISOString() : null,
  };
}

/** Summary of one conversation as seen by `viewerId`. */
export async function summary(conv: { id: string; clientUserId: string }, viewerId: string): Promise<ConversationSummaryDto & { lastActivity: number }> {
  const p = await prisma();
  const client = await p.directoryUser.findUnique({ where: { userId: conv.clientUserId }, select: { fullName: true, reportsTo: true } });
  const agentId = client?.reportsTo ?? null;
  const agent = agentId ? await p.directoryUser.findUnique({ where: { userId: agentId }, select: { fullName: true } }) : null;
  const last = await p.message.findFirst({ where: { conversationId: conv.id }, orderBy: { id: 'desc' }, include: { attachment: true } });
  const esc = await openEscalationOf(conv.id);
  return {
    id: conv.id,
    client: { id: conv.clientUserId, fullName: client?.fullName ?? 'Former user' },
    agent: agentId ? { id: agentId, fullName: agent?.fullName ?? 'Former user' } : null,
    lastMessage: last ? (await messageDtos([last]))[0]! : null,
    unreadCount: await unreadCount(conv.id, viewerId),
    openEscalation: esc ? await escalationDto(p, esc, conv.clientUserId) : null,
    lastActivity: last ? last.createdAt.getTime() : 0,
  };
}

export interface ListOptions {
  q?: string;
  unreadOnly?: boolean;
  limit?: number;
  cursor?: string;
}

/** Conversations visible to the caller (contract listConversations). */
export async function listConversations(actor: Actor, opts: ListOptions): Promise<{ items: ConversationSummaryDto[]; nextCursor: string | null }> {
  const p = await prisma();
  let convs: { id: string; clientUserId: string }[] = [];
  if (actor.role === 'Client') {
    convs = [await ensureConversation(actor.userId)];
  } else if (actor.role === 'Agent') {
    const clients = await p.directoryUser.findMany({
      where: {
        role: 'Client',
        reportsTo: actor.userId,
        ...(opts.q ? { fullName: { contains: opts.q, mode: 'insensitive' } } : {}),
      },
      select: { userId: true },
    });
    const ids = clients.map((c) => c.userId);
    if (ids.length) {
      await p.conversation.createMany({ data: ids.map((clientUserId) => ({ clientUserId })), skipDuplicates: true });
      convs = await p.conversation.findMany({ where: { clientUserId: { in: ids } }, select: { id: true, clientUserId: true } });
    }
  } else if (actor.role === 'Manager') {
    const open = await p.escalation.findMany({ where: { managerUserId: actor.userId, status: 'Open' }, select: { conversationId: true } });
    const found = open.length
      ? await p.conversation.findMany({ where: { id: { in: open.map((e) => e.conversationId) } }, select: { id: true, clientUserId: true } })
      : [];
    // The access module still decides: the client's agent must be in this manager's team.
    for (const c of found) if (await mayRead(actor, c.id)) convs.push(c);
  }

  let rows = await Promise.all(convs.map((c) => summary(c, actor.userId)));
  if (opts.unreadOnly) rows = rows.filter((r) => r.unreadCount > 0);
  rows.sort((a, b) => b.lastActivity - a.lastActivity || a.client.fullName.localeCompare(b.client.fullName));

  const limit = Math.min(Math.max(opts.limit ?? 20, 1), 100);
  const start = opts.cursor && /^\d+$/.test(opts.cursor) ? Number(opts.cursor) : 0;
  const page = rows.slice(start, start + limit).map(({ lastActivity: _drop, ...dto }) => dto);
  const next = start + limit < rows.length ? String(start + limit) : null;
  return { items: page, nextCursor: next };
}
