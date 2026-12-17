// T032 access rules (spec 03 section 5, decision A5) with an in-memory directory.
import { describe, expect, it } from 'vitest';
import { can, type DirectoryEntry, type DirectoryLookup } from '../../src/access/can.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const admin: DirectoryEntry = { userId: id(1), role: 'Admin', reportsTo: null, status: 'Active' };
const mgr: DirectoryEntry = { userId: id(2), role: 'Manager', reportsTo: admin.userId, status: 'Active' };
const mgr2: DirectoryEntry = { userId: id(3), role: 'Manager', reportsTo: admin.userId, status: 'Active' };
const agent: DirectoryEntry = { userId: id(4), role: 'Agent', reportsTo: mgr.userId, status: 'Active' };
const agent2: DirectoryEntry = { userId: id(5), role: 'Agent', reportsTo: mgr2.userId, status: 'Active' };
const client: DirectoryEntry = { userId: id(6), role: 'Client', reportsTo: agent.userId, status: 'Active' };
const client2: DirectoryEntry = { userId: id(7), role: 'Client', reportsTo: agent2.userId, status: 'Active' };
const waiting: DirectoryEntry = { userId: id(8), role: 'Client', reportsTo: null, status: 'Active' };

const all = [admin, mgr, mgr2, agent, agent2, client, client2, waiting];
const lookup: DirectoryLookup = { get: async (u) => all.find((e) => e.userId === u) ?? null };
const ofClient = (c: DirectoryEntry) => ({ kind: 'client' as const, clientId: c.userId });
const ofStaff = (s: DirectoryEntry) => ({ kind: 'staff' as const, userId: s.userId });

describe('can(): client records', () => {
  it('a client reaches only their own records; another client is 404, not 403 (A5)', async () => {
    expect(await can(client, 'read', ofClient(client), {}, lookup)).toBe('allow');
    expect(await can(client, 'read', ofClient(client2), {}, lookup)).toBe('not_found');
    expect(await can(client, 'read', { kind: 'client', clientId: id(99) }, {}, lookup)).toBe('not_found');
  });

  it('an agent reaches only assigned clients', async () => {
    expect(await can(agent, 'write', ofClient(client), {}, lookup)).toBe('allow');
    expect(await can(agent, 'chat', ofClient(client), {}, lookup)).toBe('allow');
    expect(await can(agent, 'read', ofClient(client2), {}, lookup)).toBe('not_found');
    expect(await can(agent, 'read', ofClient(waiting), {}, lookup)).toBe('not_found');
  });

  it('a manager reaches their agents’ clients; chat only with an Open escalation', async () => {
    expect(await can(mgr, 'read', ofClient(client), {}, lookup)).toBe('allow');
    expect(await can(mgr, 'chat', ofClient(client), {}, lookup)).toBe('forbidden');
    expect(await can(mgr, 'chat', ofClient(client), { openEscalation: true }, lookup)).toBe('allow');
    expect(await can(mgr, 'read', ofClient(client2), {}, lookup)).toBe('not_found');
  });

  it('the admin reaches every account but never chat content', async () => {
    expect(await can(admin, 'read', ofClient(client2), {}, lookup)).toBe('allow');
    expect(await can(admin, 'chat', ofClient(client), { openEscalation: true }, lookup)).toBe('forbidden');
  });

  it('a deactivated caller is refused and a malformed id is 404', async () => {
    expect(await can({ ...agent, status: 'Deactivated' }, 'read', ofClient(client), {}, lookup)).toBe('forbidden');
    expect(await can(agent, 'read', { kind: 'client', clientId: 'not-a-uuid' }, {}, lookup)).toBe('not_found');
  });
});

describe('can(): staff accounts', () => {
  it('a manager reaches their own agents only; the admin all staff; clients none', async () => {
    expect(await can(mgr, 'write', ofStaff(agent), {}, lookup)).toBe('allow');
    expect(await can(mgr, 'read', ofStaff(agent2), {}, lookup)).toBe('not_found');
    expect(await can(admin, 'write', ofStaff(agent2), {}, lookup)).toBe('allow');
    expect(await can(client, 'read', ofStaff(agent), {}, lookup)).toBe('not_found');
    expect(await can(agent, 'read', ofStaff(agent2), {}, lookup)).toBe('not_found');
    expect(await can(agent, 'read', ofStaff(agent), {}, lookup)).toBe('allow');
  });
});
