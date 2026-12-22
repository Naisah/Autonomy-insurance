import { Prisma, type PrismaClient, type Policy } from '@prisma/client';
import type { Actor } from '../../access/can.js';
import { AppError } from '../../errors.js';
import { chatEvents } from '../chat/events.js';
import { ensureConversation, messageDtos } from '../chat/service.js';
import { uuidv7 } from '../chat/uuid.js';
import { currentRate, priced, prisma, toEstimateStaffDto } from '../estimates/service.js';

// Agent estimate review (T037, story C4). Approve is one transaction: the estimate becomes
// Approved, one Active policy and its full schedule are created. The unique estimate_id on
// policies plus the status guard make a second (or racing) approval return the same policy.

const FIRST_POLICY_NUMBER = 4829;
const MANILA_OFFSET_MS = 8 * 3600_000;

/** First day of next month in Asia/Manila, as a UTC midnight date (a business date). */
export function nextMonthStart(now: Date = new Date()): Date {
  const m = new Date(now.getTime() + MANILA_OFFSET_MS);
  return new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 1));
}

const dateOnly = (d: Date) => d.toISOString().slice(0, 10);

/** Contract PolicyStaff: original due dates only, no reward fields. */
export async function toPolicyStaffDto(p: PrismaClient, pol: Policy, client: { id: string; fullName: string }) {
  const [paidCount, next] = await Promise.all([
    p.premiumScheduleItem.count({ where: { policyId: pol.id, status: 'Paid' } }),
    p.premiumScheduleItem.findFirst({ where: { policyId: pol.id, status: 'Upcoming' }, orderBy: { sequence: 'asc' }, select: { dueDate: true } }),
  ]);
  return {
    id: pol.id,
    policyNumber: pol.policyNumber,
    client,
    productName: pol.productName,
    coverageAmount: pol.coverageAmount.toFixed(2),
    termYears: pol.termYears,
    monthlyPremium: pol.monthlyPremium.toFixed(2),
    startDate: dateOnly(pol.startDate),
    status: pol.status,
    paidCount,
    nextDueDate: next ? dateOnly(next.dueDate) : null,
  };
}

/** An estimate of one of my clients, else 404 (A5: do not reveal others). */
async function myClientsEstimate(actor: Actor, id: string) {
  const p = await prisma();
  const e = await p.estimate.findUnique({ where: { id }, include: { policy: true } });
  if (!e) throw new AppError('NOT_FOUND', 'Estimate not found');
  const client = await p.directoryUser.findUnique({ where: { userId: e.clientUserId }, select: { reportsTo: true, fullName: true } });
  if (!client || client.reportsTo !== actor.userId) throw new AppError('NOT_FOUND', 'Estimate not found');
  // A Draft is the client's private work until they send it.
  if (e.status === 'Draft') throw new AppError('NOT_FOUND', 'Estimate not found');
  return { e, client: { id: e.clientUserId, fullName: client.fullName } };
}

export async function listForAgent(actor: Actor, opts: { status?: 'Draft' | 'Sent' | 'ChangesRequested' | 'Approved'; limit?: number; cursor?: string }) {
  const p = await prisma();
  const clients = await p.directoryUser.findMany({ where: { role: 'Client', reportsTo: actor.userId }, select: { userId: true, fullName: true } });
  const names = new Map(clients.map((c) => [c.userId, c.fullName]));
  const limit = opts.limit ?? 20;
  const skip = opts.cursor ? Number(opts.cursor) || 0 : 0;
  // Drafts are the client's private work; an agent sees what was sent to them and its outcome.
  const status = opts.status ?? 'Sent';
  if (status === 'Draft') return { items: [], nextCursor: null };
  const rows = await p.estimate.findMany({
    where: { clientUserId: { in: [...names.keys()] }, status },
    orderBy: [{ sentAt: 'asc' }, { id: 'asc' }],
    skip,
    take: limit + 1,
  });
  return {
    items: rows.slice(0, limit).map((e) => toEstimateStaffDto(e, { id: e.clientUserId, fullName: names.get(e.clientUserId) ?? 'Former user' })),
    nextCursor: rows.length > limit ? String(skip + limit) : null,
  };
}

export async function getForAgent(actor: Actor, id: string) {
  const { e, client } = await myClientsEstimate(actor, id);
  return toEstimateStaffDto(e, client);
}

