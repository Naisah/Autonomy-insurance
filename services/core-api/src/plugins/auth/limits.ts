import type { FastifyInstance } from 'fastify';
import { errorBody } from '../../errors.js';

export interface LimitOptions {
  corsOrigin?: string;
  /** Requests per window per user (per client address when there is no valid token). Default 100 (spec 03 section 13). */
  rateLimitMax?: number;
  rateLimitWindowMs?: number;
  now?: () => number;
}

export interface Limiter {
  /** Counts one request for the key. Returns the seconds to wait when over the limit, else 0. */
  consume(key: string): number;
}

/** Simple in-memory fixed-window limiter and exact-origin CORS. Both run before routing. */
export function registerLimits(app: FastifyInstance, o: LimitOptions): Limiter {
  const max = o.rateLimitMax ?? 100;
  const clock = o.now ?? Date.now;
  const windowMs = o.rateLimitWindowMs ?? 60_000;
  const hits = new Map<string, { count: number; resetAt: number }>();
  const limiter: Limiter = {
    consume(key) {
      const now = clock();
      let e = hits.get(key);
      if (!e || e.resetAt <= now) {
        e = { count: 0, resetAt: now + windowMs };
        hits.set(key, e);
      }
      e.count += 1;
      if (hits.size > 10_000) for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
      return e.count > max ? Math.max(1, Math.ceil((e.resetAt - now) / 1000)) : 0;
    },
  };

  app.addHook('onRequest', async (req, reply) => {
    const origin = req.headers.origin;
    if (o.corsOrigin && origin === o.corsOrigin) {
      reply.header('access-control-allow-origin', origin);
      reply.header('vary', 'Origin');
      if (req.method === 'OPTIONS' && req.headers['access-control-request-method']) {
        reply
          .header('access-control-allow-methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS')
          .header('access-control-allow-headers', 'authorization,content-type,idempotency-key,x-request-id')
          .header('access-control-max-age', '600')
          .code(204)
          .send();
        return reply;
      }
    }

    // Requests carrying a token are counted per user after the token is verified (see index.ts).
    // Requests without one are counted per client address here.
    if (req.headers.authorization === undefined) {
      const wait = limiter.consume(`ip:${req.ip}`);
      if (wait > 0) {
        reply
          .header('retry-after', String(wait))
          .code(429)
          .send(errorBody('RATE_LIMITED', 'Too many requests, try again shortly', req.id));
        return reply;
      }
    }
  });
  return limiter;
}
