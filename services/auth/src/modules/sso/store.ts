import { createHash, randomBytes } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { db } from '../../shared/db.js';
import type { StoredUser } from '../login/store.js';

export const SSO_CODE_TTL_SECONDS = 60;

export const hashSsoCode = (code: string): string => createHash('sha256').update(code).digest('hex');
export const newSsoCode = (): string => randomBytes(32).toString('base64url');
export const pkceChallenge = (verifier: string): string => createHash('sha256').update(verifier).digest('base64url');

export interface CreateCodeInput {
  codeHash: string;
  userId: string;
  parentSid: string;
  codeChallenge: string;
  clientId: string;
  expiresAt: Date;
}

export interface ExchangeInput {
  codeHash: string;
  codeChallenge: string;
  clientId: string;
  refreshHash: string;
  refreshExpiresAt: Date;
  now: Date;
}

export type ExchangeResult =
  | { kind: 'ok'; user: StoredUser; sid: string }
  | { kind: 'invalid' };

export interface SsoStore {
  createCode(input: CreateCodeInput): Promise<void>;
  exchange(input: ExchangeInput): Promise<ExchangeResult>;
}

let override: SsoStore | undefined;
export function setSsoStore(s: SsoStore | undefined): void {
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

function prismaSsoStore(p: PrismaClient): SsoStore {
  return {
    async createCode(input) {
      await p.ssoCode.create({ data: input });
    },
    async exchange(input) {
      return p.$transaction(async (tx): Promise<ExchangeResult> => {
        const row = await tx.ssoCode.findUnique({
          where: { codeHash: input.codeHash },
          include: {
            parentSession: true,
            user: { include: userInclude },
          },
        });
        if (!row) return { kind: 'invalid' };
        if (row.consumedAt || row.expiresAt <= input.now) return { kind: 'invalid' };
        if (row.clientId !== input.clientId || row.codeChallenge !== input.codeChallenge) return { kind: 'invalid' };
        if (row.parentSession.revokedAt || row.user.status !== 'Active' || row.user.role !== 'Client') {
          return { kind: 'invalid' };
        }
        const claimed = await tx.ssoCode.updateMany({
          where: { id: row.id, consumedAt: null },
          data: { consumedAt: input.now },
        });
        if (claimed.count !== 1) return { kind: 'invalid' };

        const session = await tx.session.create({
          data: {
            userId: row.userId,
            parentSid: row.parentSid,
            audience: 'RewardsApi',
            deviceLabel: 'rewards-sso',
          },
        });
        await tx.refreshToken.create({
          data: {
            sessionId: session.id,
            tokenHash: input.refreshHash,
            expiresAt: input.refreshExpiresAt,
          },
        });
        return { kind: 'ok', user: toStored(row.user as unknown as UserRow), sid: session.id };
      });
    },
  };
}

export async function getSsoStore(): Promise<SsoStore> {
  return override ?? prismaSsoStore((await db()) as unknown as PrismaClient);
}
