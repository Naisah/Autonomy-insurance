// Guards the bug where "Generate sample steps (Demo)" answered 500 for a client with past steps:
// it rewrote days 1 to 14, the database refuses changes to a locked (closed) day, and the seed
// has locked December days. It also wrote steps for days after today.
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = { userId: string; day: Date; steps: number; points: number; source: string; locked: boolean };
const rows: Row[] = [];
const fake = {
  rewardsUser: { upsert: async () => ({}) },
  dailyStep: {
    findMany: async ({ where }: { where: { userId: string; day: { gte: Date; lte?: Date; lt?: Date } } }) =>
      rows.filter((r) => r.userId === where.userId && r.day >= where.day.gte && (!where.day.lte || r.day <= where.day.lte) && (!where.day.lt || r.day < where.day.lt)),
    findUnique: async ({ where }: { where: { userId_day: { userId: string; day: Date } } }) =>
      rows.find((r) => r.userId === where.userId_day.userId && r.day.getTime() === where.userId_day.day.getTime()) ?? null,
    upsert: async ({ where, update, create }: { where: { userId_day: { userId: string; day: Date } }; update: Partial<Row>; create: Row }) => {
      const r = rows.find((x) => x.userId === where.userId_day.userId && x.day.getTime() === where.userId_day.day.getTime());
      if (r?.locked) throw new Error('daily_steps row is locked'); // the database trigger
      if (r) return Object.assign(r, update);
      rows.push({ ...create });
      return create;
    },
  },
  outbox: {
    findUnique: async () => null,
    upsert: async ({ create }: { create: unknown }) => {
      queued.push(create);
      return create;
    },
  },
  periodSummary: {
    upsert: async ({ create }: { create: { totalPoints: number; rewardStatus: string } }) => (summary = { ...create, outbox: null }),
    findUnique: async () => summary,
  },
  $disconnect: async () => {},
};
let summary: { totalPoints: number; rewardStatus: string; outbox: null } | null = null;
const queued: unknown[] = [];
vi.mock('../src/db.js', () => ({ db: async () => fake }));

const { generateSampleSteps } = await import('../src/modules/rewards/service.js');
const day = (d: number) => new Date(Date.UTC(2026, 11, d));
// Dec 24, 2026, 09:00 in Manila.
const now = new Date('2026-12-24T01:00:00Z');

describe('sample steps (G2 demo)', () => {
  beforeEach(() => {
    rows.length = 0;
    summary = null;
    queued.length = 0;
  });

  it('leaves locked days alone, reaches the level, and writes nothing after today', async () => {
    // Like the seed: 16 closed days in December worth 370 points.
    for (let d = 1; d <= 16; d++) rows.push({ userId: 'u', day: day(d), steps: 9000, points: d <= 5 ? 30 : 20, source: 'Sensor', locked: true });
    const before = rows.map((r) => ({ ...r }));
    const res = await generateSampleSteps('u', 'Gold', now);
    expect(res.status).toBe('Gold');
    expect(res.points).toBeGreaterThanOrEqual(400);
    for (const b of before) expect(rows.find((r) => r.day.getTime() === b.day.getTime())).toEqual(b);
    expect(rows.every((r) => r.day <= day(24))).toBe(true);
    // The level changed (Bronze to Gold), so the result is queued for core-api (G4).
    expect(queued).toHaveLength(1);
  });

  it('early in the month it fills only the days so far', async () => {
    const res = await generateSampleSteps('u', 'Gold', new Date('2026-12-03T01:00:00Z'));
    expect(rows.map((r) => r.day.getUTCDate())).toEqual([1, 2, 3]);
    expect(res.points).toBe(90);
  });
});
