import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { setAccountsStore } from '../../src/modules/accounts/store.js';
import { hashPassword } from '../../src/modules/login/password.js';
import { setStore, type Role, type StoredUser } from '../../src/modules/login/store.js';
import { signServiceToken } from '../../src/modules/service-token/token.js';
import { setSessionStore } from '../../src/modules/session/store.js';
import { memoryStore, type MemoryStore } from '../login/memory-store.js';
import { memorySessionStore } from '../session/memory-session-store.js';
import { memoryAccountsStore } from './memory-accounts-store.js';

const PW = 'Passw0rdOk';

describe('accounts: /users and change-password', () => {
  let app: FastifyInstance;
  let store: MemoryStore;
  let hash: string;

  const seed = (role: Role, name: string, reportsTo: StoredUser | null, extra: Partial<StoredUser> = {}): StoredUser => {
    const u: StoredUser = {
      id: randomUUID(),
      email: `${name.toLowerCase().replace(/ /g, '.')}@example.com`,
      passwordHash: hash,
      fullName: name,
      role,
      status: 'Active',
      mustChangePassword: false,
      reportsTo: reportsTo ? { id: reportsTo.id, fullName: reportsTo.fullName } : null,
      waitingSince: null,
      availability: role === 'Agent' ? 'Available' : null,
      maxClients: role === 'Agent' ? 10 : null,
      createdAt: new Date(),
      ...extra,
    };
    store.users.push(u);
    return u;
  };

  let admin: StoredUser, mgr: StoredUser, otherMgr: StoredUser, agent: StoredUser, otherAgent: StoredUser, client: StoredUser;

  const signIn = async (u: StoredUser, password = PW) => {
    const res = await app.inject({ method: 'POST', url: '/auth/login', payload: { email: u.email, password, client: 'mobile' } });
    return res;
  };
  const token = async (u: StoredUser): Promise<{ authorization: string }> => {
    const res = await signIn(u);
    expect(res.statusCode).toBe(200);
    return { authorization: `Bearer ${res.json().accessToken}` };
  };
  const newStaff = { fullName: 'Nina Park', email: 'nina@example.com', role: 'Agent', temporaryPassword: 'TempPass12' };

  beforeEach(async () => {
    hash = await hashPassword(PW);
    store = memoryStore();
    const sessions = memorySessionStore(store);
    setStore(store);
    setSessionStore(sessions);
    setAccountsStore(memoryAccountsStore(store, sessions));
    app = await buildApp();
    admin = seed('Admin', 'Ada Admin', null);
    mgr = seed('Manager', 'Mia Manager', admin);
    otherMgr = seed('Manager', 'Omar Manager', admin);
    agent = seed('Agent', 'Al Agent', mgr);
    otherAgent = seed('Agent', 'Olga Agent', otherMgr);
    client = seed('Client', 'Cy Client', agent);
  });
  afterEach(() => {
    setStore(undefined);
    setSessionStore(undefined);
    setAccountsStore(undefined);
  });

  describe('POST /users', () => {
    it('lets an Admin create an Agent with a temporary password and must-change flag', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/users',
        headers: await token(admin),
        payload: { ...newStaff, reportsTo: mgr.id },
      });
      expect(res.statusCode).toBe(201);
      const body = res.json();
      expect(body).toMatchObject({ email: 'nina@example.com', role: 'Agent', status: 'Active', availability: 'Available', maxClients: 10 });
      expect(body.reportsTo).toEqual({ id: mgr.id, fullName: mgr.fullName });
      expect(JSON.stringify(body)).not.toMatch(/passwordHash|argon2|TempPass12/);
      const stored = store.users.find((u) => u.email === 'nina@example.com')!;
      expect(stored.mustChangePassword).toBe(true);
      expect(stored.passwordHash).toMatch(/^\$argon2id\$/);
    });

    it('creates a Manager under the calling Admin', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/users',
        headers: await token(admin),
        payload: { ...newStaff, role: 'Manager' },
      });
      expect(res.statusCode).toBe(201);
      expect(res.json().reportsTo.id).toBe(admin.id);
    });

    it.each([
      ['Manager', () => mgr],
      ['Agent', () => agent],
      ['Client', () => client],
    ])('returns 403 for a %s', async (_name, who) => {
      const res = await app.inject({
        method: 'POST',
        url: '/users',
        headers: await token(who()),
        payload: { ...newStaff, reportsTo: mgr.id },
      });
      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe('FORBIDDEN');
      expect(store.users.some((u) => u.email === newStaff.email)).toBe(false);
    });

    it('returns 401 without a token', async () => {
      const res = await app.inject({ method: 'POST', url: '/users', payload: newStaff });
      expect(res.statusCode).toBe(401);
    });

    it('rejects an Agent without a Manager', async () => {
      const res = await app.inject({ method: 'POST', url: '/users', headers: await token(admin), payload: newStaff });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('VALIDATION');
      expect(res.json().error.fields.reportsTo).toMatch(/Manager/);
      expect(store.users.some((u) => u.email === newStaff.email)).toBe(false);
    });

    it('rejects an Agent whose parent is not a Manager', async () => {
      for (const parent of [agent, admin, client]) {
        const res = await app.inject({
          method: 'POST',
          url: '/users',
          headers: await token(admin),
          payload: { ...newStaff, reportsTo: parent.id },
        });
        expect(res.statusCode).toBe(400);
      }
      const unknown = await app.inject({
        method: 'POST',
        url: '/users',
        headers: await token(admin),
        payload: { ...newStaff, reportsTo: randomUUID() },
      });
      expect(unknown.statusCode).toBe(400);
    });

    it('rejects a weak temporary password, a duplicate email and role Admin', async () => {
      const h = await token(admin);
      const weak = await app.inject({ method: 'POST', url: '/users', headers: h, payload: { ...newStaff, reportsTo: mgr.id, temporaryPassword: 'abcdefgh' } });
      expect(weak.statusCode).toBe(400);
      const dup = await app.inject({ method: 'POST', url: '/users', headers: h, payload: { ...newStaff, reportsTo: mgr.id, email: agent.email.toUpperCase() } });
      expect(dup.statusCode).toBe(409);
      const adminRole = await app.inject({ method: 'POST', url: '/users', headers: h, payload: { ...newStaff, role: 'Admin' } });
      expect(adminRole.statusCode).toBe(400);
    });
  });

  describe('must change password', () => {
    it('blocks /users routes until the password is changed, then opens them', async () => {
      const created = await app.inject({
        method: 'POST',
        url: '/users',
        headers: await token(admin),
        payload: { ...newStaff, role: 'Manager' },
      });
      expect(created.statusCode).toBe(201);
      const login = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email: newStaff.email, password: newStaff.temporaryPassword, client: 'mobile' },
      });
      expect(login.statusCode).toBe(200);
      expect(login.json().user.mustChangePassword).toBe(true);
      const headers = { authorization: `Bearer ${login.json().accessToken}` };

      const blocked = await app.inject({ method: 'GET', url: '/users', headers });
      expect(blocked.statusCode).toBe(403);
      expect(blocked.json().error.fields.mustChangePassword).toBeDefined();

      const change = await app.inject({
        method: 'POST',
        url: '/auth/change-password',
        headers,
        payload: { currentPassword: newStaff.temporaryPassword, newPassword: 'BrandNew123' },
      });
      expect(change.statusCode).toBe(204);

      const open = await app.inject({ method: 'GET', url: '/users', headers });
      expect(open.statusCode).toBe(200);
      expect(store.users.find((u) => u.email === newStaff.email)!.mustChangePassword).toBe(false);
      expect((await app.inject({ method: 'POST', url: '/auth/login', payload: { email: newStaff.email, password: 'BrandNew123' } })).statusCode).toBe(200);
      expect((await app.inject({ method: 'POST', url: '/auth/login', payload: { email: newStaff.email, password: newStaff.temporaryPassword } })).statusCode).toBe(401);
    });
  });

  describe('POST /auth/change-password', () => {
    it('rejects a wrong current password, a weak new one and the same one', async () => {
      const headers = await token(client);
      const post = (payload: object) => app.inject({ method: 'POST', url: '/auth/change-password', headers, payload });
      expect((await post({ currentPassword: 'Nope12345', newPassword: 'BrandNew123' })).statusCode).toBe(400);
      expect((await post({ currentPassword: PW, newPassword: 'onlyletters' })).statusCode).toBe(400);
      expect((await post({ currentPassword: PW, newPassword: PW })).statusCode).toBe(400);
      expect((await app.inject({ method: 'POST', url: '/auth/change-password', payload: {} })).statusCode).toBe(401);
    });

    it('revokes the other sessions and keeps the current one', async () => {
      const current = await token(client);
      const other = await token(client);
      const res = await app.inject({
        method: 'POST',
        url: '/auth/change-password',
        headers: current,
        payload: { currentPassword: PW, newPassword: 'BrandNew123' },
      });
      expect(res.statusCode).toBe(204);
      expect((await app.inject({ method: 'GET', url: '/auth/me', headers: current })).statusCode).toBe(200);
      expect((await app.inject({ method: 'GET', url: '/auth/me', headers: other })).statusCode).toBe(401);
    });
  });

  describe('deactivation', () => {
    it('stops a deactivated user logging in and kills their sessions', async () => {
      // Olga has no clients, so she can be deactivated.
      const headers = await token(otherAgent);
      const res = await app.inject({
        method: 'PATCH',
        url: `/users/${otherAgent.id}`,
        headers: await token(admin),
        payload: { status: 'Deactivated' },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().status).toBe('Deactivated');
      const login = await signIn(otherAgent);
      expect(login.statusCode).toBe(401);
      expect(login.json().error.message).toBe('Email or password is incorrect');
      expect((await app.inject({ method: 'GET', url: '/auth/me', headers })).statusCode).toBe(401);
    });

    it('rejects a correct-password login on POST /auth/login for a user deactivated in the store', async () => {
      store.users.find((u) => u.id === otherAgent.id)!.status = 'Deactivated';
      const login = await signIn(otherAgent, PW);
      expect(login.statusCode).toBe(401);
      expect(login.json().accessToken).toBeUndefined();
    });

    it('refuses to deactivate an agent who still has clients, or a manager who still has agents', async () => {
      const h = await token(admin);
      const a = await app.inject({ method: 'PATCH', url: `/users/${agent.id}`, headers: h, payload: { status: 'Deactivated' } });
      expect(a.statusCode).toBe(409);
      expect(a.json().error.message).toBe("Move Al Agent's clients to another agent before deactivating them");
      const m = await app.inject({ method: 'PATCH', url: `/users/${mgr.id}`, headers: h, payload: { status: 'Deactivated' } });
      expect(m.statusCode).toBe(409);
      expect(m.json().error.message).toBe("Move Mia Manager's agents to another manager before deactivating them");
      expect(store.users.find((u) => u.id === agent.id)!.status).toBe('Active');
      expect(store.users.find((u) => u.id === mgr.id)!.status).toBe('Active');
    });

    it('lets an agent whose only clients are deactivated be deactivated, and reactivates in order', async () => {
      const h = await token(admin);
      const patch = (u: StoredUser, status: string) => app.inject({ method: 'PATCH', url: `/users/${u.id}`, headers: h, payload: { status } });
      expect((await patch(client, 'Deactivated')).statusCode).toBe(200);
      expect((await patch(agent, 'Deactivated')).statusCode).toBe(200);
      const early = await patch(client, 'Active');
      expect(early.statusCode).toBe(409);
      expect(early.json().error.message).toBe('Cy Client reports to Al Agent, who is deactivated. Reactivate Al Agent first');
      expect((await patch(agent, 'Active')).statusCode).toBe(200);
      expect((await patch(client, 'Active')).statusCode).toBe(200);
    });

    it('does not let an Admin deactivate themselves', async () => {
      const res = await app.inject({ method: 'PATCH', url: `/users/${admin.id}`, headers: await token(admin), payload: { status: 'Deactivated' } });
      expect(res.statusCode).toBe(409);
    });
  });

  describe('GET /users', () => {
    it('gives an Admin everyone and supports filters and paging', async () => {
      const h = await token(admin);
      const all = await app.inject({ method: 'GET', url: '/users', headers: h });
      expect(all.statusCode).toBe(200);
      expect(all.json().items).toHaveLength(6);
      const agents = await app.inject({ method: 'GET', url: '/users?role=Agent', headers: h });
      expect(agents.json().items.map((u: { role: string }) => u.role)).toEqual(['Agent', 'Agent']);
      expect(agents.json().items[0].clientCount).toBe(1);
      const q = await app.inject({ method: 'GET', url: '/users?q=olga', headers: h });
      expect(q.json().items).toHaveLength(1);
      const p1 = (await app.inject({ method: 'GET', url: '/users?limit=4', headers: h })).json();
      expect(p1.items).toHaveLength(4);
      const p2 = (await app.inject({ method: 'GET', url: `/users?limit=4&cursor=${p1.nextCursor}`, headers: h })).json();
      expect(p2.items).toHaveLength(2);
      expect(p2.nextCursor).toBeNull();
      expect((await app.inject({ method: 'GET', url: '/users?limit=500', headers: h })).statusCode).toBe(400);
    });

    it('shows a Manager only their own agents and those agents’ clients', async () => {
      const res = await app.inject({ method: 'GET', url: '/users', headers: await token(mgr) });
      expect(res.statusCode).toBe(200);
      const ids = res.json().items.map((u: { id: string }) => u.id).sort();
      expect(ids).toEqual([agent.id, client.id].sort());
      expect(JSON.stringify(res.json())).not.toMatch(/passwordHash|reward|payout/i);
    });

    it('returns 403 for an Agent and a Client', async () => {
      expect((await app.inject({ method: 'GET', url: '/users', headers: await token(agent) })).statusCode).toBe(403);
      expect((await app.inject({ method: 'GET', url: '/users', headers: await token(client) })).statusCode).toBe(403);
    });

    it('GET /users/:id hides other teams from a Manager', async () => {
      const h = await token(mgr);
      expect((await app.inject({ method: 'GET', url: `/users/${agent.id}`, headers: h })).statusCode).toBe(200);
      expect((await app.inject({ method: 'GET', url: `/users/${otherAgent.id}`, headers: h })).statusCode).toBe(404);
      expect((await app.inject({ method: 'GET', url: '/users/not-a-uuid', headers: h })).statusCode).toBe(400);
    });
  });

  describe('PATCH /users/:id', () => {
    it('lets an Admin rename, move an Agent to another Manager and set the limit', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/users/${agent.id}`,
        headers: await token(admin),
        payload: { fullName: 'Alan Agent', reportsTo: otherMgr.id, maxClients: 5 },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ fullName: 'Alan Agent', maxClients: 5 });
      expect(res.json().reportsTo.id).toBe(otherMgr.id);
    });

    it('rejects moving an Agent to a non-Manager or clearing the Manager', async () => {
      const h = await token(admin);
      const toAgent = await app.inject({ method: 'PATCH', url: `/users/${agent.id}`, headers: h, payload: { reportsTo: otherAgent.id } });
      expect(toAgent.statusCode).toBe(400);
      const clear = await app.inject({ method: 'PATCH', url: `/users/${agent.id}`, headers: h, payload: { reportsTo: null } });
      expect(clear.statusCode).toBe(400);
      expect(store.users.find((u) => u.id === agent.id)!.reportsTo!.id).toBe(mgr.id);
    });

    it('switches Manager to Agent only with a Manager parent', async () => {
      const h = await token(admin);
      const noParent = await app.inject({ method: 'PATCH', url: `/users/${otherMgr.id}`, headers: h, payload: { role: 'Agent' } });
      expect(noParent.statusCode).toBe(400);
      const ok = await app.inject({ method: 'PATCH', url: `/users/${otherMgr.id}`, headers: h, payload: { role: 'Agent', reportsTo: mgr.id } });
      expect(ok.statusCode).toBe(200);
      expect(ok.json()).toMatchObject({ role: 'Agent', availability: 'Available', maxClients: 10 });
    });

    it('rejects role changes on Clients and Admins, and an empty body', async () => {
      const h = await token(admin);
      expect((await app.inject({ method: 'PATCH', url: `/users/${client.id}`, headers: h, payload: { role: 'Agent' } })).statusCode).toBe(400);
      expect((await app.inject({ method: 'PATCH', url: `/users/${agent.id}`, headers: h, payload: { role: 'Admin' } })).statusCode).toBe(400);
      expect((await app.inject({ method: 'PATCH', url: `/users/${agent.id}`, headers: h, payload: {} })).statusCode).toBe(400);
      expect((await app.inject({ method: 'PATCH', url: `/users/${randomUUID()}`, headers: h, payload: { fullName: 'Nobody' } })).statusCode).toBe(404);
    });

    it('lets a Manager change the limit of an agent in their team only', async () => {
      const h = await token(mgr);
      const ok = await app.inject({ method: 'PATCH', url: `/users/${agent.id}`, headers: h, payload: { maxClients: 3 } });
      expect(ok.statusCode).toBe(200);
      expect(ok.json().maxClients).toBe(3);
      expect((await app.inject({ method: 'PATCH', url: `/users/${otherAgent.id}`, headers: h, payload: { maxClients: 3 } })).statusCode).toBe(404);
      expect((await app.inject({ method: 'PATCH', url: `/users/${agent.id}`, headers: h, payload: { status: 'Deactivated' } })).statusCode).toBe(403);
      expect((await app.inject({ method: 'PATCH', url: `/users/${agent.id}`, headers: h, payload: { fullName: 'Hacked' } })).statusCode).toBe(403);
      expect((await app.inject({ method: 'PATCH', url: `/users/${client.id}`, headers: h, payload: { maxClients: 3 } })).statusCode).toBe(403);
    });

    it('returns 403 for an Agent and a Client', async () => {
      for (const who of [agent, client]) {
        const res = await app.inject({ method: 'PATCH', url: `/users/${agent.id}`, headers: await token(who), payload: { maxClients: 3 } });
        expect(res.statusCode).toBe(403);
      }
    });
  });

  describe('PUT /internal/users/:id/reports-to', () => {
    const svc = (scopes: string[], audience = 'auth') => ({ authorization: `Bearer ${signServiceToken({ id: randomUUID(), audience, scopes })}` });
    const put = (id: string, reportsTo: string, headers: Record<string, string> = {}) =>
      app.inject({ method: 'PUT', url: `/internal/users/${id}/reports-to`, headers, payload: { reportsTo } });

    it('moves a client to another active agent with a users:reassign service token', async () => {
      const res = await put(client.id, otherAgent.id, svc(['users:reassign']));
      expect(res.statusCode).toBe(204);
      expect(store.users.find((u) => u.id === client.id)!.reportsTo?.id).toBe(otherAgent.id);
    });

    it('refuses a missing token, a user token, another audience and another scope', async () => {
      expect((await put(client.id, otherAgent.id)).statusCode).toBe(401);
      expect((await put(client.id, otherAgent.id, await token(admin))).statusCode).toBe(403);
      expect((await put(client.id, otherAgent.id, svc(['users:reassign'], 'core-api'))).statusCode).toBe(403);
      expect((await put(client.id, otherAgent.id, svc(['directory:write']))).statusCode).toBe(403);
      expect(store.users.find((u) => u.id === client.id)!.reportsTo?.id).toBe(agent.id);
    });

    it('moves only clients, and only to an active agent', async () => {
      const h = svc(['users:reassign']);
      expect((await put(agent.id, otherAgent.id, h)).statusCode).toBe(404);
      expect((await put(randomUUID(), otherAgent.id, h)).statusCode).toBe(404);
      expect((await put(client.id, mgr.id, h)).statusCode).toBe(400);
      const gone = seed('Agent', 'Gone Agent', mgr, { status: 'Deactivated' });
      expect((await put(client.id, gone.id, h)).statusCode).toBe(400);
    });
  });
});
