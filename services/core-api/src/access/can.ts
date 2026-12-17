import type { PrismaClient } from '@prisma/client';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { db } from '../db.js';
import { AppError } from '../errors.js';

// The one authorization module for core-api (T032, spec 03 section 5, decisions A2 and A5).
// Every route calls it; routes never hand-write role checks. Order of checks:
//   1. token valid (auth plugin, 401)  2. role allowed for the endpoint (403)
//   3. ownership or hierarchy allows this record (403, or 404 where existence would leak).
// Hierarchy comes from the directory projection (reports_to), never from the client.

export type Role = 'Client' | 'Agent' | 'Manager' | 'Admin';
export const ROLES: readonly Role[] = ['Client', 'Agent', 'Manager', 'Admin'];

export interface DirectoryEntry {
  userId: string;
  role: Role;
  reportsTo: string | null;
  status: 'Active' | 'Deactivated';
}

export interface DirectoryLookup {
  get(userId: string): Promise<DirectoryEntry | null>;
}

let override: DirectoryLookup | undefined;
export function setDirectoryLookup(l: DirectoryLookup | undefined): void {
  override = l;
}

export async function getDirectoryLookup(): Promise<DirectoryLookup> {
  if (override) return override;
  const p = (await db()) as unknown as PrismaClient;
  return {
    async get(userId) {
      return p.directoryUser.findUnique({
        where: { userId },
        select: { userId: true, role: true, reportsTo: true, status: true },
      });
    },
  };
}

// The caller as the projection knows them right now (live role and status, spec 03 section 4).
export type Actor = DirectoryEntry;

// What is being touched:
// - client: a record owned by a client (their profile, conversation, estimates, policies, claims)
// - staff: an agent's or manager's account
export type Resource = { kind: 'client'; clientId: string } | { kind: 'staff'; userId: string };

// read and write follow the hierarchy. chat is message content: client and current agent only,
// plus the agent's manager while an escalation is Open; never the Admin (spec 02 A2).
export type Action = 'read' | 'write' | 'chat';

export interface Context {
  openEscalation?: boolean;
}

export type Decision = 'allow' | 'forbidden' | 'not_found';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Decides one access. A record outside the caller's reach is reported as not_found (A5: we do
// not reveal that another user's record exists); a known record type the role may never touch,
// such as chat for the Admin, is forbidden.
export async function can(actor: Actor, action: Action, resource: Resource, ctx: Context = {}, lookup?: DirectoryLookup): Promise<Decision> {
  if (actor.status !== 'Active') return 'forbidden';
  const dir = lookup ?? (await getDirectoryLookup());
  const targetId = resource.kind === 'client' ? resource.clientId : resource.userId;
  if (!UUID.test(targetId)) return 'not_found';

  if (resource.kind === 'client') {
    if (actor.role === 'Client') return targetId === actor.userId ? 'allow' : 'not_found';
    const client = await dir.get(targetId);
    if (!client || client.role !== 'Client') return 'not_found';
    if (actor.role === 'Admin') return action === 'chat' ? 'forbidden' : 'allow';
    if (actor.role === 'Agent') return client.reportsTo === actor.userId ? 'allow' : 'not_found';
    // Manager: the client's agent must report to this manager.
    const agent = client.reportsTo ? await dir.get(client.reportsTo) : null;
    if (!agent || agent.reportsTo !== actor.userId) return 'not_found';
    if (action === 'chat') return ctx.openEscalation ? 'allow' : 'forbidden';
    return 'allow';
  }

  // Staff accounts.
  if (action === 'chat') return 'forbidden';
  if (actor.role === 'Client') return 'not_found';
  if (targetId === actor.userId) return 'allow';
  const staff = await dir.get(targetId);
  if (!staff || staff.role === 'Client') return 'not_found';
  if (actor.role === 'Admin') return 'allow';
  if (actor.role === 'Manager') return staff.role === 'Agent' && staff.reportsTo === actor.userId ? 'allow' : 'not_found';
  return 'not_found';
}

// Throws the matching error for a decision.
export function enforce(decision: Decision): void {
  if (decision === 'forbidden') throw new AppError('FORBIDDEN', "You don't have access to this");
  if (decision === 'not_found') throw new AppError('NOT_FOUND', 'Not found');
}

declare module 'fastify' {
  interface FastifyRequest {
    actor?: Actor;
  }
}

// preHandler for user routes, after app.authenticateUser: loads the live caller from the
// projection (unknown or deactivated user: 401) and checks the role against the endpoint's
// x-roles (403). Use it as `preHandler: [app.authenticateUser, allowRoles('Client')]`.
export function allowRoles(...roles: Role[]) {
  return async (req: FastifyRequest, _reply: FastifyReply): Promise<void> => {
    if (!req.user) throw new AppError('UNAUTHORIZED', 'Sign in again');
    const me = await (await getDirectoryLookup()).get(req.user.userId);
    if (!me || me.status !== 'Active') throw new AppError('UNAUTHORIZED', 'Sign in again');
    if (!roles.includes(me.role)) throw new AppError('FORBIDDEN', "You don't have access to this");
    req.actor = me;
  };
}

// Convenience for handlers: decide and throw in one call.
export async function assertCan(req: FastifyRequest, action: Action, resource: Resource, ctx: Context = {}): Promise<void> {
  if (!req.actor) throw new AppError('UNAUTHORIZED', 'Sign in again');
  enforce(await can(req.actor, action, resource, ctx));
}
