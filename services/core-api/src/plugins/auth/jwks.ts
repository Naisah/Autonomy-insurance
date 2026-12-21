import { createPublicKey, type JsonWebKey, type KeyObject } from 'node:crypto';

export type FetchLike = (url: string) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

export interface JwksOptions {
  url: string;
  fetch?: FetchLike;
  /** How long a fetched key set is trusted. */
  ttlMs?: number;
  /** Minimum gap between refetches caused by an unknown kid. */
  unknownKidCooldownMs?: number;
  now?: () => number;
}

/** Cached JWKS client. Keys are fetched lazily, cached, and refetched at most once per cooldown for an unknown kid. */
export function createJwksCache(opts: JwksOptions) {
  const doFetch: FetchLike = opts.fetch ?? ((u) => fetch(u));
  const ttl = opts.ttlMs ?? 5 * 60_000;
  const cooldown = opts.unknownKidCooldownMs ?? 30_000;
  const now = opts.now ?? Date.now;
  let keys = new Map<string, KeyObject>();
  let fetchedAt = -Infinity;
  let attemptedAt = -Infinity; // last fetch attempt, successful or not
  // A fetch in progress. Requests that arrive meanwhile wait for it instead of seeing an empty
  // cache inside the cooldown and failing with 401 (seen when a page loads two routes at once).
  let inflight: Promise<void> | null = null;

  function refresh(): Promise<void> {
    if (!inflight) inflight = doRefresh().finally(() => (inflight = null));
    return inflight;
  }

  async function doRefresh(): Promise<void> {
    attemptedAt = now();
    const res = await doFetch(opts.url);
    if (!res.ok) throw new Error('jwks fetch failed');
    const body = (await res.json()) as { keys?: (JsonWebKey & { kid?: string; alg?: string })[] };
    const next = new Map<string, KeyObject>();
    for (const k of body.keys ?? []) {
      if (k.kty !== 'RSA' || typeof k.kid !== 'string' || (k.alg && k.alg !== 'RS256')) continue;
      next.set(k.kid, createPublicKey({ key: k, format: 'jwk' }));
    }
    keys = next;
    fetchedAt = now();
  }

  return {
    /** Returns the public key for kid, or null when auth does not publish it. Throws only when auth is unreachable and nothing is cached. */
    async getKey(kid: string): Promise<KeyObject | null> {
      if (inflight) await inflight.catch(() => {});
      const age = now() - fetchedAt;
      if (age > ttl && now() - attemptedAt >= cooldown) {
        try {
          await refresh();
        } catch (err) {
          if (keys.size === 0) throw err; // keep serving the stale cache while auth is down
        }
      }
      let key = keys.get(kid);
      if (!key && now() - attemptedAt >= cooldown) {
        try {
          await refresh();
        } catch {
          /* keep the old set */
        }
        key = keys.get(kid);
      }
      return key ?? null;
    },
  };
}
