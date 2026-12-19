import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { allowRoles, type Actor } from '../../access/can.js';
import { AppError } from '../../errors.js';
import authPlugin, { type AuthPluginOptions } from '../../plugins/auth/index.js';
import { agentClientPolicies, clientPolicies, getPolicy, pay, schedule } from './service.js';

// Policies (T038, contract tag Policies).

const ScheduleQuery = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  limit: z.coerce.number().int().min(1).max(360).optional(),
});

function actorOf(req: FastifyRequest): Actor {
  if (!req.actor) throw new AppError('UNAUTHORIZED', 'Sign in again');
  return req.actor;
}

function uuidParam(req: FastifyRequest, name: string): string {
  const v = (req.params as Record<string, string>)[name];
  if (!z.string().uuid().safeParse(v).success) throw new AppError('NOT_FOUND', 'Not found');
  return v!;
}

export function policyRoutes(authOptions: AuthPluginOptions = {}): FastifyPluginAsync {
  return async (app) => {
    await app.register(authPlugin, authOptions);
    const client = { preHandler: [app.authenticateUser, allowRoles('Client')] };
    const agent = { preHandler: [app.authenticateUser, allowRoles('Agent')] };

    app.get('/policies', client, async (req) => ({ items: await clientPolicies(actorOf(req).userId) }));
    app.get('/policies/:id', client, async (req) => getPolicy(actorOf(req), uuidParam(req, 'id')));
    app.get('/policies/:id/schedule', client, async (req) => schedule(actorOf(req), uuidParam(req, 'id'), ScheduleQuery.parse(req.query)));
    app.post('/policies/:id/schedule/:itemId/pay', client, async (req) => pay(actorOf(req), uuidParam(req, 'id'), uuidParam(req, 'itemId')));
    app.get('/agent/clients/:id/policies', agent, async (req) => agentClientPolicies(actorOf(req), uuidParam(req, 'id')));
  };
}

export default policyRoutes();
