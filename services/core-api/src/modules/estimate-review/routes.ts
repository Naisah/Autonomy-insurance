import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { allowRoles, type Actor } from '../../access/can.js';
import { AppError } from '../../errors.js';
import authPlugin, { type AuthPluginOptions } from '../../plugins/auth/index.js';
import { approve, getForAgent, listForAgent, requestChanges } from './service.js';

// Agent estimate review (T037, contract tag Estimates, agent routes). Agent role only.

const ListQuery = z.object({
  status: z.enum(['Draft', 'Sent', 'ChangesRequested', 'Approved']).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.string().max(20).optional(),
});
const NoteBody = z.object({ note: z.string().trim().min(1, 'Add a note for the client').max(500) });

function actorOf(req: FastifyRequest): Actor {
  if (!req.actor) throw new AppError('UNAUTHORIZED', 'Sign in again');
  return req.actor;
}

function idOf(req: FastifyRequest): string {
  const r = z.object({ id: z.string().uuid() }).safeParse(req.params);
  if (!r.success) throw new AppError('NOT_FOUND', 'Estimate not found');
  return r.data.id;
}

export function estimateReviewRoutes(authOptions: AuthPluginOptions = {}): FastifyPluginAsync {
  return async (app) => {
    await app.register(authPlugin, authOptions);
    const pre = { preHandler: [app.authenticateUser, allowRoles('Agent')] };

    app.get('/agent/estimates', pre, async (req) => listForAgent(actorOf(req), ListQuery.parse(req.query)));
    app.get('/agent/estimates/:id', pre, async (req) => getForAgent(actorOf(req), idOf(req)));
    app.post('/agent/estimates/:id/approve', pre, async (req) => approve(actorOf(req), idOf(req)));
    app.post('/agent/estimates/:id/request-changes', pre, async (req) => {
      const id = idOf(req);
      return requestChanges(actorOf(req), id, NoteBody.parse(req.body).note);
    });
  };
}

export default estimateReviewRoutes();
