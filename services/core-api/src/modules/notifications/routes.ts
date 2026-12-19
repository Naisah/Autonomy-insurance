import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { allowRoles } from '../../access/can.js';
import { AppError } from '../../errors.js';
import authPlugin, { type AuthPluginOptions } from '../../plugins/auth/index.js';
import { prisma } from '../estimates/service.js';

// In-app notifications (T049, stories A4, F2, F3).

const Query = z.object({
  unreadOnly: z.coerce.boolean().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
  cursor: z.string().uuid().optional(),
});

const IdParams = z.object({ id: z.string().uuid() });

export function notificationsRoutes(authOptions: AuthPluginOptions = {}): FastifyPluginAsync {
  return async (app) => {
    await app.register(authPlugin, authOptions);
    const pre = { preHandler: [app.authenticateUser, allowRoles('Admin', 'Manager', 'Agent')] };

    app.get('/notifications', pre, async (req) => {
      const q = Query.parse(req.query);
      const p = await prisma();
      const userId = req.user!.userId;
      const where = {
        recipientUserId: userId,
        ...(q.unreadOnly ? { readAt: null } : {}),
      };
      const [rows, unreadCount] = await Promise.all([
        p.notification.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: q.limit + 1,
          ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
        }),
        p.notification.count({ where: { recipientUserId: userId, readAt: null } }),
      ]);

      const hasMore = rows.length > q.limit;
      const slice = hasMore ? rows.slice(0, q.limit) : rows;
      return {
        items: slice.map((n) => ({
          id: n.id,
          type: n.type,
          body: n.body,
          relatedUserId: n.relatedUserId,
          readAt: n.readAt?.toISOString() ?? null,
          createdAt: n.createdAt.toISOString(),
        })),
        unreadCount,
        nextCursor: hasMore ? slice[slice.length - 1]!.id : null,
      };
    });

    app.post('/notifications/:id/read', pre, async (req, reply) => {
      const { id } = IdParams.parse(req.params);
      const p = await prisma();
      const res = await p.notification.updateMany({
        where: { id, recipientUserId: req.user!.userId },
        data: { readAt: new Date() },
      });
      if (res.count === 0) throw new AppError('NOT_FOUND', 'Notification not found');
      return reply.code(204).send();
    });
  };
}

export default notificationsRoutes();
