import type { PrismaClient } from '@prisma/client';
import type { FastifyPluginAsync } from 'fastify';
import { allowRoles, type Actor } from '../../access/can.js';
import { db } from '../../db.js';
import { AppError } from '../../errors.js';
import authPlugin, { type AuthPluginOptions } from '../../plugins/auth/index.js';
import { ensureConversation, listConversations, unreadCount } from '../chat/service.js';
import { openClaimsOf } from '../claims/service.js';
import { toEstimateDto } from '../estimates/service.js';
import { effectsFor, statusOn, toPolicyClient } from '../policies/service.js';

// GET /dashboard (T039, decision C2): one route, one shape per role. Counts match the lists the
// same role can open. Staff shapes never carry a reward field; the Admin shape carries chat
// counts only, never content.

const OPEN_CLAIMS = ['Submitted', 'UnderReview', 'NeedsInfo'] as const;

async function prisma(): Promise<PrismaClient> {
  return (await db()) as unknown as PrismaClient;
}

async function clientIdsOf(p: PrismaClient, agentIds: string[]): Promise<string[]> {
  if (!agentIds.length) return [];
  const rows = await p.directoryUser.findMany({ where: { role: 'Client', status: 'Active', reportsTo: { in: agentIds } }, select: { userId: true } });
  return rows.map((r) => r.userId);
}

async function waitingClients(p: PrismaClient): Promise<number> {
  return p.directoryUser.count({ where: { role: 'Client', status: 'Active', reportsTo: null } });
}

async function unreadNotifications(p: PrismaClient, userId: string): Promise<number> {
  return p.notification.count({ where: { recipientUserId: userId, readAt: null } });
}

/** Policies with the next premium and reward note, and the latest estimates not yet approved. */
async function clientWork(p: PrismaClient, clientUserId: string) {
  const fx = await effectsFor(p, clientUserId);
  const [rows, estimates] = await Promise.all([
    p.policy.findMany({ where: { clientUserId }, orderBy: { createdAt: 'asc' } }),
    p.estimate.findMany({ where: { clientUserId, status: { not: 'Approved' } }, orderBy: { updatedAt: 'desc' }, take: 3, include: { policy: { select: { id: true } } } }),
  ]);
  const policies = await Promise.all(rows.map((r) => toPolicyClient(p, r, fx)));
  const next = policies
    .map((x) => x.nextPayment)
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => a.effectiveDueDate.localeCompare(b.effectiveDueDate))[0];
  return {
    policies,
    nextPayment: next ?? null,
    draftEstimates: estimates.map(toEstimateDto),
    rewardStatus: rows.length ? statusOn(fx.history, fx.today) : null,
    rewardNote: policies.find((x) => x.rewardNote)?.rewardNote ?? null,
  };
}

async function clientDashboard(me: Actor) {
  const p = await prisma();
  const conv = await ensureConversation(me.userId);
  const agent = me.reportsTo
    ? await p.directoryUser.findUnique({ where: { userId: me.reportsTo }, select: { userId: true, fullName: true, availability: true } })
    : null;
  return {
    role: 'Client' as const,
    agentStatus: agent ? ('Assigned' as const) : ('Waiting' as const),
    agent: agent ? { id: agent.userId, fullName: agent.fullName, availability: agent.availability ?? 'Away' } : null,
    unreadMessages: await unreadCount(conv.id, me.userId),
    // Policies (T038), estimates (T036) and claims (T040) use their modules' client mappers.
    ...(await clientWork(p, me.userId)),
    // Spec 02 F4: open claims on the first screen. This was always empty, so the card said "No open claims".
    openClaims: await openClaimsOf(me.userId),
  };
}

async function agentCounts(p: PrismaClient, agentId: string) {
  const clients = await clientIdsOf(p, [agentId]);
  const [pendingEstimates, openClaims] = clients.length
    ? await Promise.all([
        p.estimate.count({ where: { clientUserId: { in: clients }, status: 'Sent' } }),
        p.claim.count({ where: { clientUserId: { in: clients }, status: { in: [...OPEN_CLAIMS] } } }),
      ])
    : [0, 0];
  return { clientCount: clients.length, pendingEstimates, openClaims };
}

