import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { verifyAccessToken } from '../../src/modules/jwks/keys.js';
import type { StoredUser } from '../../src/modules/login/store.js';
import { signAccessToken } from '../../src/modules/login/tokens.js';
import { setSessionStore, type Audience, type SessionStore } from '../../src/modules/session/store.js';
import { pkceChallenge, setSsoStore, type CreateCodeInput, type ExchangeInput, type ExchangeResult, type SsoStore } from '../../src/modules/sso/store.js';

const clientUser: StoredUser = {
  id: randomUUID(),
  email: 'elena@test.local',
  passwordHash: 'x',
  fullName: 'Elena Rostova',
  role: 'Client',
  status: 'Active',
  mustChangePassword: false,
  reportsTo: null,
  waitingSince: null,
  availability: null,
  maxClients: null,
  createdAt: new Date(),
};

const agentUser: StoredUser = {
  ...clientUser,
  id: randomUUID(),
  email: 'maya@test.local',
  fullName: 'Maya Santos',
  role: 'Agent',
};

class LocalSessionStore implements SessionStore {
  sessions = new Map<string, { user: StoredUser; audience: Audience; parentSid?: string; revoked: boolean }>();

  seed(sid: string, user: StoredUser, audience: Audience, parentSid?: string) {
    this.sessions.set(sid, { user, audience, parentSid, revoked: false });
  }

  async rotate() {
    return { kind: 'invalid' as const };
  }

  async findActiveSession(sid: string) {
    const s = this.sessions.get(sid);
    if (!s || s.revoked || s.user.status !== 'Active') return null;
    return { user: s.user, audience: s.audience };
  }

  async revokeSession(sid: string) {
    for (const [id, s] of this.sessions) {
      if (id === sid || s.parentSid === sid) s.revoked = true;
    }
  }

  async revokeAllForUser(userId: string) {
    for (const s of this.sessions.values()) {
      if (s.user.id === userId) s.revoked = true;
    }
  }
}

class MemorySsoStore implements SsoStore {
  codes = new Map<string, CreateCodeInput & { consumedAt: Date | null }>();
  constructor(private sessions: LocalSessionStore) {}

  async createCode(input: CreateCodeInput): Promise<void> {
    this.codes.set(input.codeHash, { ...input, consumedAt: null });
  }

  async exchange(input: ExchangeInput): Promise<ExchangeResult> {
    const row = this.codes.get(input.codeHash);
    if (!row || row.consumedAt || row.expiresAt <= input.now) return { kind: 'invalid' };
    if (row.clientId !== input.clientId || row.codeChallenge !== input.codeChallenge) return { kind: 'invalid' };
    const parent = await this.sessions.findActiveSession(row.parentSid);
    if (!parent || parent.user.role !== 'Client') return { kind: 'invalid' };
    row.consumedAt = input.now;
    const childSid = randomUUID();
    this.sessions.seed(childSid, parent.user, 'RewardsApi', row.parentSid);
    return { kind: 'ok', user: parent.user, sid: childSid };
  }
}

describe('SSO (T024b)', () => {
  let sessions: LocalSessionStore;
  let sso: MemorySsoStore;
  const parentSid = randomUUID();
  const agentSid = randomUUID();

  beforeEach(() => {
    sessions = new LocalSessionStore();
    sessions.seed(parentSid, clientUser, 'CoreApi');
    sessions.seed(agentSid, agentUser, 'CoreApi');
    sso = new MemorySsoStore(sessions);
    setSessionStore(sessions);
    setSsoStore(sso);
  });

  afterEach(() => {
    setSessionStore(undefined);
    setSsoStore(undefined);
  });

  it('issues a single-use 60s code for Client, exchanges with PKCE for rewards-api tokens, and revokes on parent logout', async () => {
    const app = await buildApp();
    const verifier = 'a'.repeat(43);
    const challenge = pkceChallenge(verifier);
    const clientToken = signAccessToken({ sub: clientUser.id, role: 'Client', sid: parentSid, aud: 'core-api' });

    const authRes = await app.inject({
      method: 'POST',
      url: '/sso/authorize',
      headers: { authorization: `Bearer ${clientToken}` },
      payload: { clientId: 'rewards', codeChallenge: challenge, codeChallengeMethod: 'S256' },
    });
    expect(authRes.statusCode).toBe(200);
    const { code, expiresInSeconds } = authRes.json();
    expect(expiresInSeconds).toBe(60);

    // Wrong verifier fails
    const badRes = await app.inject({
      method: 'POST',
      url: '/sso/token',
      payload: { code, codeVerifier: 'b'.repeat(43), clientId: 'rewards' },
    });
    expect(badRes.statusCode).toBe(401);

    // Valid verifier succeeds
    const tokRes = await app.inject({
      method: 'POST',
      url: '/sso/token',
      payload: { code, codeVerifier: verifier, clientId: 'rewards' },
    });
    expect(tokRes.statusCode).toBe(200);
    const tok = tokRes.json();
    expect(tok.refreshToken).toBeTruthy();
    const claims = verifyAccessToken(tok.accessToken)!;
    expect(claims.aud).toBe('rewards-api');
    expect(claims.sub).toBe(clientUser.id);
    expect(claims.role).toBe('Client');

    // Single-use: second exchange fails
    const reuseRes = await app.inject({
      method: 'POST',
      url: '/sso/token',
      payload: { code, codeVerifier: verifier, clientId: 'rewards' },
    });
    expect(reuseRes.statusCode).toBe(401);

    // Parent logout revokes child Rewards session
    const logoutRes = await app.inject({
      method: 'POST',
      url: '/auth/logout',
      headers: { authorization: `Bearer ${clientToken}` },
    });
    expect(logoutRes.statusCode).toBe(204);
    expect(await sessions.findActiveSession(claims.sid)).toBeNull();
  });

  it('rejects non-Client roles on /sso/authorize with 403', async () => {
    const app = await buildApp();
    const agentToken = signAccessToken({ sub: agentUser.id, role: 'Agent', sid: agentSid, aud: 'core-api' });
    const res = await app.inject({
      method: 'POST',
      url: '/sso/authorize',
      headers: { authorization: `Bearer ${agentToken}` },
      payload: { clientId: 'rewards', codeChallenge: pkceChallenge('a'.repeat(43)), codeChallengeMethod: 'S256' },
    });
    expect(res.statusCode).toBe(403);
  });
});
