import type { PrismaClient } from '@prisma/client';
import { signServiceToken } from '../service-token/token.js';
import type { DirectoryEvent } from './outbox.js';

// Delivery worker for the directory outbox (T023). Posts undelivered auth_events to core-api
// POST /internal/directory-events in the order they were written, at most 100 per request
// (contract maxItems). A failed request leaves the batch undelivered and the worker waits with
// exponential backoff before trying again, so order is never broken by a retry.

export const BATCH_SIZE = 100;
export const BACKOFF_START_MS = 1_000;
export const BACKOFF_MAX_MS = 60_000;
export const IDLE_POLL_MS = 1_000;

export interface PendingEvent {
  id: string;
  event: DirectoryEvent;
}

export interface OutboxStore {
  pending(limit: number): Promise<PendingEvent[]>;
  markDelivered(ids: string[], at: Date): Promise<void>;
}

export type Sender = (events: DirectoryEvent[]) => Promise<void>;

export function prismaOutboxStore(p: PrismaClient): OutboxStore {
  return {
    async pending(limit) {
      // created_at is the transaction time, so events from one transaction share it; version
      // keeps one user's events in order and id makes the order stable.
      const rows = await p.authEvent.findMany({
        where: { deliveredAt: null },
        orderBy: [{ createdAt: 'asc' }, { version: 'asc' }, { id: 'asc' }],
        take: limit,
        select: { id: true, payload: true },
      });
      return rows.map((r) => ({ id: r.id, event: r.payload as unknown as DirectoryEvent }));
    },
    async markDelivered(ids, at) {
      await p.authEvent.updateMany({ where: { id: { in: ids } }, data: { deliveredAt: at } });
    },
  };
}

export class DeliveryError extends Error {}

export interface HttpSenderOptions {
  coreApiUrl: string;
  serviceId?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

// Sends one batch with a service token for core-api (aud core-api, scope directory:write).
// The token is signed in-process with the auth signing key, the same way POST /service/token
// signs one (T024a), and renewed a minute before it expires.
export function httpSender(o: HttpSenderOptions): Sender {
  const doFetch = o.fetchImpl ?? fetch;
  const url = new URL('/internal/directory-events', o.coreApiUrl).toString();
  let token: { value: string; renewAt: number } | undefined;
  const bearer = (): string => {
    const now = Date.now();
    if (!token || now >= token.renewAt) {
      const value = signServiceToken({
        id: o.serviceId ?? 'auth-directory',
        audience: 'core-api',
        scopes: ['directory:write'],
      });
      token = { value, renewAt: now + 14 * 60_000 };
    }
    return token.value;
  };
  return async (events) => {
    const res = await doFetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${bearer()}` },
      body: JSON.stringify({ events }),
      signal: AbortSignal.timeout(o.timeoutMs ?? 10_000),
    });
    if (res.status === 401) token = undefined;
    if (res.status < 200 || res.status >= 300) throw new DeliveryError(`core-api answered ${res.status}`);
  };
}

export function nextBackoff(failures: number): number {
  return Math.min(BACKOFF_MAX_MS, BACKOFF_START_MS * 2 ** Math.max(0, failures - 1));
}

export class DirectoryWorker {
  private failures = 0;
  private timer: NodeJS.Timeout | undefined;
  private running = false;
  private busy: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly store: OutboxStore,
    private readonly send: Sender,
    private readonly log: { warn: (obj: object, msg: string) => void } = { warn: () => {} },
  ) {}

  // One delivery pass: sends batches until the outbox is empty or a send fails.
  // Returns the number of events delivered and whether the pass ended on a failure.
  async deliverOnce(now: () => Date = () => new Date()): Promise<{ delivered: number; failed: boolean }> {
    let delivered = 0;
    for (;;) {
      const batch = await this.store.pending(BATCH_SIZE);
      if (batch.length === 0) {
        this.failures = 0;
        return { delivered, failed: false };
      }
      try {
        await this.send(batch.map((b) => b.event));
      } catch (err) {
        this.failures += 1;
        // Never log tokens or payloads: only the count and the error class.
        this.log.warn({ pending: batch.length, failures: this.failures, err: (err as Error).name }, 'directory delivery failed');
        return { delivered, failed: true };
      }
      await this.store.markDelivered(
        batch.map((b) => b.id),
        now(),
      );
      delivered += batch.length;
      this.failures = 0;
    }
  }

  // Delay before the next pass: the backoff after a failure, otherwise the idle poll.
  get nextDelayMs(): number {
    return this.failures > 0 ? nextBackoff(this.failures) : IDLE_POLL_MS;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    const tick = (): void => {
      if (!this.running) return;
      this.busy = this.busy
        .then(() => this.deliverOnce())
        .catch((err: unknown) => {
          this.failures += 1;
          this.log.warn({ err: (err as Error).name, failures: this.failures }, 'directory outbox read failed');
        })
        .finally(() => {
          if (this.running) this.timer = setTimeout(tick, this.nextDelayMs);
        });
    };
    tick();
  }

  /**
   * Delivers now instead of at the next poll, waiting at most [timeoutMs]. A new account used to
   * reach core-api up to a second after sign-up, and the first screen's request in that second
   * was refused ("Your session expired" right after creating the account). Passes run one at a
   * time, so a batch is never sent twice.
   */
  async deliverNow(timeoutMs: number): Promise<void> {
    const pass = (this.busy = this.busy.then(() => this.deliverOnce()).catch(() => undefined));
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([pass, new Promise<void>((r) => (timer = setTimeout(r, timeoutMs)))]);
    clearTimeout(timer);
  }

  async stop(): Promise<void> {
    this.running = false;
    if (this.timer) clearTimeout(this.timer);
    await this.busy;
  }
}