async function agentDashboard(me: Actor) {
  const p = await prisma();
  const row = await p.directoryUser.findUnique({ where: { userId: me.userId }, select: { availability: true, maxClients: true } });
  const counts = await agentCounts(p, me.userId);
  const unread = await listConversations(me, { unreadOnly: true, limit: 100 });
  return {
    role: 'Agent' as const,
    availability: row?.availability ?? 'Away',
    clientCount: counts.clientCount,
    maxClients: row?.maxClients ?? 0,
    unreadConversations: unread.items.length,
    pendingEstimates: counts.pendingEstimates,
    openClaims: counts.openClaims,
  };
}

/** One agent's row for a manager: the same counts on the dashboard and on GET /manager/team. */
export async function teamAgentRow(
  p: PrismaClient,
  a: { userId: string; fullName: string; availability: 'Available' | 'Away' | null; maxClients: number | null },
  managerId: string,
) {
  const counts = await agentCounts(p, a.userId);
  const unread = await listConversations({ userId: a.userId, role: 'Agent', reportsTo: managerId, status: 'Active' }, { unreadOnly: true, limit: 100 });
  return {
    id: a.userId,
    fullName: a.fullName,
    availability: a.availability ?? 'Away',
    clientCount: counts.clientCount,
    maxClients: a.maxClients ?? 0,
    openConversations: unread.items.length,
    pendingEstimates: counts.pendingEstimates,
    openClaims: counts.openClaims,
  };
}

async function managerDashboard(me: Actor) {
  const p = await prisma();
  const agents = await p.directoryUser.findMany({
    where: { role: 'Agent', status: 'Active', reportsTo: me.userId },
    select: { userId: true, fullName: true, availability: true, maxClients: true },
    orderBy: { fullName: 'asc' },
  });
  const team = await Promise.all(agents.map((a) => teamAgentRow(p, a, me.userId)));
  return {
    role: 'Manager' as const,
    agents: team,
    openEscalations: await p.escalation.count({ where: { managerUserId: me.userId, status: 'Open' } }),
    waitingClients: await waitingClients(p),
    unreadNotifications: await unreadNotifications(p, me.userId),
  };
}

function byKey(rows: { _count: { _all: number } }[], key: string): Record<string, number> {
  return Object.fromEntries(rows.map((r) => [String((r as unknown as Record<string, unknown>)[key]), r._count._all]));
}

async function adminDashboard(me: Actor) {
  const p = await prisma();
  const weekAgo = new Date(Date.now() - 7 * 24 * 3600 * 1000);
  const [users, estimates, claims] = await Promise.all([
    p.directoryUser.groupBy({ by: ['role'], where: { status: 'Active' }, _count: { _all: true } }),
    p.estimate.groupBy({ by: ['status'], _count: { _all: true } }),
    p.claim.groupBy({ by: ['status'], _count: { _all: true } }),
  ]);
  return {
    role: 'Admin' as const,
    usersByRole: byKey(users, 'role'),
    waitingClients: await waitingClients(p),
    conversations: await p.conversation.count(),
    messagesLast7Days: await p.message.count({ where: { createdAt: { gte: weekAgo } } }),
    estimatesByStatus: byKey(estimates, 'status'),
    claimsByStatus: byKey(claims, 'status'),
    unreadNotifications: await unreadNotifications(p, me.userId),
  };
}

export function dashboardRoutes(authOptions: AuthPluginOptions = {}): FastifyPluginAsync {
  return async (app) => {
    await app.register(authPlugin, authOptions);
    app.get('/dashboard', { preHandler: [app.authenticateUser, allowRoles('Client', 'Agent', 'Manager', 'Admin')] }, async (req) => {
      const me = req.actor;
      if (!me) throw new AppError('UNAUTHORIZED', 'Sign in again');
      if (me.role === 'Client') return clientDashboard(me);
      if (me.role === 'Agent') return agentDashboard(me);
      if (me.role === 'Manager') return managerDashboard(me);
      return adminDashboard(me);
    });
  };
}

export default dashboardRoutes();