async function nextPolicyNumber(tx: Prisma.TransactionClient): Promise<string> {
  const rows = await tx.$queryRaw<{ n: number | null }[]>`
    SELECT MAX(CAST(SUBSTRING(policy_number FROM 5) AS INTEGER)) AS n FROM policies WHERE policy_number ~ '^INS-[0-9]+$'`;
  const max = rows[0]?.n;
  return `INS-${max == null ? FIRST_POLICY_NUMBER : Number(max) + 1}`;
}

const isUnique = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

/** Posts a System message to the client's chat and pushes it live. Never logs the text. */
async function tellClient(clientUserId: string, body: string) {
  const p = await prisma();
  const conv = await ensureConversation(clientUserId);
  const row = await p.message.create({ data: { id: uuidv7(), conversationId: conv.id, senderUserId: null, kind: 'System', body }, include: { attachment: true } });
  chatEvents.emit('message', { conversationId: conv.id, message: (await messageDtos([row]))[0]!, senderUserId: null });
}

export async function approve(actor: Actor, id: string) {
  const { e, client } = await myClientsEstimate(actor, id);
  const p = await prisma();
  if (e.status === 'Approved' && e.policy) {
    return { estimate: toEstimateStaffDto(e, client), policy: await toPolicyStaffDto(p, e.policy, client) };
  }
  if (e.status !== 'Sent') throw new AppError('INVALID_STATE', 'Only a sent estimate can be approved');

  const input = { age: e.age, coverageAmount: e.coverageAmount.toNumber(), termYears: e.termYears };
  const rate = await currentRate();
  let created: Policy | null = null;
  for (let attempt = 0; attempt < 5 && !created; attempt++) {
    try {
      created = await p.$transaction(async (tx) => {
        // Row lock: a racing approval waits here, then sees Approved and creates nothing.
        const moved = await tx.estimate.updateMany({
          where: { id, status: 'Sent' },
          data: { ...priced(input, rate), status: 'Approved', reviewerUserId: actor.userId, reviewedAt: new Date(), reviewNote: null },
        });
        if (moved.count === 0) return null;
        const fresh = await tx.estimate.findUniqueOrThrow({ where: { id } });
        const start = nextMonthStart();
        const pol = await tx.policy.create({
          data: {
            policyNumber: await nextPolicyNumber(tx),
            estimateId: id,
            clientUserId: e.clientUserId,
            agentUserId: actor.userId,
            productName: `${fresh.termYears}-Year Term Life`,
            coverageAmount: fresh.coverageAmount,
            termYears: fresh.termYears,
            monthlyPremium: fresh.monthlyPremium,
            startDate: start,
            beneficiaries: [],
          },
        });
        await tx.premiumScheduleItem.createMany({
          data: Array.from({ length: fresh.termYears * 12 }, (_, i) => ({
            policyId: pol.id,
            sequence: i + 1,
            dueDate: new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1)),
            amount: fresh.monthlyPremium,
          })),
        });
        return pol;
      });
      if (!created) break;
    } catch (err) {
      // Two different estimates took the same next number: try again with a fresh one.
      if (!isUnique(err)) throw err;
    }
  }

  const after = await p.estimate.findUniqueOrThrow({ where: { id }, include: { policy: true } });
  if (after.status !== 'Approved' || !after.policy) throw new AppError('INVALID_STATE', 'Only a sent estimate can be approved');
  if (created) await tellClient(e.clientUserId, `Your estimate was approved. Your policy number is ${after.policy.policyNumber}.`);
  return { estimate: toEstimateStaffDto(after, client), policy: await toPolicyStaffDto(p, after.policy, client) };
}

export async function requestChanges(actor: Actor, id: string, note: string) {
  const { e, client } = await myClientsEstimate(actor, id);
  if (e.status !== 'Sent') throw new AppError('INVALID_STATE', 'Only a sent estimate can be sent back');
  const p = await prisma();
  const moved = await p.estimate.updateMany({
    where: { id, status: 'Sent' },
    data: { status: 'ChangesRequested', reviewNote: note, reviewerUserId: actor.userId, reviewedAt: new Date() },
  });
  if (moved.count === 0) throw new AppError('INVALID_STATE', 'Only a sent estimate can be sent back');
  await tellClient(e.clientUserId, 'Your agent asked for changes to your estimate. Open it to see the note.');
  return toEstimateStaffDto(await p.estimate.findUniqueOrThrow({ where: { id } }), client);
}

