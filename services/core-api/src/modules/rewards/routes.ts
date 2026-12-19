import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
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

export function rewardsRoutes(authOptions: AuthPluginOptions = {}): FastifyPluginAsync {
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
  };
}

export default rewardsRoutes();
