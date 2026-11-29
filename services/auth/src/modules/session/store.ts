import type { PrismaClient } from '@prisma/client';
import { db } from '../../shared/db.js';
import type { StoredUser } from '../login/store.js';

export type Audience = 'CoreApi' | 'RewardsApi';

export type RotateResult =
  | { kind: 'ok'; user: StoredUser; sid: string; audience: Audience }
  | { kind: 'invalid' }
  | { kind: 'reuse' };

export interface ActiveSession {
  user: StoredUser;
  audience: Audience;
}

export interface SessionStore {
  // Atomically swaps an unused refresh token for a new one. A token that was already used
  // revokes its whole session (replay protection) and returns 'reuse'.
  rotate(oldHash: string, next: { hash: string; expiresAt: Date }, now: Date): Promise<RotateResult>;
  // The session when it exists, is not revoked and its user is Active; otherwise null.
  findActiveSession(sid: string): Promise<ActiveSession | null>;
  // Revokes the session, its refresh tokens and its SSO child sessions.
  revokeSession(sid: string, now: Date): Promise<void>;
  // Revokes every session and refresh token of the user.
  revokeAllForUser(userId: string, now: Date): Promise<void>;
}

let override: SessionStore | undefined;
export function setSessionStore(s: SessionStore | undefined): void {
  override = s;
}

type UserRow = Omit<StoredUser, 'reportsTo'> & {
  reportsTo: string | null;
  parent?: { id: string; fullName: string } | null;
};

function toStored(u: UserRow): StoredUser {
  const { parent, ...rest } = u;
  return { ...rest, reportsTo: parent ? { id: parent.id, fullName: parent.fullName } : null };
}

const userInclude = { parent: { select: { id: true, fullName: true } } } as const;

type Client = Pick<PrismaClient, 'session' | 'refreshToken'>;

async function revokeTree(c: Client, sid: string, now: Date): Promise<void> {
  const rows = await c.session.findMany({ where: { OR: [{ id: sid }, { parentSid: sid }] }, select: { id: true } });
  const ids = rows.map((r) => r.id);
  await c.session.updateMany({ where: { id: { in: ids }, revokedAt: null }, data: { revokedAt: now } });
  await c.refreshToken.updateMany({ where: { sessionId: { in: ids }, usedAt: null }, data: { usedAt: now } });
}

function prismaSessionStore(p: PrismaClient): SessionStore {
  return {
    async rotate(oldHash, next, now) {
      return p.$transaction(async (tx): Promise<RotateResult> => {
        const rt = await tx.refreshToken.findUnique({
          where: { tokenHash: oldHash },
          include: { session: { include: { user: { include: userInclude } } } },
        });
        if (!rt) return { kind: 'invalid' };
        const session = rt.session;
        if (rt.usedAt) {
          await revokeTree(tx, session.id, now);
          return { kind: 'reuse' };
        }
        if (session.revokedAt || rt.expiresAt <= now) return { kind: 'invalid' };
        if (session.user.status !== 'Active') {
          await revokeTree(tx, session.id, now);
          return { kind: 'invalid' };
        }
        const claimed = await tx.refreshToken.updateMany({ where: { id: rt.id, usedAt: null }, data: { usedAt: now } });
        if (claimed.count !== 1) {
          await revokeTree(tx, session.id, now); // lost a race with another use of the same token
          return { kind: 'reuse' };
        }
        await tx.refreshToken.create({ data: { sessionId: session.id, tokenHash: next.hash, expiresAt: next.expiresAt } });
        return {
          kind: 'ok',
          user: toStored(session.user as unknown as UserRow),
          sid: session.id,
          audience: session.audience as Audience,
        };
      });
    },
    async findActiveSession(sid) {
      const s = await p.session.findUnique({ where: { id: sid }, include: { user: { include: userInclude } } });
      if (!s || s.revokedAt || s.user.status !== 'Active') return null;
      return { user: toStored(s.user as unknown as UserRow), audience: s.audience as Audience };
    },
    async revokeSession(sid, now) {
      await p.$transaction(async (tx) => revokeTree(tx, sid, now));
    },
    async revokeAllForUser(userId, now) {
      await p.$transaction(async (tx) => {
        await tx.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } });
        await tx.refreshToken.updateMany({ where: { session: { userId }, usedAt: null }, data: { usedAt: now } });
      });
    },
  };
}

export async function getSessionStore(): Promise<SessionStore> {
  if (override) return override;
  return prismaSessionStore((await db()) as unknown as PrismaClient);
}
