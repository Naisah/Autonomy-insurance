// T023 delivery worker: order, batching, retry with backoff, and the version rule a receiver
// relies on to ignore duplicates. Uses an in-memory outbox; outbox.test.ts covers Postgres.
import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { DirectoryEvent } from '../../src/modules/directory/outbox.js';
import {
  BACKOFF_MAX_MS,
  BACKOFF_START_MS,
  BATCH_SIZE,
  DirectoryWorker,
  httpSender,
  nextBackoff,
  type OutboxStore,
  type PendingEvent,
} from '../../src/modules/directory/worker.js';

function event(userId: string, version: number, type: DirectoryEvent['type'] = 'user.updated'): DirectoryEvent {
  return {
    type,
    userId,
    version,
    occurredAt: new Date(2026, 11, 1, 0, 0, version).toISOString(),
    user: { fullName: `User ${version}`, role: 'Client', reportsTo: null, status: 'Active', availability: null, maxClients: null },
  };
}

function memoryOutbox(events: DirectoryEvent[]): OutboxStore & { rows: (PendingEvent & { deliveredAt: Date | null })[] } {
  const rows = events.map((e, i) => ({ id: `e${i}`, event: e, deliveredAt: null as Date | null }));
  return {
    rows,
    async pending(limit) {
      return rows.filter((r) => !r.deliveredAt).slice(0, limit);
    },
    async markDelivered(ids, at) {
      for (const r of rows) if (ids.includes(r.id)) r.deliveredAt = at;
    },
  };
}

// What core-api's projection does with an event (contract: events older than the stored
// version for that user are ignored).
function receiver() {
  const stored = new Map<string, DirectoryEvent>();
  const applied: string[] = [];
  return {
    stored,
    applied,
    accept(events: DirectoryEvent[]) {
      for (const e of events) {
        const cur = stored.get(e.userId);
        if (cur && cur.version >= e.version) continue;
        stored.set(e.userId, e);
        applied.push(`${e.userId}:${e.version}`);
      }
    },
  };
}

