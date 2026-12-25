import { randomUUID } from 'node:crypto';
import {
  DuplicateEmailError,
  type AccountPatch,
  type AccountUser,
  type AccountsStore,
  type ListFilter,
} from '../../src/modules/accounts/store.js';
import type { MemoryStore } from '../login/memory-store.js';
import type { memorySessionStore } from '../session/memory-session-store.js';

// Accounts store over the login tests' memory store, so login and sessions see the same users.
export function memoryAccountsStore(base: MemoryStore, sessions: ReturnType<typeof memorySessionStore>): AccountsStore {
  const view = (u: MemoryStore['users'][number]): AccountUser => ({
    ...u,
    clientCount: base.users.filter((c) => c.reportsTo?.id === u.id && c.status === 'Active').length,
  });
  const ref = (id: string | null) => {
    const p = id ? base.users.find((u) => u.id === id) : undefined;
    return p ? { id: p.id, fullName: p.fullName } : null;
  };
  const revokeAll = (userId: string, except?: string): void => {
    for (const s of base.sessions) if (s.userId === userId && s.id !== except) sessions.revoked.add(s.id);
  };
  const reportsToOf = (u: MemoryStore['users'][number]): string | undefined => u.reportsTo?.id;
  return {
    async getUser(id) {
      const u = base.users.find((x) => x.id === id);
      return u ? view(u) : null;
    },
    async list(filter: ListFilter, limit, afterId) {
      let rows = base.users.filter((u) => {
        if (filter.role && u.role !== filter.role) return false;
        if (filter.status && u.status !== filter.status) return false;
        if (filter.q && !`${u.fullName} ${u.email}`.toLowerCase().includes(filter.q.toLowerCase())) return false;
        if (filter.teamOf) {
          const parent = base.users.find((p) => p.id === reportsToOf(u));
          if (reportsToOf(u) !== filter.teamOf && parent?.reportsTo?.id !== filter.teamOf) return false;
        }
        return true;
      });
      if (afterId) rows = rows.slice(rows.findIndex((r) => r.id === afterId) + 1);
      const page = rows.slice(0, limit);
      return { items: page.map(view), nextCursor: rows.length > limit ? page[page.length - 1]!.id : null };
    },
    async create(a) {
      if (base.users.some((u) => u.email === a.email)) throw new DuplicateEmailError();
      const u = {
        id: randomUUID(),
        email: a.email,
        passwordHash: a.passwordHash,
        fullName: a.fullName,
        role: a.role,
        status: 'Active' as const,
        mustChangePassword: true,
        reportsTo: ref(a.reportsTo),
        waitingSince: null,
        availability: a.role === 'Agent' ? ('Available' as const) : null,
        // Like the Postgres store: no limit given follows the default (10 here).
        maxClients: a.role === 'Agent' ? (a.maxClients ?? 10) : a.maxClients,
        createdAt: new Date(),
      };
      base.users.push(u);
      return view(u);
    },
    async update(id, patch: AccountPatch) {
      const u = base.users.find((x) => x.id === id);
      if (!u) return null;
      if (patch.fullName !== undefined) u.fullName = patch.fullName;
      if (patch.role !== undefined) u.role = patch.role;
      if (patch.reportsTo !== undefined) u.reportsTo = ref(patch.reportsTo);
      if (patch.status !== undefined) u.status = patch.status;
      if (patch.maxClients !== undefined) u.maxClients = patch.maxClients;
      if (patch.useDefaultLimit) u.maxClients = 10;
      if (patch.availability !== undefined) u.availability = patch.availability;
      if (patch.status === 'Deactivated') revokeAll(id);
      return view(u);
    },
    async setPassword(userId, passwordHash, keepSid) {
      const u = base.users.find((x) => x.id === userId)!;
      u.passwordHash = passwordHash;
      u.mustChangePassword = false;
      revokeAll(userId, keepSid);
    },
  };
}
