import type { PeriodSummary, PrismaClient } from '@prisma/client';
import { deliverPendingOutbox, type OutboxDeps } from './outbox.js';
import { manilaTodayInfo } from './rules.js';

// Sending reward results to core-api without the demo button (spec 02 G4, spec 03 section 9.2):
// a result is queued when a client's level changes and when a day closes, and a worker delivers the
// queue with the outbox's retries. "Close period now (Demo)" still queues and delivers at once.

const DAY_MS = 86_400_000;

export const payloadOf = (s: Pick<PeriodSummary, 'userId' | 'period' | 'totalPoints' | 'rewardStatus'>) => ({
  client_id: s.userId,
  period: s.period,
  points: s.totalPoints,
  status: s.rewardStatus,
});

/**
 * Queues the summary's result unless the same points and status are already queued or delivered.
 * A resend replaces the earlier result in core-api, so queueing again after a change is safe.
 */
export async function queueResult(p: PrismaClient, summary: PeriodSummary, now = new Date()): Promise<boolean> {
  const payload = payloadOf(summary);
  const existing = await p.outbox.findUnique({ where: { periodSummaryId: summary.id } });
  const before = existing?.payload as { points?: number; status?: string } | undefined;
  if (before && before.points === payload.points && before.status === payload.status) return false;
  await p.outbox.upsert({
    where: { periodSummaryId: summary.id },
    update: { payload, attempts: 0, nextAttemptAt: now, deliveredAt: null, lastError: null },
    create: { periodSummaryId: summary.id, payload, nextAttemptAt: now },
  });
  return true;
}

/**
 * Closes the day before `now` (Manila) for every client: recomputes that day's month and queues its
 * result if it changed. When that day was the last of its month, the month is marked closed, which is
 * the real flow's automatic month end (spec 02 section 6). Safe to run more than once.
 */
export async function closeDay(
  p: PrismaClient,
  recompute: (p: PrismaClient, userId: string, period: string) => Promise<PeriodSummary>,
  now = new Date(),
): Promise<{ period: string; queued: number }> {
  const yesterday = manilaTodayInfo(new Date(now.getTime() - DAY_MS));
  const monthEnded = yesterday.period !== manilaTodayInfo(now).period;
  const users = await p.rewardsUser.findMany({ select: { userId: true } });
  let queued = 0;
  for (const u of users) {
    let summary = await recompute(p, u.userId, yesterday.period);
    if (monthEnded && !summary.closed) summary = await p.periodSummary.update({ where: { id: summary.id }, data: { closed: true } });
    if (await queueResult(p, summary, now)) queued++;
  }
  // A month that ended while the service was down was never closed: close and send it now.
  const missed = await p.periodSummary.findMany({ where: { closed: false, period: { lt: yesterday.period } } });
  for (const m of missed) {
    const summary = await recompute(p, m.userId, m.period);
    const closed = await p.periodSummary.update({ where: { id: summary.id }, data: { closed: true } });
    if (await queueResult(p, closed, now)) queued++;
  }
  return { period: yesterday.period, queued };
}

/**
 * Runs in the server: every tick it delivers what is queued (retries follow the outbox backoff), and
 * once per Manila day, also at start-up, it closes the previous day. Returns a stop function.
 */
export function startDeliveryWorker(opts: {
  db: () => Promise<PrismaClient>;
  recompute: (p: PrismaClient, userId: string, period: string) => Promise<PeriodSummary>;
  deps?: OutboxDeps;
  intervalMs?: number;
  now?: () => Date;
  log?: (msg: string, err?: unknown) => void;
}): () => void {
  const now = opts.now ?? (() => new Date());
  let closedFor: string | null = null;
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const p = await opts.db();
      const t = now();
      const today = manilaTodayInfo(t).dayStr;
      if (closedFor !== today) {
        const r = await closeDay(p, opts.recompute, t);
        closedFor = today;
        if (r.queued) opts.log?.(`closed ${r.period} day: ${r.queued} result(s) queued`);
      }
      await deliverPendingOutbox(p, opts.deps, t);
    } catch (err) {
      // core-api or auth down: the queue stays and the Rewards app shows "Pending".
      opts.log?.('reward delivery failed; will retry', err);
    } finally {
      running = false;
    }
  };
  void tick();
  const timer = setInterval(() => void tick(), opts.intervalMs ?? 15_000);
  timer.unref?.();
  return () => clearInterval(timer);
}
