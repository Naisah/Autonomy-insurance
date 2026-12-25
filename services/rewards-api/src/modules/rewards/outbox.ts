import type { PrismaClient } from '@prisma/client';

// Outbox delivery worker (T053, stories G4, G5): posts monthly reward results to core-api.
// 4xx (except 429) is not retried; 5xx/network errors retry with exponential backoff.
// Spec 03: "rewards-api cannot reach core-api: outbox retries; the app shows sync pending". So a
// 5xx or network error never makes a row Failed: it keeps retrying, at least every 32 seconds once
// the backoff is at its longest. Only a refusal (4xx) is Failed. Before, five tries in about a
// minute ended it, and a result whose points did not change afterwards was never sent again.

export const MAX_OUTBOX_ATTEMPTS = 5;

export type SyncStatus = 'Synced' | 'Pending' | 'Failed';

export function syncStatusOf(outbox: { deliveredAt: Date | null; attempts: number; lastError: string | null } | null | undefined): SyncStatus {
  if (!outbox) return 'Synced';
  if (outbox.deliveredAt) return 'Synced';
  if (outbox.attempts >= MAX_OUTBOX_ATTEMPTS && outbox.lastError) return 'Failed';
  return 'Pending';
}

/** Attempts after a 5xx or network error: one below the Failed mark, so the row stays Pending. */
const retryAttempts = (attempts: number) => Math.min(attempts + 1, MAX_OUTBOX_ATTEMPTS - 1);

export function backoffMs(attempts: number): number {
  return Math.min(300_000, 1000 * 2 ** Math.max(0, attempts));
}

export interface OutboxDeps {
  fetch?: typeof fetch;
  coreUrl?: string;
  getServiceToken?: (scopes: string[]) => Promise<string>;
}

export async function fetchServiceToken(scopes: string[], doFetch: typeof fetch = fetch): Promise<string> {
  const authUrl = process.env.AUTH_URL ?? 'http://localhost:4001';
  const clientId = process.env.SERVICE_CLIENT_ID ?? 'rewards-api';
  const clientSecret = process.env.SERVICE_CLIENT_SECRET ?? '';
  const res = await doFetch(`${authUrl}/service/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ clientId, clientSecret, scopes }),
  });
  if (!res.ok) throw new Error(`service token failed (${res.status})`);
  const data = (await res.json()) as { accessToken: string };
  return data.accessToken;
}

export async function deliverPendingOutbox(p: PrismaClient, deps: OutboxDeps = {}, now = new Date()): Promise<number> {
  const doFetch = deps.fetch ?? fetch;
  const coreUrl = deps.coreUrl ?? process.env.CORE_API_URL ?? 'http://localhost:4002';
  const pending = await p.outbox.findMany({
    where: {
      deliveredAt: null,
      attempts: { lt: MAX_OUTBOX_ATTEMPTS },
      nextAttemptAt: { lte: now },
    },
    take: 20,
    orderBy: { nextAttemptAt: 'asc' },
  });
  if (pending.length === 0) return 0;

  const token = await (deps.getServiceToken ?? ((s) => fetchServiceToken(s, doFetch)))(['reward:write']);
  let delivered = 0;

  for (const row of pending) {
    try {
      const res = await doFetch(`${coreUrl}/api/rewards/results`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(row.payload),
      });
      if (res.ok) {
        await p.outbox.update({
          where: { id: row.id },
          data: { deliveredAt: now, lastError: null },
        });
        delivered++;
      } else if (res.status >= 400 && res.status < 500 && res.status !== 429) {
        // 4xx client/validation error is permanent; do not retry.
        await p.outbox.update({
          where: { id: row.id },
          data: { attempts: MAX_OUTBOX_ATTEMPTS, lastError: `HTTP ${res.status}` },
        });
      } else {
        await p.outbox.update({
          where: { id: row.id },
          data: {
            attempts: retryAttempts(row.attempts),
            nextAttemptAt: new Date(now.getTime() + backoffMs(row.attempts + 1)),
            lastError: `HTTP ${res.status}`,
          },
        });
      }
    } catch (err) {
      await p.outbox.update({
        where: { id: row.id },
        data: {
          attempts: retryAttempts(row.attempts),
          nextAttemptAt: new Date(now.getTime() + backoffMs(row.attempts + 1)),
          lastError: err instanceof Error ? err.message : 'Network error',
        },
      });
    }
  }
  return delivered;
}
