import type { FastifyInstance } from 'fastify';
import { errorBody } from '../../errors.js';

export interface LimitOptions {
  corsOrigin?: string;
  /** Requests per window per client address. */
  rateLimitMax?: number;
  rateLimitWindowMs?: number;
}

/** Simple in-memory fixed-window limiter and exact-origin CORS. Both run before routing. */
export function registerLimits(app: FastifyInstance, o: LimitOptions): void {
  const max = o.rateLimitMax ?? 300;
  const windowMs = o.rateLimitWindowMs ?? 60_000;
  const hits = new Map<string, { count: number; resetAt: number }>();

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

    const now = Date.now();
    const key = req.ip;
    let e = hits.get(key);
    if (!e || e.resetAt <= now) {
      e = { count: 0, resetAt: now + windowMs };
      hits.set(key, e);
    }
    e.count += 1;
    if (e.count > max) {
      reply
        .header('retry-after', String(Math.max(1, Math.ceil((e.resetAt - now) / 1000))))
        .code(429)
        .send(errorBody('RATE_LIMITED', 'Too many requests, try again shortly', req.id));
      return reply;
    }
    if (hits.size > 10_000) for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
  });
}
