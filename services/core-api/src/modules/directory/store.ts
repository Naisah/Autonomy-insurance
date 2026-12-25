import type { Prisma, PrismaClient } from '@prisma/client';
import { db } from '../../db.js';
import { uuidv7 } from '../chat/uuid.js';

// Directory projection (T031, spec 03 section 3.1, spec 04 directory_users, decision A2).
// auth is the single writer of identity, role, reports_to, availability and limits; core-api
// keeps this read copy and changes it only from auth's directory events.

export interface DirectoryEventIn {
  type: 'user.created' | 'user.updated' | 'user.deactivated' | 'user.reassigned' | 'agent.availability' | 'client.waiting';
  userId: string;
  version: number;
  occurredAt: string;
  user?: {
    fullName?: string;
    role?: 'Admin' | 'Manager' | 'Agent' | 'Client';
    reportsTo?: string | null;
    status?: 'Active' | 'Deactivated';
    availability?: 'Available' | 'Away' | null;
    maxClients?: number | null;
  };
}

export type ApplyResult = 'applied' | 'ignored';

export interface DirectoryStore {
  // Applies events in the given order. An event whose version is not above the stored one for
  // that user is ignored (duplicate or out of order).
  apply(events: DirectoryEventIn[], now: Date): Promise<ApplyResult[]>;
}

let override: DirectoryStore | undefined;
export function setDirectoryStore(s: DirectoryStore | undefined): void {
  override = s;
}

type Tx = Prisma.TransactionClient;

const WAITING_BODY = 'A new client is waiting for an agent. No agent is available or has room.';

/**
 * Writes "<agent> is now your agent." in the client's chat when they get a new agent, so the chat
 * no longer reads as if the old agent still had them. Only when a chat exists. Returns the line.
 */
export async function noteNewAgent(tx: Tx, clientId: string, agentId: string) {
  const [conv, agent] = await Promise.all([
    tx.conversation.findUnique({ where: { clientUserId: clientId }, select: { id: true } }),
    tx.directoryUser.findUnique({ where: { userId: agentId }, select: { fullName: true } }),
  ]);
  if (!conv || !agent) return null;
  return tx.message.create({
    data: { id: uuidv7(), conversationId: conv.id, senderUserId: null, kind: 'System', body: `${agent.fullName} is now your agent.` },
    include: { attachment: true },
  });
}

export async function rehomeOpenEscalations(tx: Tx, clientId: string): Promise<void> {
  const client = await tx.directoryUser.findUnique({ where: { userId: clientId }, select: { reportsTo: true } });
  if (!client?.reportsTo) return; // a waiting client keeps the manager it had
  const agent = await tx.directoryUser.findUnique({ where: { userId: client.reportsTo }, select: { reportsTo: true } });
  if (!agent?.reportsTo) return;
  await tx.escalation.updateMany({
    where: { status: 'Open', conversation: { clientUserId: clientId }, managerUserId: { not: agent.reportsTo } },
    data: { managerUserId: agent.reportsTo },
  });
}

type NewAgentLine = NonNullable<Awaited<ReturnType<typeof noteNewAgent>>>;

