// Spec 02 G4: results reach core-api when a day closes or a level changes, without the demo button.
import { describe, expect, it, vi } from 'vitest';
import type { PeriodSummary, PrismaClient } from '@prisma/client';
import { closeDay, queueResult, startDeliveryWorker } from '../src/modules/rewards/delivery.js';

type Outbox = { id: string; periodSummaryId: string; payload: unknown; attempts: number; nextAttemptAt: Date; deliveredAt: Date | null; lastError: string | null };

function fakeDb(users: string[], points: Record<string, number>) {
  const summaries = new Map<string, PeriodSummary>();
  const outbox: Outbox[] = [];
  const posts: unknown[] = [];
  const level = (n: number) => (n >= 600 ? 'Platinum' : n >= 400 ? 'Gold' : n >= 200 ? 'Silver' : 'Bronze');
  const p = {
    rewardsUser: { findMany: async () => users.map((userId) => ({ userId })) },
    periodSummary: {
      findMany: async ({ where }: { where: { closed: boolean; period: { lt: string } } }) =>
        [...summaries.values()].filter((s) => s.closed === where.closed && s.period < where.period.lt),
      update: async ({ where, data }: { where: { id: string }; data: Partial<PeriodSummary> }) => {
        const s = [...summaries.values()].find((x) => x.id === where.id)!;
        return Object.assign(s, data);
      },
    },
    outbox: {
      findUnique: async ({ where }: { where: { periodSummaryId: string } }) => outbox.find((o) => o.periodSummaryId === where.periodSummaryId) ?? null,
      upsert: async ({ where, update, create }: { where: { periodSummaryId: string }; update: Partial<Outbox>; create: Partial<Outbox> }) => {
        const o = outbox.find((x) => x.periodSummaryId === where.periodSummaryId);
        if (o) return Object.assign(o, update);
        const row = { id: `o${outbox.length + 1}`, attempts: 0, deliveredAt: null, lastError: null, nextAttemptAt: new Date(0), ...create } as Outbox;
        outbox.push(row);
        return row;
      },
      findMany: async ({ where }: { where: { nextAttemptAt: { lte: Date } } }) => outbox.filter((o) => !o.deliveredAt && o.attempts < 5 && o.nextAttemptAt <= where.nextAttemptAt.lte),
      update: async ({ where, data }: { where: { id: string }; data: Partial<Outbox> }) => Object.assign(outbox.find((o) => o.id === where.id)!, data),
    },
  } as unknown as PrismaClient;
  const recompute = async (_p: PrismaClient, userId: string, period: string) => {
    const key = `${userId}:${period}`;
    const total = points[userId] ?? 0;
    const s = summaries.get(key) ?? ({ id: `s-${key}`, userId, period, closed: false, computedAt: new Date() } as PeriodSummary);
    Object.assign(s, { totalPoints: total, rewardStatus: level(total) });
    summaries.set(key, s);
    return s;
  };
  const deps = {
    getServiceToken: async () => 'svc',
    coreUrl: 'http://core',
    fetch: vi.fn(async (_url: string, init: RequestInit) => {
      posts.push(JSON.parse(String(init.body)));
      return new Response('{}', { status: 201 });
    }) as unknown as typeof fetch,
  };
  return { p, recompute, outbox, summaries, posts, deps };
}

describe('reward result delivery (G4)', () => {
  it('queues a result once; the same points and status are not queued again, a change is', async () => {
    const f = fakeDb(['u1'], { u1: 250 });
    const s = await f.recompute(f.p, 'u1', '2026-12');
    expect(await queueResult(f.p, s, new Date())).toBe(true);
    expect(await queueResult(f.p, s, new Date())).toBe(false);
    f.outbox[0]!.deliveredAt = new Date();
    s.totalPoints = 270;
    expect(await queueResult(f.p, s, new Date())).toBe(true);
    expect(f.outbox).toHaveLength(1);
    expect(f.outbox[0]).toMatchObject({ deliveredAt: null, attempts: 0, payload: { client_id: 'u1', period: '2026-12', points: 270, status: 'Silver' } });
  });

  it('closing a day queues every client\'s month; the last day of a month also closes the month', async () => {
    const f = fakeDb(['u1', 'u2'], { u1: 420, u2: 0 });
    // Dec 15, 09:00 Manila: closes Dec 14, inside December.
    expect(await closeDay(f.p, f.recompute, new Date('2026-12-15T01:00:00Z'))).toEqual({ period: '2026-12', queued: 2 });
    expect([...f.summaries.values()].every((s) => !s.closed)).toBe(true);
    // Run again the same day: nothing new.
    expect((await closeDay(f.p, f.recompute, new Date('2026-12-15T02:00:00Z'))).queued).toBe(0);
    // Jan 1, 00:30 Manila: closes Dec 31, so December is closed.
    const r = await closeDay(f.p, f.recompute, new Date('2026-12-31T16:30:00Z'));
    expect(r.period).toBe('2026-12');
    expect([...f.summaries.values()].every((s) => s.closed)).toBe(true);
  });

  it('a month that ended while the service was down is closed and sent at the next start', async () => {
    const f = fakeDb(['u1'], { u1: 250 });
    await f.recompute(f.p, 'u1', '2026-11'); // November left open
    const r = await closeDay(f.p, f.recompute, new Date('2026-12-10T01:00:00Z'));
    expect(f.summaries.get('u1:2026-11')!.closed).toBe(true);
    expect(f.outbox.map((o) => (o.payload as { period: string }).period).sort()).toEqual(['2026-11', '2026-12']);
    expect(r.queued).toBe(2);
  });

  it('the worker closes the day at start-up and delivers; it closes again only when the Manila day changes', async () => {
    const f = fakeDb(['u1'], { u1: 420 });
    let t = new Date('2026-12-15T01:00:00Z');
    const stop = startDeliveryWorker({ db: async () => f.p, recompute: f.recompute, deps: f.deps, intervalMs: 5, now: () => t });
    await vi.waitFor(() => expect(f.posts).toEqual([{ client_id: 'u1', period: '2026-12', points: 420, status: 'Gold' }]));
    f.outbox[0]!.deliveredAt = new Date();
    await new Promise((r) => setTimeout(r, 30));
    expect(f.posts).toHaveLength(1);
    // Next Manila day, same total: the day closes again but nothing new is sent.
    t = new Date('2026-12-16T01:00:00Z');
    await new Promise((r) => setTimeout(r, 30));
    expect(f.posts).toHaveLength(1);
    stop();
  });

  it('a failed delivery stays queued for the next tick', async () => {
    const f = fakeDb(['u1'], { u1: 250 });
    let up = false;
    f.deps.fetch = vi.fn(async (_u: string, init: RequestInit) => {
      if (!up) return new Response('', { status: 503 });
      f.posts.push(JSON.parse(String(init.body)));
      return new Response('{}', { status: 201 });
    }) as unknown as typeof fetch;
    let t = new Date('2026-12-15T01:00:00Z');
    const stop = startDeliveryWorker({ db: async () => f.p, recompute: f.recompute, deps: f.deps, intervalMs: 5, now: () => t });
    await vi.waitFor(() => expect(f.outbox[0]?.attempts).toBe(1));
    expect(f.outbox[0]!.deliveredAt).toBeNull();
    up = true;
    t = new Date(t.getTime() + 10 * 60_000); // past the backoff
    await vi.waitFor(() => expect(f.posts).toHaveLength(1));
    stop();
  });
});
