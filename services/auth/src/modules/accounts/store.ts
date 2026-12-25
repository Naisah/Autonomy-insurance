import type { PrismaClient } from '@prisma/client';
import { db } from '../../shared/db.js';
import { getDefaultMaxClients, lockAssignment, serveQueue } from '../assignment/assign.js';
import { eventsForUpdate, writeUserEvent } from '../directory/outbox.js';
import type { Role, StoredUser } from '../login/store.js';

// A user as the accounts module sees it: the login view plus the agent's client count.
export interface AccountUser extends StoredUser {
  clientCount: number;
}

export interface ListFilter {
  role?: Role;
  status?: 'Active' | 'Deactivated';
  q?: string;
  // Manager view: the manager's agents and those agents' clients.
  teamOf?: string;
}

export interface NewAccount {
  fullName: string;
  email: string;
  passwordHash: string;
  role: 'Manager' | 'Agent';
  reportsTo: string;
  // Agents: null follows the Admin's default limit; a number is the agent's own limit.
  maxClients: number | null;
}

export interface AccountPatch {
  fullName?: string;
  role?: Role;
  reportsTo?: string | null;
  status?: 'Active' | 'Deactivated';
  maxClients?: number | null;
  // With a role change to Agent and no limit given: follow the Admin's default limit.
  useDefaultLimit?: true;
  // Set with a role change to or from Agent, or by the agent (PUT /me/availability).
  availability?: 'Available' | 'Away' | null;
}

export class DuplicateEmailError extends Error {}
export class ConstraintError extends Error {}

export interface AccountsStore {
  getUser(id: string): Promise<AccountUser | null>;
  list(filter: ListFilter, limit: number, afterId: string | null): Promise<{ items: AccountUser[]; nextCursor: string | null }>;
  create(a: NewAccount): Promise<AccountUser>;
  // Deactivating a user also revokes all of their sessions.
  update(id: string, patch: AccountPatch, now: Date): Promise<AccountUser | null>;
  // Stores the new hash, clears must-change-password and revokes every session except keepSid.
  setPassword(userId: string, passwordHash: string, keepSid: string, now: Date): Promise<void>;
}

let override: AccountsStore | undefined;
export function setAccountsStore(s: AccountsStore | undefined): void {
  override = s;
}

type Row = Omit<StoredUser, 'reportsTo'> & {
  reportsTo: string | null;
  parent?: { id: string; fullName: string } | null;
  _count?: { children: number };
};

function toAccount(u: Row): AccountUser {
  const { parent, _count, ...rest } = u;
  return { ...rest, reportsTo: parent ? { id: parent.id, fullName: parent.fullName } : null, clientCount: _count?.children ?? 0 };
}

// Active people only, as assignment counts them: a deactivated client takes no place under the limit.
const include = { parent: { select: { id: true, fullName: true } }, _count: { select: { children: { where: { status: 'Active' } } } } } as const;

