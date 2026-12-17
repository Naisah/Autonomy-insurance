import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import authPlugin, { type AuthPluginOptions } from '../../plugins/auth/index.js';
import { getDirectoryStore } from './store.js';

// POST /internal/directory-events (T031). Service token only: aud core-api, scope
// directory:write. Every user token is rejected by authenticateService.
const Snapshot = z
  .object({
    fullName: z.string().min(1).max(200),
    role: z.enum(['Admin', 'Manager', 'Agent', 'Client']),
    reportsTo: z.string().uuid().nullable(),
    status: z.enum(['Active', 'Deactivated']),
    availability: z.enum(['Available', 'Away']).nullable(),
    maxClients: z.number().int().min(0).max(1000).nullable(),
  })
  .partial();

const Event = z.object({
  type: z.enum(['user.created', 'user.updated', 'user.deactivated', 'user.reassigned', 'agent.availability', 'client.waiting']),
  userId: z.string().uuid(),
  version: z.number().int().min(1),
  occurredAt: z.string().datetime({ offset: true }),
  user: Snapshot.optional(),
});

const Body = z.object({ events: z.array(Event).max(100) });

export function directoryRoutes(authOptions: AuthPluginOptions = {}): FastifyPluginAsync {
  return async (app) => {
    await app.register(authPlugin, authOptions);
    app.post('/internal/directory-events', { preHandler: app.authenticateService('directory:write') }, async (req, reply) => {
      const { events } = Body.parse(req.body);
      await (await getDirectoryStore()).apply(events, new Date());
      return reply.code(204).send();
    });
  };
}

export default directoryRoutes();