describe('directory delivery worker', () => {
  // Guards "Your session expired" right after sign-up: the new client reached core-api up to a
  // second later, at the next poll, and the first screen's request in that second was refused.
  it('deliverNow sends waiting events at once, one pass at a time, and gives up after the timeout', async () => {
    const box = memoryOutbox([event('u1', 1, 'user.created')]);
    const sends: number[] = [];
    let slow = false;
    const worker = new DirectoryWorker(box, async (batch) => {
      sends.push(batch.length);
      if (slow) await new Promise((r) => setTimeout(r, 500));
    });
    await Promise.all([worker.deliverNow(1000), worker.deliverNow(1000)]);
    expect(sends).toEqual([1]); // the second pass found nothing left: never sent twice
    expect(box.rows[0]!.deliveredAt).not.toBeNull();

    slow = true;
    box.rows.push({ id: 'e9', event: event('u2', 1, 'user.created'), deliveredAt: null });
    const started = Date.now();
    await worker.deliverNow(50);
    expect(Date.now() - started).toBeLessThan(400);
  });

  it('delivers events in the order they were written and marks them delivered', async () => {
    const events = [event('a', 1, 'user.created'), event('b', 1, 'user.created'), event('a', 2), event('b', 2), event('a', 3)];
    const outbox = memoryOutbox(events);
    const sent: DirectoryEvent[] = [];
    const worker = new DirectoryWorker(outbox, async (batch) => {
      sent.push(...batch);
    });
    expect(await worker.deliverOnce()).toEqual({ delivered: 5, failed: false });
    expect(sent.map((e) => `${e.userId}:${e.version}`)).toEqual(['a:1', 'b:1', 'a:2', 'b:2', 'a:3']);
    expect(outbox.rows.every((r) => r.deliveredAt)).toBe(true);
    expect(await worker.deliverOnce()).toEqual({ delivered: 0, failed: false });
  });

  it('sends at most 100 events per request', async () => {
    const outbox = memoryOutbox(Array.from({ length: 250 }, (_, i) => event('a', i + 1)));
    const sizes: number[] = [];
    const worker = new DirectoryWorker(outbox, async (batch) => {
      sizes.push(batch.length);
    });
    await worker.deliverOnce();
    expect(sizes).toEqual([BATCH_SIZE, BATCH_SIZE, 50]);
  });

  it('retries a failed delivery with backoff and later succeeds without reordering', async () => {
    const outbox = memoryOutbox([event('a', 1), event('a', 2)]);
    let fail = 2;
    const sent: string[] = [];
    const worker = new DirectoryWorker(outbox, async (batch) => {
      if (fail-- > 0) throw new Error('core-api down');
      sent.push(...batch.map((e) => `${e.userId}:${e.version}`));
    });

    expect(await worker.deliverOnce()).toEqual({ delivered: 0, failed: true });
    expect(worker.nextDelayMs).toBe(BACKOFF_START_MS);
    expect(outbox.rows.some((r) => r.deliveredAt)).toBe(false);

    expect(await worker.deliverOnce()).toEqual({ delivered: 0, failed: true });
    expect(worker.nextDelayMs).toBe(BACKOFF_START_MS * 2);

    expect(await worker.deliverOnce()).toEqual({ delivered: 2, failed: false });
    expect(sent).toEqual(['a:1', 'a:2']);
    expect(worker.nextDelayMs).toBeLessThan(BACKOFF_START_MS * 2);
  });

  it('caps the backoff', () => {
    expect(nextBackoff(1)).toBe(BACKOFF_START_MS);
    expect(nextBackoff(3)).toBe(BACKOFF_START_MS * 4);
    expect(nextBackoff(50)).toBe(BACKOFF_MAX_MS);
  });

  it('a redelivered batch changes nothing at a receiver that ignores old versions (contract)', async () => {
    const outbox = memoryOutbox([event('a', 1, 'user.created'), event('a', 2), event('b', 1, 'user.created')]);
    const core = receiver();
    let loseFirstAck = true;
    const worker = new DirectoryWorker(outbox, async (batch) => {
      core.accept(batch);
      if (loseFirstAck) {
        loseFirstAck = false;
        throw new Error('response lost after core-api applied the batch');
      }
    });
    await worker.deliverOnce();
    await worker.deliverOnce();
    expect(core.applied).toEqual(['a:1', 'a:2', 'b:1']);
    expect(core.stored.get('a')?.version).toBe(2);

    // An out-of-order older event is ignored too.
    core.accept([event('a', 1, 'user.created')]);
    expect(core.stored.get('a')?.version).toBe(2);
  });

  it('start() keeps delivering until stop()', async () => {
    const outbox = memoryOutbox([event('a', 1)]);
    const worker = new DirectoryWorker(outbox, async () => {});
    worker.start();
    await worker.stop();
    expect(outbox.rows[0]!.deliveredAt).not.toBeNull();
  });
});

describe('httpSender', () => {
  it('posts the batch to core-api with a directory:write service token for aud core-api', async () => {
    process.env.AUTH_JWT_PRIVATE_KEY ??= generateKeyPairSync('rsa', { modulusLength: 2048 })
      .privateKey.export({ type: 'pkcs8', format: 'pem' })
      .toString();
    const calls: { url: string; init: RequestInit }[] = [];
    const send = httpSender({
      coreApiUrl: 'http://core.test:3001',
      fetchImpl: (async (url: string, init: RequestInit) => {
        calls.push({ url, init });
        return new Response(null, { status: 204 });
      }) as unknown as typeof fetch,
    });
    await send([event('a', 1)]);
    expect(calls[0]!.url).toBe('http://core.test:3001/internal/directory-events');
    const auth = (calls[0]!.init.headers as Record<string, string>).authorization!;
    const claims = JSON.parse(Buffer.from(auth.replace('Bearer ', '').split('.')[1]!, 'base64url').toString());
    expect(claims).toMatchObject({ aud: 'core-api', scope: 'directory:write' });
    expect(claims.role).toBeUndefined();
    expect(claims.sid).toBeUndefined();
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ events: [event('a', 1)] });
  });

  it('throws on a non-2xx answer so the worker retries', async () => {
    const send = httpSender({
      coreApiUrl: 'http://core.test:3001',
      fetchImpl: (async () => new Response(null, { status: 503 })) as unknown as typeof fetch,
    });
    await expect(send([event('a', 1)])).rejects.toThrow('503');
  });
});
