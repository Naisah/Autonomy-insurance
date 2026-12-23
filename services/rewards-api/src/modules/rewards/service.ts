import type { PrismaClient, StepSource } from '@prisma/client';
import { db } from '../../db.js';
import { AppError } from '../../errors.js';
import { deliverPendingOutbox, fetchServiceToken, syncStatusOf, type OutboxDeps } from './outbox.js';
import { levelForPoints, manilaTodayInfo, nextLevelInfo, parseDayDate, pointsForSteps, type RewardStatus } from './rules.js';

async function prisma(): Promise<PrismaClient> {
  return (await db()) as unknown as PrismaClient;
}

async function ensureUser(p: PrismaClient, userId: string) {
  await p.rewardsUser.upsert({
    where: { userId },
    update: {},
    create: { userId, displayName: 'Client' },
  });
}

export async function getToday(userId: string, now = new Date()) {
  const p = await prisma();
  const { dayStr, dateUtc } = manilaTodayInfo(now);
  const row = await p.dailyStep.findUnique({ where: { userId_day: { userId, day: dateUtc } } });
  return {
    day: dayStr,
    steps: row?.steps ?? 0,
    points: row?.points ?? 0,
    source: row?.source ?? 'Sensor',
    locked: row?.locked ?? false,
  };
}

export async function recordSteps(userId: string, dayStr: string | null, steps: number, source: StepSource, now = new Date()) {
  const p = await prisma();
  await ensureUser(p, userId);
  const today = manilaTodayInfo(now);
  const targetDay = dayStr ?? today.dayStr;
  if (targetDay > today.dayStr) throw new AppError('VALIDATION', 'Cannot record steps for a future date');
  if (targetDay < today.dayStr) throw new AppError('INVALID_STATE', 'Past days are locked after midnight');

  const dateUtc = parseDayDate(targetDay);
  const existing = await p.dailyStep.findUnique({ where: { userId_day: { userId, day: dateUtc } } });
  if (existing?.locked) throw new AppError('INVALID_STATE', 'Day is locked');

  const points = pointsForSteps(steps);
  const saved = await p.dailyStep.upsert({
    where: { userId_day: { userId, day: dateUtc } },
    update: { steps, points, source },
    create: { userId, day: dateUtc, steps, points, source },
  });

  await recomputePeriod(p, userId, targetDay.slice(0, 7));

  return {
    day: targetDay,
    steps: saved.steps,
    points: saved.points,
    source: saved.source,
    locked: saved.locked,
  };
}

export async function recomputePeriod(p: PrismaClient, userId: string, period: string) {
  const [y, m] = period.split('-').map(Number) as [number, number];
  const start = new Date(Date.UTC(y, m - 1, 1));
  const end = new Date(Date.UTC(y, m, 1));
  const rows = await p.dailyStep.findMany({
    where: { userId, day: { gte: start, lt: end } },
    select: { points: true },
  });
  const totalPoints = rows.reduce((sum, r) => sum + r.points, 0);
  const rewardStatus = levelForPoints(totalPoints);
  return p.periodSummary.upsert({
    where: { userId_period: { userId, period } },
    update: { totalPoints, rewardStatus, computedAt: new Date() },
    create: { userId, period, totalPoints, rewardStatus },
  });
}

export async function getSummary(userId: string, now = new Date()) {
  const p = await prisma();
  const { period, dateUtc } = manilaTodayInfo(now);
  const [summary, todayRow] = await Promise.all([
    p.periodSummary.findUnique({ where: { userId_period: { userId, period } }, include: { outbox: true } }),
    p.dailyStep.findUnique({ where: { userId_day: { userId, day: dateUtc } } }),
  ]);

  const points = summary?.totalPoints ?? 0;
  const status = (summary?.rewardStatus ?? 'Bronze') as RewardStatus;
  const { nextLevel, pointsToNextLevel } = nextLevelInfo(points);
  const syncStatus = syncStatusOf(summary?.outbox);

  return {
    period,
    points,
    status,
    nextLevel,
    pointsToNextLevel,
    todayPoints: todayRow?.points ?? 0,
    syncStatus,
    lastSyncedAt: summary?.outbox?.deliveredAt?.toISOString() ?? null,
  };
}

export async function generateSampleSteps(userId: string, targetLevel: RewardStatus = 'Gold', now = new Date()) {
  const p = await prisma();
  await ensureUser(p, userId);
  const { period, dayStr, dateUtc } = manilaTodayInfo(now);
  const targetPoints = targetLevel === 'Platinum' ? 600 : targetLevel === 'Gold' ? 400 : targetLevel === 'Silver' ? 200 : 30;
  const daysNeeded = Math.ceil(targetPoints / 30);
  const [y, m] = period.split('-').map(Number) as [number, number];

  for (let i = 1; i <= daysNeeded && i <= 28; i++) {
    const dayDate = new Date(Date.UTC(y, m - 1, i));
    const isPast = dayDate < dateUtc;
    await p.dailyStep.upsert({
      where: { userId_day: { userId, day: dayDate } },
      update: { steps: 12500, points: 30, source: 'Sample', locked: isPast },
      create: { userId, day: dayDate, steps: 12500, points: 30, source: 'Sample', locked: isPast },
    });
  }
  // Ensure today's date is updated if daysNeeded was 1
  if (daysNeeded === 1) {
    await p.dailyStep.upsert({
      where: { userId_day: { userId, day: dateUtc } },
      update: { steps: 12500, points: 30, source: 'Sample' },
      create: { userId, day: dateUtc, steps: 12500, points: 30, source: 'Sample' },
    });
  }
  void dayStr;
  await recomputePeriod(p, userId, period);
  return getSummary(userId, now);
}