function prismaStore(p: PrismaClient): AccountsStore {
  const guard = (err: unknown): never => {
    const code = (err as { code?: string }).code;
    if (code === 'P2002') throw new DuplicateEmailError();
    if (code === 'P2010' || code === 'P2004' || /23514/.test(String((err as Error).message))) throw new ConstraintError();
    throw err;
  };
  return {
    async getUser(id) {
      const u = await p.user.findUnique({ where: { id }, include });
      return u ? toAccount(u as unknown as Row) : null;
    },
    async list(filter, limit, afterId) {
      const where: Record<string, unknown> = {};
      if (filter.role) where.role = filter.role;
      if (filter.status) where.status = filter.status;
      if (filter.q) {
        where.OR = [
          { fullName: { contains: filter.q, mode: 'insensitive' } },
          { email: { contains: filter.q, mode: 'insensitive' } },
        ];
      }
      if (filter.teamOf) {
        where.AND = [{ OR: [{ reportsTo: filter.teamOf }, { parent: { reportsTo: filter.teamOf } }] }];
      }
      const rows = await p.user.findMany({
        where,
        include,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: limit + 1,
        ...(afterId ? { cursor: { id: afterId }, skip: 1 } : {}),
      });
      const page = rows.slice(0, limit);
      return {
        items: page.map((r) => toAccount(r as unknown as Row)),
        nextCursor: rows.length > limit ? page[page.length - 1]!.id : null,
      };
    },
    async create(a) {
      try {
        const u = await p.$transaction(async (tx) => {
          if (a.role === 'Agent') await lockAssignment(tx);
          const created = await tx.user.create({
            data: {
              email: a.email,
              passwordHash: a.passwordHash,
              fullName: a.fullName,
              role: a.role,
              reportsTo: a.reportsTo,
              mustChangePassword: true,
              ...(a.role === 'Agent'
                ? {
                    availability: 'Available' as const,
                    maxClients: a.maxClients ?? (await getDefaultMaxClients(tx)),
                    maxClientsCustom: a.maxClients != null,
                  }
                : {}),
            },
            include,
          });
          await writeUserEvent(tx, 'user.created', created.id);
          // A new agent takes waiting clients (spec 03 section 5.1).
          if (a.role === 'Agent') await serveQueue(tx);
          return tx.user.findUniqueOrThrow({ where: { id: created.id }, include });
        });
        return toAccount(u as unknown as Row);
      } catch (err) {
        return guard(err);
      }
    },
    async update(id, patch, now) {
      try {
        return await p.$transaction(async (tx) => {
          const data: Record<string, unknown> = {};
          if (patch.fullName !== undefined) data.fullName = patch.fullName;
          if (patch.role !== undefined) data.role = patch.role;
          if (patch.reportsTo !== undefined) data.reportsTo = patch.reportsTo;
          if (patch.status !== undefined) data.status = patch.status;
          if (patch.maxClients !== undefined) {
            data.maxClients = patch.maxClients;
            // A limit set by a person is the agent's own; clearing it (role change away) resets.
            data.maxClientsCustom = patch.maxClients !== null;
          }
          if (patch.useDefaultLimit) {
            data.maxClients = await getDefaultMaxClients(tx);
            data.maxClientsCustom = false;
          }
          if (patch.availability !== undefined) data.availability = patch.availability;
          // Changes that can free or add room re-run assignment (spec 03 section 5.1): an agent
          // set Available, reactivated or given a higher limit, a role change, a client moved.
          const requeue =
            patch.status === 'Active' ||
            patch.availability === 'Available' ||
            patch.maxClients !== undefined ||
            patch.role !== undefined ||
            patch.reportsTo !== undefined;
          if (requeue) await lockAssignment(tx);
          const exists = await tx.user.findUnique({ where: { id }, select: { id: true } });
          if (!exists) return null;
          await tx.user.update({ where: { id }, data });
          for (const type of eventsForUpdate(patch)) await writeUserEvent(tx, type, id);
          if (requeue) await serveQueue(tx);
          const u = await tx.user.findUniqueOrThrow({ where: { id }, include });
          if (patch.status === 'Deactivated') {
            await tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: now } });
            await tx.refreshToken.updateMany({ where: { session: { userId: id }, usedAt: null }, data: { usedAt: now } });
          }
          return toAccount(u as unknown as Row);
        });
      } catch (err) {
        return guard(err);
      }
    },
    async setPassword(userId, passwordHash, keepSid, now) {
      await p.$transaction(async (tx) => {
        await tx.user.update({ where: { id: userId }, data: { passwordHash, mustChangePassword: false } });
        await tx.session.updateMany({ where: { userId, id: { not: keepSid }, revokedAt: null }, data: { revokedAt: now } });
        await tx.refreshToken.updateMany({
          where: { session: { userId, id: { not: keepSid } }, usedAt: null },
          data: { usedAt: now },
        });
      });
    },
  };
}

export async function getAccountsStore(): Promise<AccountsStore> {
  if (override) return override;
  return prismaStore((await db()) as unknown as PrismaClient);
}
