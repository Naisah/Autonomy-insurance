import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { allowRoles, type Actor } from '../../access/can.js';
import { AppError } from '../../errors.js';
import authPlugin, { type AuthPluginOptions } from '../../plugins/auth/index.js';
import { handoff } from './handoff.js';
import { providerFromEnv, type AiProvider } from './provider.js';
import { ask, clear, getConversation } from './service.js';

// AI assistant routes (T042, T043; contract tag AI). Client only; never shown to staff.

const Ask = z.object({ body: z.string().trim().min(1).max(1000) });

function actorOf(req: FastifyRequest): Actor {
  if (!req.actor) throw new AppError('UNAUTHORIZED', 'Sign in again');
  return req.actor;
}

export function aiRoutes(authOptions: AuthPluginOptions = {}, provider: AiProvider = providerFromEnv()): FastifyPluginAsync {
  return async (app) => {
    await app.register(authPlugin, authOptions);
    const pre = { preHandler: [app.authenticateUser, allowRoles('Client')] };

    app.get('/ai/conversation', pre, async (req) => getConversation(actorOf(req).userId));
    app.post('/ai/conversation/messages', pre, async (req) =>
      ask(provider, actorOf(req).userId, Ask.parse(req.body).body, new Date(), (reason) =>
        req.log.warn({ provider: provider.name, reason }, 'AI provider failed; answered from the FAQ'),
      ),
    );
    app.delete('/ai/conversation/messages', pre, async (req, reply) => {
      await clear(actorOf(req).userId);
      return reply.code(204).send();
    });
    app.post('/ai/conversation/handoff', pre, async (req, reply) => reply.code(201).send(await handoff(actorOf(req).userId)));
  };
}

export default aiRoutes();
