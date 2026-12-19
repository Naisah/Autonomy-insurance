import type { Prisma } from '@prisma/client';

// Directory outbox (T023, spec 04 auth_events, decision A2). Every user change that core-api's
// directory projection cares about writes one event here, inside the same transaction as the
// change, so a rolled-back change leaves no event behind.

export const DIRECTORY_EVENT_TYPES = [
  'user.created',
  'user.updated',
  'user.deactivated',
  'user.reassigned',
  'agent.availability',
  'client.waiting',
] as const;
export type DirectoryEventType = (typeof DIRECTORY_EVENT_TYPES)[number];

// Snapshot of the directory fields only (contract DirectoryEvent.user): no email, no password.
export interface DirectoryUserSnapshot {
  fullName: string;
  role: 'Admin' | 'Manager' | 'Agent' | 'Client';
  reportsTo: string | null;
  status: 'Active' | 'Deactivated';
  availability: 'Available' | 'Away' | null;
  maxClients: number | null;
}

// Wire shape posted to core-api POST /internal/directory-events.
export interface DirectoryEvent {
  type: DirectoryEventType;
  userId: string;
  version: number;
  occurredAt: string;
  user: DirectoryUserSnapshot;
}

type Tx = Prisma.TransactionClient;

// Writes one event for userId with the user's current snapshot as read inside tx.
// version is the user's change counter: one more than the user's last event. A transaction
// advisory lock on the user id serialises concurrent writers for the same user, so two
// transactions can never hand out the same version.
export async function writeUserEvent(tx: Tx, type: DirectoryEventType, userId: string): Promise<DirectoryEvent> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 23))`;
  const u = await tx.user.findUniqueOrThrow({
    where: { id: userId },
    select: { fullName: true, role: true, reportsTo: true, status: true, availability: true, maxClients: true },
  });
  const rows = await tx.$queryRaw<{ v: number | null }[]>`
    SELECT max(version)::int AS v FROM auth_events WHERE payload->>'userId' = ${userId}`;
  const version = (rows[0]?.v ?? 0) + 1;
  const event: DirectoryEvent = {
    type,
    userId,
    version,
    occurredAt: new Date().toISOString(),
    user: {
      fullName: u.fullName,
      role: u.role,
      reportsTo: u.reportsTo,
      status: u.status,
      availability: u.availability,
      maxClients: u.maxClients,
    },
  };
  await tx.authEvent.create({ data: { type, version, payload: event as unknown as Prisma.InputJsonValue } });
  return event;
}

// Picks the event types for an account update, in the order they are written. A status change
// to Deactivated, a new reports_to and an availability change each have their own type; any
// other directory change (name, role, limit, reactivation) is user.updated.
export function eventsForUpdate(patch: {
  fullName?: unknown;
  role?: unknown;
  reportsTo?: unknown;
  status?: 'Active' | 'Deactivated';
  maxClients?: unknown;
  availability?: unknown;
}): DirectoryEventType[] {
  const out: DirectoryEventType[] = [];
  if (patch.status === 'Deactivated') out.push('user.deactivated');
  if (patch.reportsTo !== undefined) out.push('user.reassigned');
  if (patch.availability !== undefined && patch.role === undefined) out.push('agent.availability');
  const other =
    patch.fullName !== undefined || patch.role !== undefined || patch.maxClients !== undefined || patch.status === 'Active';
  if (other || out.length === 0) out.push('user.updated');
  return out;
}
