import type { SessionStore } from '../../src/modules/session/store.js';
import { hashRefreshToken } from '../../src/modules/login/tokens.js';
import type { MemoryStore } from '../login/memory-store.js';

interface Token {
  sid: string;
  hash: string;
  expiresAt: Date;
  used: boolean;
}

// Session store over the login tests' memory store, so both modules see the same users and sessions.
export function memorySessionStore(base: MemoryStore): SessionStore & { revoked: Set<string>; tokens: Token[] } {
  const revoked = new Set<string>();
  const tokens: Token[] = [];
  const known = new Set<string>();
  const sync = (): void => {
    for (const s of base.sessions) {
      if (known.has(s.id)) continue;
      known.add(s.id);
      tokens.push({ sid: s.id, hash: s.refreshTokenHash, expiresAt: s.refreshExpiresAt, used: false });
    }
  };
  const userOf = (sid: string) => {
    const s = base.sessions.find((x) => x.id === sid);
    return s ? { s, user: base.users.find((u) => u.id === s.userId) } : undefined;
  };
  const revokeSid = (sid: string): void => {
    revoked.add(sid);
    for (const t of tokens) if (t.sid === sid) t.used = true;
  };
  return {
    revoked,
    tokens,
    async rotate(oldHash, next, now) {
      sync();
      const t = tokens.find((x) => x.hash === oldHash);
      if (!t) return { kind: 'invalid' };
      if (t.used) {
        revokeSid(t.sid);
        return { kind: 'reuse' };
      }
      const found = userOf(t.sid);
      if (revoked.has(t.sid) || t.expiresAt <= now || !found?.user) return { kind: 'invalid' };
      if (found.user.status !== 'Active') {
        revokeSid(t.sid);
        return { kind: 'invalid' };
      }
      t.used = true;
      tokens.push({ sid: t.sid, hash: next.hash, expiresAt: next.expiresAt, used: false });
      return { kind: 'ok', user: found.user, sid: t.sid, audience: found.s.audience };
    },
    async findActiveSession(sid) {
      sync();
      const found = userOf(sid);
      if (!found?.user || revoked.has(sid) || found.user.status !== 'Active') return null;
      return { user: found.user, audience: found.s.audience };
    },
    async revokeSession(sid) {
      revokeSid(sid);
    },
    async revokeAllForUser(userId) {
      sync();
      for (const s of base.sessions) if (s.userId === userId) revokeSid(s.id);
    },
  };
}

export { hashRefreshToken };
