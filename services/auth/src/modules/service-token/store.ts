import type { PrismaClient } from '@prisma/client';
import { db } from '../../shared/db.js';

export interface StoredServiceAccount {
  id: string;
  name: string;
  secretHash: string;
  scopes: string[];
  audience: string;
}

export interface ServiceAccountStore {
  findByName(name: string): Promise<StoredServiceAccount | null>;
}

let override: ServiceAccountStore | undefined;
export function setServiceAccountStore(s: ServiceAccountStore | undefined): void {
  override = s;
}

export async function getServiceAccountStore(): Promise<ServiceAccountStore> {
  if (override) return override;
  const p = (await db()) as unknown as PrismaClient;
  return {
    async findByName(name) {
      return p.serviceAccount.findUnique({
        where: { name },
        select: { id: true, name: true, secretHash: true, scopes: true, audience: true },
      });
    },
  };
}
