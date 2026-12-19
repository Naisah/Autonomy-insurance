// rewards-api demo data (T013, spec 04 section 6). Run through `npm run db:reset` (prisma
// migrate reset --force, which then runs this file). Steps are sample data, source "Sample".
// period_summary totals always equal the sum of their daily_steps points (T013 answer 3), so
// the 199 and 599 edge values live only in core-api; here the totals are 190, 200, 590 and 600.
import { PrismaClient } from '@prisma/client';

// Demo user ids. The same table is in services/auth, core-api and rewards-api prisma/seed.ts,
// so a user has one id in all three databases (T013 step 4). Change all three together.
const id = (n: number) => `00000000-0000-4000-a000-${String(n).padStart(12, '0')}`;
export const U = {
  elena: id(31),
  leo: id(32),
  nadia: id(33),
  carlo: id(34),
  bea: id(35),
  rico: id(36),
} as const;

const NAMES: Record<string, string> = {
  [U.elena]: 'Elena Rostova',
  [U.leo]: 'Leo Mendoza',
  [U.nadia]: 'Nadia Chen',
  [U.carlo]: 'Carlo Diaz',
  [U.bea]: 'Bea Lim',
  [U.rico]: 'Rico Tan',
};

// reward.rules daily bands (spec 04 settings): steps for a day worth 0, 10, 20 or 30 points.
const STEPS_FOR: Record<number, number> = { 0: 3200, 10: 6400, 20: 9100, 30: 13250 };
const levelFor = (points: number) => (points >= 600 ? 'Platinum' : points >= 400 ? 'Gold' : points >= 200 ? 'Silver' : 'Bronze');

// Points per day for the 30 days of November 2026 that add up to `total` (a multiple of 10).
function novemberPlan(total: number): number[] {
  const days = Array<number>(30).fill(0);
  let left = total;
  for (let i = 0; i < 30 && left > 0; i++) {
    const pts = Math.min(30, left);
    days[i] = pts === 30 || pts === 20 || pts === 10 ? pts : 0;
    left -= days[i]!;
  }
  if (left !== 0) throw new Error(`cannot spread ${total} points over 30 days`);
  return days;
}

export const NOVEMBER: Record<string, number> = { [U.elena]: 600, [U.leo]: 590, [U.nadia]: 200, [U.carlo]: 190 };

export async function seed(p: PrismaClient): Promise<void> {
  for (const [userId, displayName] of Object.entries(NAMES)) {
    await p.rewardsUser.create({ data: { userId, displayName, createdAt: new Date('2026-11-01T00:00:00Z') } });
  }

  // November: closed and locked, with a delivered result per client.
  for (const [userId, total] of Object.entries(NOVEMBER)) {
    const plan = novemberPlan(total);
    await p.dailyStep.createMany({
      data: plan.map((points, i) => ({ userId, day: new Date(Date.UTC(2026, 10, i + 1)), steps: STEPS_FOR[points]!, points, source: 'Sample' as const, locked: true })),
    });
    const summary = await p.periodSummary.create({
      data: { userId, period: '2026-11', totalPoints: total, rewardStatus: levelFor(total), closed: true, computedAt: new Date('2026-12-01T00:00:00Z') },
    });
    await p.outbox.create({
      data: {
        periodSummaryId: summary.id,
        payload: { clientUserId: userId, period: '2026-11', points: total, rewardStatus: levelFor(total) },
        attempts: 1,
        deliveredAt: new Date('2026-12-01T00:05:00Z'),
      },
    });
  }

  // December so far (1 to 16): open days for Elena and Nadia, summary not closed.
  for (const [userId, pattern] of [
    [U.elena, [30, 20, 30, 30, 10, 30, 20, 30, 30, 0, 30, 20, 30, 30, 20, 10]],
    [U.nadia, [10, 0, 20, 10, 10, 0, 20, 10, 0, 10, 20, 10, 0, 10, 20, 10]],
  ] as const) {
    await p.dailyStep.createMany({
      data: pattern.map((points, i) => ({ userId, day: new Date(Date.UTC(2026, 11, i + 1)), steps: STEPS_FOR[points]!, points, source: 'Sample' as const, locked: i < 15 })),
    });
    const total = pattern.reduce<number>((a, b) => a + b, 0);
    await p.periodSummary.create({ data: { userId, period: '2026-12', totalPoints: total, rewardStatus: levelFor(total), closed: false } });
  }
}

// Every listed state exists and summaries match their days (T013 Done when).
export async function verify(p: PrismaClient): Promise<void> {
  const wrong: string[] = [];
  if ((await p.rewardsUser.count()) !== 6) wrong.push('rewards users');
  for (const s of await p.periodSummary.findMany()) {
    const sum = await p.dailyStep.aggregate({ where: { userId: s.userId, day: { gte: new Date(`${s.period}-01T00:00:00Z`), lt: new Date(Date.UTC(Number(s.period.slice(0, 4)), Number(s.period.slice(5)), 1)) } }, _sum: { points: true } });
    if ((sum._sum.points ?? 0) !== s.totalPoints) wrong.push(`summary ${s.period} for ${s.userId}`);
  }
  const levels = new Set((await p.periodSummary.findMany({ where: { period: '2026-11' } })).map((s) => s.rewardStatus));
  for (const l of ['Bronze', 'Silver', 'Gold', 'Platinum']) if (!levels.has(l as never)) wrong.push(`level ${l}`);
  if (wrong.length) throw new Error(`rewards seed check failed: ${wrong.join(', ')}`);
}

const isMain = process.argv[1]?.endsWith('seed.ts');
if (isMain) {
  const p = new PrismaClient();
  seed(p)
    .then(() => verify(p))
    .then(() => console.log('rewards seed: 6 users, November closed for 4 levels, December in progress'))
    .catch((e) => {
      console.error(e instanceof Error ? e.message : e);
      process.exitCode = 1;
    })
    .finally(() => p.$disconnect());
}
