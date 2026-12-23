import type { Prisma } from '@prisma/client';
import { writeUserEvent } from '../directory/outbox.js';

// Agent assignment and the waiting queue (T026, spec 03 section 5.1, decisions A7, M1, K7).
// Auth is the single writer of reports_to. Every assignment runs inside the caller's transaction
// and under one transaction-level advisory lock, so two registrations (or a registration and a
// queue run) count an agent's clients one after the other and can never overfill the agent.

type Tx = Prisma.TransactionClient;

// Spec 04: an agent without its own limit uses the Admin's default (auth_settings 'assignment',
// 10 until changed). DEFAULT_MAX_CLIENTS is only the fallback when that row is missing.
export const DEFAULT_MAX_CLIENTS = 10;
const LOCK_KEY = 7_202_601; // any fixed bigint; shared by every assignment path

export async function lockAssignment(tx: Tx): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK_KEY}::bigint)`;
}

// The Active, Available agent with room and the fewest Active clients; ties go to the oldest
// account. Returns null when nobody qualifies. Call with the lock held.
export async function pickAgent(tx: Tx): Promise<string | null> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT a.id
    FROM users a
    LEFT JOIN users c ON c.reports_to = a.id AND c.role = 'Client' AND c.status = 'Active'
    WHERE a.role = 'Agent' AND a.status = 'Active' AND a.availability = 'Available'
    GROUP BY a.id, a.max_clients, a.created_at
    HAVING count(c.id) < coalesce(
      a.max_clients,
      (SELECT (value->>'defaultMaxClients')::int FROM auth_settings WHERE key = 'assignment'),
      ${DEFAULT_MAX_CLIENTS})
    ORDER BY count(c.id) ASC, a.created_at ASC, a.id ASC
    LIMIT 1`;
  return rows[0]?.id ?? null;
}

// Registration hook (replaces the T020 stub): takes the lock and picks an agent for the new
// client. The register store then sets reports_to or waiting_since in the same transaction.
// Without a transaction (the in-memory test stores) nobody qualifies and the client waits.
export async function assignNewClient(_clientId: string, tx?: Tx): Promise<string | null> {
  if (!tx) return null;
  await lockAssignment(tx);
  return pickAgent(tx);
}

// The default limit as auth applies it.
export async function getDefaultMaxClients(tx: Tx): Promise<number> {
  const row = await tx.authSetting.findUnique({ where: { key: 'assignment' } });
  const n = (row?.value as { defaultMaxClients?: unknown } | undefined)?.defaultMaxClients;
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 ? n : DEFAULT_MAX_CLIENTS;
}

// Admin changes the default (spec 02 F3): every agent that follows it gets the new limit, with a
// user.updated event so core-api's directory shows it, and the queue runs so a raised limit takes
// waiting clients at once. A lowered limit never moves clients away: the agent just gets no new
// ones until below it. Agents with their own limit keep it.
export async function setDefaultMaxClients(tx: Tx, n: number): Promise<{ defaultMaxClients: number; agentsUpdated: number; served: number }> {
  await lockAssignment(tx);
  await tx.authSetting.upsert({
    where: { key: 'assignment' },
    update: { value: { defaultMaxClients: n } },
    create: { key: 'assignment', value: { defaultMaxClients: n } },
  });
  const followers = await tx.user.findMany({
    where: { role: 'Agent', maxClientsCustom: false, NOT: { maxClients: n } },
    select: { id: true },
  });
  for (const a of followers) {
    await tx.user.update({ where: { id: a.id }, data: { maxClients: n } });
    await writeUserEvent(tx, 'user.updated', a.id);
  }
  const served = await serveQueue(tx);
  return { defaultMaxClients: n, agentsUpdated: followers.length, served: served.length };
}

// Serves the waiting queue oldest first while an agent has room. Each served client gets
// reports_to set, waiting_since cleared and a user.reassigned event. Returns the served ids.
// Run on: agent set Available, agent created or reactivated, limit raised, client moved away.
export async function serveQueue(tx: Tx): Promise<string[]> {
  await lockAssignment(tx);
  const served: string[] = [];
  for (;;) {
    const next = await tx.user.findFirst({
      where: { role: 'Client', status: 'Active', reportsTo: null, waitingSince: { not: null } },
      orderBy: [{ waitingSince: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true },
    });
    if (!next) return served;
    const agentId = await pickAgent(tx);
    if (!agentId) return served;
    await tx.user.update({ where: { id: next.id }, data: { reportsTo: agentId, waitingSince: null } });
    await writeUserEvent(tx, 'user.reassigned', next.id);
    served.push(next.id);
  }
}
