import type { Policy, PremiumScheduleItem, PrismaClient, RewardStatus } from '@prisma/client';
import type { Actor } from '../../access/can.js';
import { AppError } from '../../errors.js';
import { prisma } from '../estimates/service.js';
import { toPolicyStaffDto } from '../estimate-review/service.js';

// Policies and schedules (T038, stories C5, G5; spec 03 sections 8 and 9.3).
// effectiveDueDate = dueDate + extension days of the client's status on that due date. Nothing is
// stored; it is computed when read. Overdue = Upcoming and the effective date has passed (Manila).
// Only client responses carry reward fields; the agent view uses original dates.

export const REASON = 'Based on your Rewards activity';
const DAY = 86_400_000;
const MANILA_OFFSET_MS = 8 * 3600_000;

interface Tier {
  status: RewardStatus;
  extensionDays: number;
}
interface Rules {
  tiers: Tier[];
  applyEffects: boolean;
}
const DEFAULT_RULES: Rules = {
  tiers: [
    { status: 'Bronze', extensionDays: 0 },
    { status: 'Silver', extensionDays: 7 },
    { status: 'Gold', extensionDays: 14 },
    { status: 'Platinum', extensionDays: 21 },
  ],
  applyEffects: true,
};

export async function rewardRules(p: PrismaClient): Promise<Rules> {
  const row = await p.setting.findUnique({ where: { key: 'reward.rules' } });
  const v = row?.value as Partial<Rules> | undefined;
  if (!v || !Array.isArray(v.tiers)) return DEFAULT_RULES;
  return { tiers: v.tiers.map((t) => ({ status: t.status, extensionDays: Number(t.extensionDays) || 0 })), applyEffects: v.applyEffects !== false };
}

/** Today's business date in Asia/Manila, as a UTC midnight date. */
export function manilaToday(now: Date = new Date()): Date {
  const m = new Date(now.getTime() + MANILA_OFFSET_MS);
  return new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth(), m.getUTCDate()));
}

const dateOnly = (d: Date) => d.toISOString().slice(0, 10);

/** The client's status history, oldest first, for "status on date D" lookups. */
export async function historyOf(p: PrismaClient, clientUserId: string) {
  return p.rewardStatusHistory.findMany({ where: { clientUserId }, orderBy: { effectiveFrom: 'asc' }, select: { id: true, rewardStatus: true, effectiveFrom: true } });
}

/** The history row that applies on business date D: the latest saved on or before D (Manila), else none. */
export function rowOn<T extends { rewardStatus: RewardStatus; effectiveFrom: Date }>(history: T[], d: Date): T | null {
  const endOfDay = d.getTime() + DAY - MANILA_OFFSET_MS;
  let row: T | null = null;
  for (const h of history) {
    if (h.effectiveFrom.getTime() < endOfDay) row = h;
    else break;
  }
  return row;
}

/** Status on business date D: the latest row saved on or before D (Manila), else Bronze. */
export function statusOn(history: { rewardStatus: RewardStatus; effectiveFrom: Date }[], d: Date): RewardStatus {
  return rowOn(history, d)?.rewardStatus ?? 'Bronze';
}

export interface Effects {
  history: { rewardStatus: RewardStatus; effectiveFrom: Date }[];
  rules: Rules;
  today: Date;
}

export async function effectsFor(p: PrismaClient, clientUserId: string, now: Date = new Date()): Promise<Effects> {
  const [history, rules] = await Promise.all([historyOf(p, clientUserId), rewardRules(p)]);
  return { history, rules, today: manilaToday(now) };
}

function extensionDays(fx: Effects, due: Date): number {
  if (!fx.rules.applyEffects) return 0;
  const s = statusOn(fx.history, due);
  return fx.rules.tiers.find((t) => t.status === s)?.extensionDays ?? 0;
}

/** Contract ScheduleItemClient. */
export function toScheduleItemClient(item: PremiumScheduleItem, fx: Effects) {
  const days = extensionDays(fx, item.dueDate);
  const effective = new Date(item.dueDate.getTime() + days * DAY);
  const displayStatus = item.status === 'Paid' ? 'Paid' : effective < fx.today ? 'Overdue' : 'Upcoming';
  return {
    id: item.id,
    sequence: item.sequence,
    dueDate: dateOnly(item.dueDate),
    effectiveDueDate: dateOnly(effective),
    amount: item.amount.toFixed(2),
    displayStatus,
    paidAt: item.paidAt ? item.paidAt.toISOString() : null,
    reasonLabel: days > 0 ? REASON : null,
  };
}

