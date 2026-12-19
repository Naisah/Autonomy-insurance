import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { allowRoles, type Actor } from '../../access/can.js';
import { AppError } from '../../errors.js';
import authPlugin, { type AuthPluginOptions } from '../../plugins/auth/index.js';
import { BODY_MAX, PAGE_SIZE, history, listConversations, markRead, openConversation, sendMessage, summary } from './service.js';

// Chat REST (T033, contract tag Chat): conversations, history, send (fallback for the socket
// event) and read. Roles per x-roles: Client, Agent, Manager. Admin never reaches chat content.

const ListQuery = z.object({
  q: z.string().max(100).optional(),
  unreadOnly: z.enum(['true', 'false']).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.string().max(20).optional(),
});
const IdParams = z.object({ id: z.string() });
const HistoryQuery = z.object({
  before: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(PAGE_SIZE).optional(),
});
const SendBody = z.object({
  body: z.string().min(1).max(BODY_MAX).refine((s) => s.trim().length > 0),
  clientMessageId: z.string().min(1).max(64),
});
const ReadBody = z.object({ lastReadMessageId: z.string().uuid() });

function actorOf(req: FastifyRequest): Actor {
  if (!req.actor) throw new AppError('UNAUTHORIZED', 'Sign in again');
  return req.actor;
}

export function chatRoutes(authOptions: AuthPluginOptions = {}): FastifyPluginAsync {
  return async (app) => {
    await app.register(authPlugin, authOptions);
    const pre = { preHandler: [app.authenticateUser, allowRoles('Client', 'Agent', 'Manager')] };

    app.get('/conversations', pre, async (req) => {
      const q = ListQuery.parse(req.query);
      return listConversations(actorOf(req), { q: q.q, unreadOnly: q.unreadOnly === 'true', limit: q.limit, cursor: q.cursor });
    });

    app.get('/conversations/:id', pre, async (req) => {
      const { id } = IdParams.parse(req.params);
      const actor = actorOf(req);
      const conv = await openConversation(actor, id, 'read');
      const { lastActivity: _drop, ...dto } = await summary(conv, actor.userId);
      return dto;
    });

    app.get('/conversations/:id/messages', pre, async (req) => {
      const { id } = IdParams.parse(req.params);
      const q = HistoryQuery.parse(req.query);
      return history(actorOf(req), id, q);
    });

    app.post('/conversations/:id/messages', pre, async (req, reply) => {
      const { id } = IdParams.parse(req.params);
      const body = SendBody.parse(req.body);
      const res = await sendMessage(actorOf(req), id, body);
      return reply.code(201).send(res.message);
    });

    app.post('/conversations/:id/read', pre, async (req, reply) => {
      const { id } = IdParams.parse(req.params);
      const body = ReadBody.parse(req.body);
      await markRead(actorOf(req), id, body.lastReadMessageId);
      return reply.code(204).send();
    });
  };
}

export default chatRoutes();
