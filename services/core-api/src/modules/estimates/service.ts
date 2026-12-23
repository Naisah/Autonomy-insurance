import { Prisma, type PrismaClient, type Estimate as EstimateRow } from '@prisma/client';
import type { Actor } from '../../access/can.js';
import { db } from '../../db.js';
import { AppError } from '../../errors.js';
import { DEFAULT_RATE, breakdown, premiumCentavos, money, type PremiumInput, type Rate } from './premium.js';

// Estimates (T036, stories C1 to C4). The server recomputes the premium on save, edit and send and
// stores it with the formula version, so a later rate change never alters a saved estimate (C3).

export const EDITABLE = ['Draft', 'ChangesRequested'] as const;

export async function prisma(): Promise<PrismaClient> {
  return (await db()) as unknown as PrismaClient;
}

/** The Admin's current rate (settings key estimate.rate), or formula v1 when none is saved. */
export async function currentRate(): Promise<Rate> {
  const p = await prisma();
  const row = await p.setting.findUnique({ where: { key: 'estimate.rate' } });
  const v = row?.value as Partial<Rate> | null | undefined;
  if (!v || typeof v.baseRate !== 'number' || typeof v.ageFactorPerYear !== 'number' || typeof v.ageFreeUntil !== 'number' || typeof v.termFactorPerYear !== 'number') {
    return DEFAULT_RATE;
  }
  return {
    baseRate: v.baseRate,
    ageFactorPerYear: v.ageFactorPerYear,
    ageFreeUntil: v.ageFreeUntil,
    termFactorPerYear: v.termFactorPerYear,
    formulaVersion: typeof v.formulaVersion === 'string' ? v.formulaVersion : DEFAULT_RATE.formulaVersion,
  };
}

/** What to store for these inputs at this rate. */
export function priced(i: PremiumInput, rate: Rate = DEFAULT_RATE) {
  return {
    age: i.age,
    coverageAmount: new Prisma.Decimal(i.coverageAmount),
    termYears: i.termYears,
    monthlyPremium: new Prisma.Decimal(money(premiumCentavos(i, rate))),
    breakdown: breakdown(i, rate) as unknown as Prisma.InputJsonValue,
    formulaVersion: rate.formulaVersion,
  };
}

const iso = (d: Date | null) => (d ? d.toISOString() : null);

/** The stored breakdown in contract shape (older rows stored {base, adjustments, total}). */
function breakdownOf(e: EstimateRow) {
  const b = e.breakdown as Record<string, unknown> | null;
  if (b && typeof b.ageAdjustment === 'string') return b;
  return breakdown({ age: e.age, coverageAmount: e.coverageAmount.toNumber(), termYears: e.termYears });
}

function common(e: EstimateRow) {
  return {
    id: e.id,
    age: e.age,
    coverageAmount: e.coverageAmount.toNumber(),
    termYears: e.termYears,
    monthlyPremium: e.monthlyPremium.toFixed(2),
    breakdown: breakdownOf(e),
    formulaVersion: e.formulaVersion,
    status: e.status,
    reviewNote: e.reviewNote,
    sentAt: iso(e.sentAt),
  };
}

/** Contract Estimate (client view). */
export function toEstimateDto(e: EstimateRow & { policy?: { id: string } | null }) {
  return { ...common(e), policyId: e.policy?.id ?? null, reviewedAt: iso(e.reviewedAt), createdAt: e.createdAt.toISOString(), updatedAt: e.updatedAt.toISOString() };
}

/** Contract EstimateStaff (agent view): no reward field exists on estimates. */
export function toEstimateStaffDto(e: EstimateRow, client: { id: string; fullName: string }) {
  return { ...common(e), client, createdAt: e.createdAt.toISOString() };
}

export async function ownEstimate(actor: Actor, id: string) {
  const p = await prisma();
  const e = await p.estimate.findUnique({ where: { id }, include: { policy: { select: { id: true } } } });
  if (!e || e.clientUserId !== actor.userId) throw new AppError('NOT_FOUND', 'Estimate not found');
  return e;
}

export async function create(actor: Actor, i: PremiumInput) {
  const p = await prisma();
  const e = await p.estimate.create({ data: { clientUserId: actor.userId, status: 'Draft', ...priced(i, await currentRate()) }, include: { policy: { select: { id: true } } } });
  return toEstimateDto(e);
}

export async function list(actor: Actor, opts: { status?: EstimateRow['status']; limit?: number; cursor?: string }) {
  const p = await prisma();
  const limit = opts.limit ?? 20;
  const skip = opts.cursor ? Number(opts.cursor) || 0 : 0;
  const rows = await p.estimate.findMany({
    where: { clientUserId: actor.userId, ...(opts.status ? { status: opts.status } : {}) },
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    skip,
    take: limit + 1,
    include: { policy: { select: { id: true } } },
  });
  return { items: rows.slice(0, limit).map(toEstimateDto), nextCursor: rows.length > limit ? String(skip + limit) : null };
}

export async function update(actor: Actor, id: string, i: PremiumInput) {
  const e = await ownEstimate(actor, id);
  if (!(EDITABLE as readonly string[]).includes(e.status)) throw new AppError('INVALID_STATE', 'Only a draft or an estimate with changes requested can be edited');
  const p = await prisma();
  // Guarded by status so a concurrent send or approval wins cleanly.
  const res = await p.estimate.updateMany({ where: { id, status: { in: [...EDITABLE] } }, data: { ...priced(i, await currentRate()), status: 'Draft' } });
  if (res.count === 0) throw new AppError('INVALID_STATE', 'Only a draft or an estimate with changes requested can be edited');
  return toEstimateDto(await ownEstimate(actor, id));
}

export async function duplicate(actor: Actor, id: string) {
  const e = await ownEstimate(actor, id);
  return create(actor, { age: e.age, coverageAmount: e.coverageAmount.toNumber(), termYears: e.termYears });
}

export async function send(actor: Actor, id: string) {
  const e = await ownEstimate(actor, id);
  if (!actor.reportsTo) throw new AppError('NO_AGENT_ASSIGNED', "You're waiting for an agent. You can still save your estimate.");
  if (!(EDITABLE as readonly string[]).includes(e.status)) throw new AppError('INVALID_STATE', 'This estimate was already sent');
  const p = await prisma();
  const input = { age: e.age, coverageAmount: e.coverageAmount.toNumber(), termYears: e.termYears };
  const res = await p.estimate.updateMany({ where: { id, status: { in: [...EDITABLE] } }, data: { ...priced(input, await currentRate()), status: 'Sent', sentAt: new Date() } });
  if (res.count === 0) throw new AppError('INVALID_STATE', 'This estimate was already sent');
  return toEstimateDto(await ownEstimate(actor, id));
}