/** Contract PolicyClient, with the next unpaid premium and the reward note for it. */
export async function toPolicyClient(p: PrismaClient, pol: Policy, fx: Effects) {
  const [agent, next] = await Promise.all([
    p.directoryUser.findUnique({ where: { userId: pol.agentUserId }, select: { userId: true, fullName: true } }),
    p.premiumScheduleItem.findFirst({ where: { policyId: pol.id, status: 'Upcoming' }, orderBy: { sequence: 'asc' } }),
  ]);
  const nextPayment = next ? toScheduleItemClient(next, fx) : null;
  const days = next ? extensionDays(fx, next.dueDate) : 0;
  return {
    id: pol.id,
    policyNumber: pol.policyNumber,
    productName: pol.productName,
    coverageAmount: pol.coverageAmount.toFixed(2),
    termYears: pol.termYears,
    monthlyPremium: pol.monthlyPremium.toFixed(2),
    startDate: dateOnly(pol.startDate),
    status: pol.status,
    agent: agent ? { id: agent.userId, fullName: agent.fullName } : null,
    beneficiaries: Array.isArray(pol.beneficiaries) ? pol.beneficiaries : [],
    nextPayment,
    rewardStatus: statusOn(fx.history, fx.today),
    rewardNote: days > 0 ? `Due date extended by ${days} days. ${REASON}.` : null,
  };
}

/** All of a client's policies in client shape (also used by the dashboard). */
export async function clientPolicies(clientUserId: string, now: Date = new Date()) {
  const p = await prisma();
  const fx = await effectsFor(p, clientUserId, now);
  const rows = await p.policy.findMany({ where: { clientUserId }, orderBy: { createdAt: 'asc' } });
  return Promise.all(rows.map((r) => toPolicyClient(p, r, fx)));
}

async function ownPolicy(actor: Actor, id: string) {
  const p = await prisma();
  const pol = await p.policy.findUnique({ where: { id } });
  if (!pol || pol.clientUserId !== actor.userId) throw new AppError('NOT_FOUND', 'Policy not found');
  return pol;
}

export async function getPolicy(actor: Actor, id: string) {
  const p = await prisma();
  return toPolicyClient(p, await ownPolicy(actor, id), await effectsFor(p, actor.userId));
}

export async function schedule(actor: Actor, id: string, opts: { from?: string; limit?: number }) {
  const pol = await ownPolicy(actor, id);
  const p = await prisma();
  const fx = await effectsFor(p, actor.userId);
  const rows = await p.premiumScheduleItem.findMany({
    where: { policyId: pol.id, ...(opts.from ? { dueDate: { gte: new Date(`${opts.from}T00:00:00Z`) } } : {}) },
    orderBy: { sequence: 'asc' },
    take: opts.limit ?? 12,
  });
  return { items: rows.map((r) => toScheduleItemClient(r, fx)), total: pol.termYears * 12 };
}

/** Demo action (X7): marks one premium as paid. Simulated; no money moves. */
export async function pay(actor: Actor, id: string, itemId: string) {
  const pol = await ownPolicy(actor, id);
  const p = await prisma();
  const item = await p.premiumScheduleItem.findUnique({ where: { id: itemId } });
  if (!item || item.policyId !== pol.id) throw new AppError('NOT_FOUND', 'Payment not found');
  const moved = await p.premiumScheduleItem.updateMany({ where: { id: itemId, status: 'Upcoming' }, data: { status: 'Paid', paidAt: new Date() } });
  if (moved.count === 0) throw new AppError('INVALID_STATE', 'This premium is already paid');
  return toScheduleItemClient(await p.premiumScheduleItem.findUniqueOrThrow({ where: { id: itemId } }), await effectsFor(p, actor.userId));
}

/** Agent view of one of my clients' policies: PolicyStaff, original dates, no reward fields. */
export async function agentClientPolicies(actor: Actor, clientUserId: string) {
  const p = await prisma();
  const client = await p.directoryUser.findUnique({ where: { userId: clientUserId }, select: { fullName: true, reportsTo: true, role: true } });
  if (!client || client.role !== 'Client' || client.reportsTo !== actor.userId) throw new AppError('NOT_FOUND', 'Client not found');
  const rows = await p.policy.findMany({ where: { clientUserId }, orderBy: { createdAt: 'asc' } });
  return { items: await Promise.all(rows.map((r) => toPolicyStaffDto(p, r, { id: clientUserId, fullName: client.fullName }))) };
}
