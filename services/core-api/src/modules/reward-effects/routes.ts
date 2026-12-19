import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { allowRoles } from '../../access/can.js';
import authPlugin, { type AuthPluginOptions } from '../../plugins/auth/index.js';
import { getClientRewardEffects } from '../rewards/service.js';

// Client reward effects (T045, story G5).

const Params = z.object({ id: z.string().uuid() });

export function rewardEffectsRoutes(authOptions: AuthPluginOptions = {}): FastifyPluginAsync {
  return async (app) => {
    await app.register(authPlugin, authOptions);

    app.get(
      '/me/reward-effects',
      { preHandler: [app.authenticateUser, allowRoles('Client')] },
      async (req) => getClientRewardEffects(req.user!.userId),
    );

    app.get(
      '/internal/clients/:id/reward-effects',
      { preHandler: [app.authenticateService('reward:read-effects')] },
      async (req) => getClientRewardEffects(Params.parse(req.params).id),
    );
  };
}

export default rewardEffectsRoutes();
