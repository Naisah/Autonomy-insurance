import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { allowRoles } from '../../access/can.js';
import { AppError } from '../../errors.js';
import authPlugin, { type AuthPluginOptions } from '../../plugins/auth/index.js';
import { recordRewardResult } from './service.js';

// Reward result intake (T044, stories G4, G5). Service token with scope `reward:write` only.

const Body = z
  .object({
    client_id: z.string().uuid(),
    period: z.string().regex(/^\d{4}-\d{2}$/),
    points: z.number().int().min(0),
    status: z.enum(['Bronze', 'Silver', 'Gold', 'Platinum']),
  })
  .strict();

// servicesFetch: how core-api calls auth and rewards-api (tests pass a stub).
export function rewardsRoutes(authOptions: AuthPluginOptions & { servicesFetch?: typeof fetch } = {}): FastifyPluginAsync {
  return async (app) => {
    await app.register(authPlugin, authOptions);

    app.post(
      '/api/rewards/results',
      { preHandler: [app.authenticateService('reward:write')] },
      async (req, reply) => {
        const body = Body.parse(req.body);
        const result = await recordRewardResult({
          clientId: body.client_id,
          period: body.period,
          points: body.points,
          status: body.status,
        });
        return reply.code(201).send(result);
      },
    );

    // Admin "Close period now (Demo)" (contract adminClosePeriodNow, spec 02 F3, Q12). core-api gets a
    // service token from auth as `core-api` and asks rewards-api to close the period for every client;
    // rewards-api then posts each result back to /api/rewards/results.
    app.post('/admin/rewards/close-period', { preHandler: [app.authenticateUser, allowRoles('Admin')] }, async () => {
      if (process.env.DEMO_MODE !== 'true') throw new AppError('FORBIDDEN', 'Demo actions are disabled');
      return closePeriodNow(authOptions.servicesFetch);
    });
  };
}

async function closePeriodNow(doFetch: typeof fetch = (u, i) => fetch(u, i)): Promise<{ period: string; clientsClosed: number }> {
  const authUrl = process.env.AUTH_BASE_URL ?? 'http://localhost:4001';
  const rewardsUrl = process.env.REWARDS_API_URL ?? 'http://localhost:4003';
  const tokenRes = await doFetch(`${authUrl}/service/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ clientId: process.env.SERVICE_CLIENT_ID ?? 'core-api', clientSecret: process.env.SERVICE_CLIENT_SECRET ?? '' }),
  });
  if (!tokenRes.ok) throw new AppError('INTERNAL', 'Could not reach the Rewards service. Check the core-api service account.');
  const { accessToken } = (await tokenRes.json()) as { accessToken: string };
  const res = await doFetch(`${rewardsUrl}/internal/rewards/close-period`, { method: 'POST', headers: { authorization: `Bearer ${accessToken}` } });
  if (!res.ok) throw new AppError('INTERNAL', 'The Rewards service could not close the period');
  const out = (await res.json()) as { period: string; queued: number };
  return { period: out.period, clientsClosed: out.queued };
}

export default rewardsRoutes();
