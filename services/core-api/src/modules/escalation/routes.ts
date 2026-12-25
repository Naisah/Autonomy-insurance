import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { allowRoles } from '../../access/can.js';
import { AppError } from '../../errors.js';
import authPlugin, { type AuthPluginOptions } from '../../plugins/auth/index.js';
import { chatEvents } from '../chat/events.js';
import { messageDtos } from '../chat/service.js';
import { uuidv7 } from '../chat/uuid.js';
import { prisma } from '../estimates/service.js';
import { teamAgentRow } from '../dashboard/routes.js';
import { noteNewAgent, rehomeOpenEscalations } from '../directory/store.js';

// Escalations, team list, and client reassignment (T035, stories B4, F2).

const IdParams = z.object({ id: z.string().uuid() });
const EscalateBody = z.object({ reason: z.string().trim().min(1).max(300) });
const ResolveBody = z.object({ note: z.string().trim().max(300).optional() }).default({});
const ReassignBody = z.object({ agentId: z.string().uuid() });
const ListQuery = z.object({ status: z.enum(['Open', 'Resolved']).optional() });

export function escalationRoutes(authOptions: AuthPluginOptions & { servicesFetch?: typeof fetch } = {}): FastifyPluginAsync {
  return async (app) => {
    await app.register(authPlugin, authOptions);

    app.post(
      '/conversations/:id/escalate',
      { preHandler: [app.authenticateUser, allowRoles('Agent')] },
      async (req, reply) => {
        const { id } = IdParams.parse(req.params);
        const { reason } = EscalateBody.parse(req.body);
        const p = await prisma();
        const me = req.user!;

        const conv = await p.conversation.findUnique({ where: { id } });
        if (!conv) throw new AppError('NOT_FOUND', 'Conversation not found');
        const convClient = await p.directoryUser.findUnique({ where: { userId: conv.clientUserId } });
        if (!convClient || convClient.reportsTo !== me.userId) throw new AppError('NOT_FOUND', 'Conversation not found');

        const open = await p.escalation.findFirst({ where: { conversationId: id, status: 'Open' } });
        if (open) throw new AppError('CONFLICT', 'This conversation already has an open escalation');

        const agent = await p.directoryUser.findUnique({ where: { userId: me.userId } });
        if (!agent?.reportsTo) throw new AppError('INVALID_STATE', 'Agent has no assigned manager');

        // Two escalations sent at once both pass the check above; the partial unique index
        // (one Open per conversation) stops the second, which is the same 409, not a 500.
        const esc = await p.$transaction(async (tx) => {
          const created = await tx.escalation.create({
            data: {
              conversationId: id,
              escalatedByUserId: me.userId,
              managerUserId: agent.reportsTo!,
              reason,
              status: 'Open',
            },
          });
          // The client reads this line (spec 02 B4); the reason stays between agent and manager.
          const note = await tx.message.create({
            data: {
              id: uuidv7(),
              conversationId: id,
              senderUserId: null,
              kind: 'System',
              body: 'A manager has been added to this chat',
            },
            include: { attachment: true },
          });
          return { ...created, note };
        }).catch((e: unknown) => {
          if ((e as { code?: string })?.code === 'P2002') throw new AppError('CONFLICT', 'This conversation already has an open escalation');
          throw e;
        });
        const [noteDto] = await messageDtos([esc.note]);
        chatEvents.emit('message', { conversationId: id, message: noteDto!, senderUserId: null });

        const [client, escalatedBy] = await Promise.all([
          p.directoryUser.findUnique({ where: { userId: conv.clientUserId }, select: { userId: true, fullName: true } }),
          p.directoryUser.findUnique({ where: { userId: me.userId }, select: { userId: true, fullName: true } }),
        ]);

        return reply.code(201).send({
          id: esc.id,
          conversationId: esc.conversationId,
          client: { id: conv.clientUserId, fullName: client?.fullName ?? 'Client' },
          escalatedBy: { id: me.userId, fullName: escalatedBy?.fullName ?? 'Agent' },
          reason: esc.reason,
          status: esc.status,
          createdAt: esc.createdAt.toISOString(),
          resolvedAt: null,
        });
      },
    );

    app.get(
      '/escalations',
      { preHandler: [app.authenticateUser, allowRoles('Manager')] },
      async (req) => {
        const q = ListQuery.parse(req.query);
        const p = await prisma();
        const rows = await p.escalation.findMany({
          where: { managerUserId: req.user!.userId, ...(q.status ? { status: q.status } : {}) },
          orderBy: { createdAt: 'desc' },
          include: { conversation: { select: { clientUserId: true } } },
        });
        const userIds = Array.from(new Set(rows.flatMap((r) => [r.conversation.clientUserId, r.escalatedByUserId])));
        const users = await p.directoryUser.findMany({
          where: { userId: { in: userIds } },
          select: { userId: true, fullName: true },
        });
        const names = new Map(users.map((u) => [u.userId, u.fullName]));

        return {
          items: rows.map((r) => ({
            id: r.id,
            conversationId: r.conversationId,
            client: { id: r.conversation.clientUserId, fullName: names.get(r.conversation.clientUserId) ?? 'Client' },
            escalatedBy: { id: r.escalatedByUserId, fullName: names.get(r.escalatedByUserId) ?? 'Agent' },
            reason: r.reason,
            status: r.status,
            createdAt: r.createdAt.toISOString(),
            resolvedAt: r.resolvedAt?.toISOString() ?? null,
          })),
        };
      },
    );

    app.post(
      '/escalations/:id/resolve',
      { preHandler: [app.authenticateUser, allowRoles('Manager')] },
      async (req) => {
        const { id } = IdParams.parse(req.params);
        const { note } = ResolveBody.parse(req.body ?? {});
        const p = await prisma();
        const esc = await p.escalation.findUnique({ where: { id }, include: { conversation: true } });
        if (!esc || esc.managerUserId !== req.user!.userId) throw new AppError('NOT_FOUND', 'Escalation not found');
        if (esc.status !== 'Open') throw new AppError('INVALID_STATE', 'Escalation is already resolved');

        const updated = await p.$transaction(async (tx) => {
          // Only an Open escalation moves: a second resolve sent at once finds none and stops,
          // instead of writing a second "resolved" line into the client's chat.
          const moved = await tx.escalation.updateMany({
            where: { id, status: 'Open' },
            data: { status: 'Resolved', resolvedByUserId: req.user!.userId, resolvedAt: new Date() },
          });
          if (moved.count === 0) throw new AppError('INVALID_STATE', 'Escalation is already resolved');
          const res = await tx.escalation.findUniqueOrThrow({ where: { id } });
          await tx.message.create({
            data: {
              id: uuidv7(),
              conversationId: esc.conversationId,
              senderUserId: null,
              kind: 'System',
              body: note ? `Escalation resolved: ${note}` : 'Escalation resolved by manager',
            },
          });
          return res;
        });

        const [client, escalatedBy] = await Promise.all([
          p.directoryUser.findUnique({ where: { userId: esc.conversation.clientUserId }, select: { fullName: true } }),
          p.directoryUser.findUnique({ where: { userId: esc.escalatedByUserId }, select: { fullName: true } }),
        ]);

        return {
          id: updated.id,
          conversationId: updated.conversationId,
          client: { id: esc.conversation.clientUserId, fullName: client?.fullName ?? 'Client' },
          escalatedBy: { id: esc.escalatedByUserId, fullName: escalatedBy?.fullName ?? 'Agent' },
          reason: updated.reason,
          status: updated.status,
          createdAt: updated.createdAt.toISOString(),
          resolvedAt: updated.resolvedAt?.toISOString() ?? null,
        };
      },
    );

    app.get(
      '/manager/team',
      { preHandler: [app.authenticateUser, allowRoles('Manager')] },
      async (req) => {
        const p = await prisma();
        const agents = await p.directoryUser.findMany({
          where: { role: 'Agent', reportsTo: req.user!.userId, status: 'Active' },
          orderBy: { fullName: 'asc' },
          select: { userId: true, fullName: true, availability: true, maxClients: true },
        });
        const waitingClients = await p.directoryUser.count({ where: { role: 'Client', reportsTo: null, status: 'Active' } });
        return {
          // The dashboard's counts; open chats, estimates and claims were always 0 here.
          agents: await Promise.all(agents.map((a) => teamAgentRow(p, a, req.user!.userId))),
          waitingClients,
        };
      },
    );

    app.post(
      '/clients/:id/reassign',
      // Spec 02 A4: Admin may reassign a client to any active agent; a manager only within the team
      // (B4). Admin never sees chats, so this route reads none (BUG-2026-12-25-1).
      { preHandler: [app.authenticateUser, allowRoles('Manager', 'Admin')] },
      async (req, reply) => {
        const { id: clientId } = IdParams.parse(req.params);
        const { agentId } = ReassignBody.parse(req.body);
        const p = await prisma();

        const client = await p.directoryUser.findUnique({ where: { userId: clientId } });
        if (!client || client.role !== 'Client') throw new AppError('NOT_FOUND', 'Client not found');

        const targetAgent = await p.directoryUser.findUnique({ where: { userId: agentId } });
        if (!targetAgent || targetAgent.role !== 'Agent' || targetAgent.status !== 'Active') {
          throw new AppError('NOT_FOUND', 'Target agent not found');
        }
        if (client.reportsTo === agentId) throw new AppError('VALIDATION', 'The client already has this agent');
        const admin = req.user!.role === 'Admin';
        if (!admin && targetAgent.reportsTo !== req.user!.userId) {
          throw new AppError('FORBIDDEN', 'Cannot reassign to an agent outside your team');
        }
        if (!admin && client.reportsTo) {
          const currentAgent = await p.directoryUser.findUnique({ where: { userId: client.reportsTo } });
          if (currentAgent && currentAgent.reportsTo !== req.user!.userId) {
            throw new AppError('FORBIDDEN', 'Client is not in your team');
          }
        }

        // Auth is the single writer of reports_to (spec 05 C5): it records the move and sends a
        // user.reassigned event. The local projection changes now too, so the old agent loses
        // access at once instead of when the event arrives.
        await setReportsToInAuth(clientId, agentId, authOptions.servicesFetch);
        // An open escalation moves with the client to the new agent's manager now as well.
        const note = await p.$transaction(async (tx) => {
          // Auth often delivers its user.reassigned event before this line runs, and applying it
          // already moved the escalation and wrote the chat line. Then there is nothing to do.
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${clientId}, 31))`;
          const now = await tx.directoryUser.findUnique({ where: { userId: clientId }, select: { reportsTo: true } });
          if (now?.reportsTo === agentId) return null;
          await tx.directoryUser.update({ where: { userId: clientId }, data: { reportsTo: agentId } });
          await rehomeOpenEscalations(tx, clientId);
          return noteNewAgent(tx, clientId, agentId);
        });
        if (note) {
          const [dto] = await messageDtos([note]);
          chatEvents.emit('message', { conversationId: note.conversationId, message: dto!, senderUserId: null });
        }

        return reply.code(204).send();
      },
    );
  };
}

async function setReportsToInAuth(clientId: string, agentId: string, doFetch: typeof fetch = (u, i) => fetch(u, i)): Promise<void> {
  const authUrl = process.env.AUTH_BASE_URL ?? 'http://localhost:4001';
  const tokenRes = await doFetch(`${authUrl}/service/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ clientId: process.env.AUTH_SERVICE_CLIENT_ID ?? 'core-api-auth', clientSecret: process.env.SERVICE_CLIENT_SECRET ?? '' }),
  });
  if (!tokenRes.ok) throw new AppError('INTERNAL', 'Could not reach the account service. Check the core-api-auth service account.');
  const { accessToken } = (await tokenRes.json()) as { accessToken: string };
  const res = await doFetch(`${authUrl}/internal/users/${clientId}/reports-to`, {
    method: 'PUT',
    headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
    body: JSON.stringify({ reportsTo: agentId }),
  });
  if (res.status === 404) throw new AppError('NOT_FOUND', 'Client not found');
  if (res.status === 400) throw new AppError('VALIDATION', 'The new agent cannot take this client');
  if (!res.ok) throw new AppError('INTERNAL', 'The account service could not reassign the client');
}

export default escalationRoutes();