async function applyOne(tx: Tx, e: DirectoryEventIn, now: Date, lines: NewAgentLine[] = []): Promise<ApplyResult> {
  // Row lock (or, for a new user, a per-user advisory lock) so two deliveries of the same
  // user's events cannot both pass the version check.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${e.userId}, 31))`;
  const cur = await tx.directoryUser.findUnique({ where: { userId: e.userId }, select: { version: true, reportsTo: true, role: true } });
  if (cur && cur.version >= e.version) return 'ignored';

  const u = e.user ?? {};
  const fields = {
    ...(u.fullName !== undefined ? { fullName: u.fullName } : {}),
    ...(u.role !== undefined ? { role: u.role } : {}),
    ...(u.reportsTo !== undefined ? { reportsTo: u.reportsTo } : {}),
    ...(u.status !== undefined ? { status: u.status } : {}),
    ...(u.availability !== undefined ? { availability: u.availability } : {}),
    ...(u.maxClients !== undefined ? { maxClients: u.maxClients } : {}),
  };
  if (e.type === 'user.deactivated') Object.assign(fields, { status: 'Deactivated' as const });

  if (cur) {
    await tx.directoryUser.update({ where: { userId: e.userId }, data: { ...fields, version: e.version, syncedAt: now } });
  } else {
    // A first sight needs the full snapshot; without a name and role there is nothing to store.
    if (u.fullName === undefined || u.role === undefined) return 'ignored';
    await tx.directoryUser.create({
      data: {
        userId: e.userId,
        fullName: u.fullName,
        role: u.role,
        reportsTo: u.reportsTo ?? null,
        status: fields.status ?? 'Active',
        availability: u.availability ?? null,
        maxClients: u.maxClients ?? null,
        version: e.version,
        syncedAt: now,
      },
    });
  }

  // An open escalation belongs to the manager of the client's current agent (spec 02: a manager
  // handles their own team's escalated chats). It was fixed to the manager at the time, so after
  // an agent moved team, or a client moved to an agent in another team, the old manager kept it
  // and could not reassign within it, and the new manager never saw it.
  if (fields.reportsTo !== undefined) {
    const role = u.role ?? (await tx.directoryUser.findUnique({ where: { userId: e.userId }, select: { role: true } }))?.role;
    const clients =
      role === 'Client'
        ? [e.userId]
        : role === 'Agent'
          ? (await tx.directoryUser.findMany({ where: { role: 'Client', reportsTo: e.userId }, select: { userId: true } })).map((c) => c.userId)
          : [];
    for (const clientId of clients) await rehomeOpenEscalations(tx, clientId);
    // A client given a different agent (from the queue or moved): say so in their chat. A move
    // through POST /clients/:id/reassign already changed the copy and wrote the line, so the
    // event that follows finds no change here.
    if (role === 'Client' && fields.reportsTo && fields.reportsTo !== cur?.reportsTo) {
      const line = await noteNewAgent(tx, e.userId, fields.reportsTo);
      if (line) lines.push(line);
    }
  }

  // Spec 03 section 5.1: a waiting client notifies the Admin and every Manager (in-app only).
  if (e.type === 'client.waiting') {
    const recipients = await tx.directoryUser.findMany({
      where: { role: { in: ['Admin', 'Manager'] }, status: 'Active' },
      select: { userId: true },
    });
    if (recipients.length > 0) {
      await tx.notification.createMany({
        data: recipients.map((r) => ({
          recipientUserId: r.userId,
          type: 'NoAgentAvailable' as const,
          body: WAITING_BODY,
          relatedUserId: e.userId,
        })),
      });
    }
  }
  return 'applied';
}

function prismaStore(p: PrismaClient): DirectoryStore {
  return {
    async apply(events, now) {
      const out: ApplyResult[] = [];
      const lines: NewAgentLine[] = [];
      for (const e of events) out.push(await p.$transaction((tx) => applyOne(tx, e, now, lines)));
      // Saved: show each new-agent line in chats that are open now. Auth usually delivers its
      // event before POST /clients/:id/reassign updates its copy, so this is the line's usual path.
      if (lines.length > 0) {
        const [{ chatEvents }, { messageDtos }] = await Promise.all([import('../chat/events.js'), import('../chat/service.js')]);
        const dtos = await messageDtos(lines);
        lines.forEach((l, i) => chatEvents.emit('message', { conversationId: l.conversationId, message: dtos[i]!, senderUserId: null }));
      }
      return out;
    },
  };
}

export async function getDirectoryStore(): Promise<DirectoryStore> {
  if (override) return override;
  return prismaStore((await db()) as unknown as PrismaClient);
}