export async function closePeriodForUser(userId: string, outboxDeps: OutboxDeps = {}, now = new Date()) {
  const p = await prisma();
  await ensureUser(p, userId);
  const { period } = manilaTodayInfo(now);
  const summary = await recomputePeriod(p, userId, period);

  await p.periodSummary.update({ where: { id: summary.id }, data: { closed: true } });
  const payload = {
    client_id: userId,
    period,
    points: summary.totalPoints,
    status: summary.rewardStatus,
  };
  await p.outbox.upsert({
    where: { periodSummaryId: summary.id },
    update: { payload, attempts: 0, nextAttemptAt: now, deliveredAt: null, lastError: null },
    create: { periodSummaryId: summary.id, payload, nextAttemptAt: now },
  });

  await deliverPendingOutbox(p, outboxDeps, now).catch(() => 0);
  return getSummary(userId, now);
}

export async function closePeriodAll(outboxDeps: OutboxDeps = {}, now = new Date()) {
  const p = await prisma();
  const { period } = manilaTodayInfo(now);
  const users = await p.rewardsUser.findMany({ select: { userId: true } });
  for (const u of users) {
    const summary = await recomputePeriod(p, u.userId, period);
    await p.periodSummary.update({ where: { id: summary.id }, data: { closed: true } });
    const payload = {
      client_id: u.userId,
      period,
      points: summary.totalPoints,
      status: summary.rewardStatus,
    };
    await p.outbox.upsert({
      where: { periodSummaryId: summary.id },
      update: { payload, attempts: 0, nextAttemptAt: now, deliveredAt: null, lastError: null },
      create: { periodSummaryId: summary.id, payload, nextAttemptAt: now },
    });
  }
  const delivered = await deliverPendingOutbox(p, outboxDeps, now).catch(() => 0);
  return { period, queued: users.length, delivered };
}

export async function getEffectForClient(userId: string, doFetch: typeof fetch = fetch) {
  const coreUrl = process.env.CORE_API_URL ?? 'http://localhost:4002';
  try {
    const token = await fetchServiceToken(['reward:read-effects'], doFetch);
    const res = await doFetch(`${coreUrl}/internal/clients/${userId}/reward-effects`, {
      headers: { authorization: `Bearer ${token}` },
    });
    if (res.ok) return res.json();
  } catch {
    // Fallback when core-api is offline
  }
  return {
    rewardStatus: 'Bronze',
    period: null,
    rewardPoints: null,
    extensionDays: 0,
    payoutDelayDays: 0,
    applyEffects: true,
    rewardNote: 'Bronze level has no due-date extension or payout delay. Reach Silver (200 points) for 7 extra days.',
    simulated: true,
  };
}

// Contract listStepDays (story G2, weekly bars): one entry per day from `from` to `to`, oldest
// first. A day with no record reads 0 steps; a past day is locked, as it would be after midnight.
export const MAX_STEP_RANGE_DAYS = 93;

export function stepRange(from: string, to: string): string[] {
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  const a = parseDayDate(from);
  const b = parseDayDate(to);
  if (!iso.test(from) || !iso.test(to) || Number.isNaN(a.getTime()) || Number.isNaN(b.getTime()) || a.toISOString().slice(0, 10) !== from || b.toISOString().slice(0, 10) !== to) {
    throw new AppError('VALIDATION', 'from and to must be dates (YYYY-MM-DD)');
  }
  if (b < a) throw new AppError('VALIDATION', 'from must not be after to');
  const days: string[] = [];
  for (let d = a; d <= b; d = new Date(d.getTime() + 86_400_000)) days.push(d.toISOString().slice(0, 10));
  if (days.length > MAX_STEP_RANGE_DAYS) throw new AppError('VALIDATION', `Ask for at most ${MAX_STEP_RANGE_DAYS} days`);
  return days;
}

type StepRow = { day: Date; steps: number; points: number; source: StepSource; locked: boolean };

export function fillStepDays(days: string[], rows: StepRow[], todayStr: string) {
  const byDay = new Map(rows.map((r) => [r.day.toISOString().slice(0, 10), r]));
  return days.map((day) => {
    const r = byDay.get(day);
    return r
      ? { day, steps: r.steps, points: r.points, source: r.source, locked: r.locked || day < todayStr }
      : { day, steps: 0, points: 0, source: 'Sensor' as StepSource, locked: day < todayStr };
  });
}

export async function listStepDays(userId: string, from: string, to: string, now = new Date()) {
  const days = stepRange(from, to);
  const p = await prisma();
  const rows = await p.dailyStep.findMany({
    where: { userId, day: { gte: parseDayDate(from), lte: parseDayDate(to) } },
    select: { day: true, steps: true, points: true, source: true, locked: true },
  });
  return { items: fillStepDays(days, rows, manilaTodayInfo(now).dayStr) };
}