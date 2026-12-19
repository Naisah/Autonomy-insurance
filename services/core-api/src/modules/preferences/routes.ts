import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { allowRoles } from '../../access/can.js';
import authPlugin, { type AuthPluginOptions } from '../../plugins/auth/index.js';
import { prisma } from '../estimates/service.js';

// Notification preferences (T046, story A3).

const DEFAULT_NOTIFICATIONS = { chatMessages: true, estimateUpdates: true, claimUpdates: true };

const PrefsBody = z.object({
  notifications: z.object({
    chatMessages: z.boolean(),
    estimateUpdates: z.boolean(),
    claimUpdates: z.boolean(),
  }),
});

export function preferencesRoutes(authOptions: AuthPluginOptions = {}): FastifyPluginAsync {
  return async (app) => {
    await app.register(authPlugin, authOptions);
    const pre = { preHandler: [app.authenticateUser, allowRoles('Client', 'Agent', 'Manager', 'Admin')] };

    app.get('/me/preferences', pre, async (req) => {
      const p = await prisma();
      const row = await p.userPreference.findUnique({ where: { userId: req.user!.userId } });
      return { notifications: (row?.notifications as typeof DEFAULT_NOTIFICATIONS | undefined) ?? DEFAULT_NOTIFICATIONS };
    });

    app.put('/me/preferences', pre, async (req) => {
      const body = PrefsBody.parse(req.body);
      const p = await prisma();
      const row = await p.userPreference.upsert({
        where: { userId: req.user!.userId },
        update: { notifications: body.notifications },
        create: { userId: req.user!.userId, notifications: body.notifications },
      });
      return { notifications: row.notifications as typeof DEFAULT_NOTIFICATIONS };
    });
  };
}

export default preferencesRoutes();
