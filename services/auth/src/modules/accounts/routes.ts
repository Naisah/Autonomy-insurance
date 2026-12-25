import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../shared/errors.js';
import { deliverDirectoryNow } from '../directory/routes.js';
import { verifyAccessToken } from '../jwks/keys.js';
import { verifyServiceToken } from '../service-token/token.js';
import { PASSWORD_HINT, hashPassword, isStrongPassword, verifyPassword } from '../login/password.js';
import type { Role } from '../login/store.js';
import { getSessionStore } from '../session/store.js';
import {
  ConstraintError,
  DuplicateEmailError,
  getAccountsStore,
  type AccountPatch,
  type AccountUser,
  type AccountsStore,
} from './store.js';

const PARENT_ROLE: Partial<Record<Role, Role>> = { Agent: 'Manager', Manager: 'Admin' };

interface Caller {
  id: string;
  role: Role;
  sid: string;
  mustChangePassword: boolean;
  passwordHash: string;
}

async function authenticate(req: FastifyRequest): Promise<Caller> {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization ?? '');
  const claims = m ? verifyAccessToken(m[1]!) : null;
  if (!claims) throw new AppError('UNAUTHORIZED', 'Sign in again');
  const active = await (await getSessionStore()).findActiveSession(claims.sid);
  if (!active || active.user.id !== claims.sub) throw new AppError('UNAUTHORIZED', 'Sign in again');
  const u = active.user;
  return { id: u.id, role: u.role, sid: claims.sid, mustChangePassword: u.mustChangePassword, passwordHash: u.passwordHash };
}

// Every route except change-password is closed to a user who still has a temporary password.
async function authenticateReady(req: FastifyRequest): Promise<Caller> {
  const c = await authenticate(req);
  if (c.mustChangePassword) {
    throw new AppError('FORBIDDEN', 'Change your password before continuing', { mustChangePassword: 'Change your password first' });
  }
  return c;
}

// Contract StaffDirectoryEntry. No password data, no reward fields.
function entry(u: AccountUser): Record<string, unknown> {
  return {
    id: u.id,
    email: u.email,
    fullName: u.fullName,
    role: u.role,
    status: u.status,
    reportsTo: u.reportsTo,
    ...(u.role === 'Agent' ? { availability: u.availability, maxClients: u.maxClients, clientCount: u.clientCount } : {}),
    ...(u.role === 'Client' ? { waitingSince: u.waitingSince?.toISOString() ?? null } : {}),
    createdAt: u.createdAt.toISOString(),
  };
}

const Id = z.object({ id: z.string().uuid() });

const ListQuery = z.object({
  role: z.enum(['Admin', 'Manager', 'Agent', 'Client']).optional(),
  status: z.enum(['Active', 'Deactivated']).optional(),
  q: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().uuid().optional(),
});

const CreateBody = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().email().max(254),
  role: z.enum(['Manager', 'Agent']),
  reportsTo: z.string().uuid().optional(),
  temporaryPassword: z.string().min(8).max(128),
  maxClients: z.number().int().min(1).max(100).optional(),
});

const PatchBody = z
  .object({
    fullName: z.string().trim().min(2).max(100),
    role: z.enum(['Admin', 'Manager', 'Agent', 'Client']),
    reportsTo: z.string().uuid().nullable(),
    status: z.enum(['Active', 'Deactivated']),
    maxClients: z.number().int().min(1).max(100),
  })
  .partial()
  .refine((b) => Object.keys(b).length > 0, { message: 'Send at least one field' });

const ReassignBody = z.object({ reportsTo: z.string().uuid() });

const ChangeBody = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8).max(128),
});

const invalid = (fields: Record<string, string>): AppError => new AppError('VALIDATION', 'Invalid input', fields);

// Role and parent rule (spec 04): Agent under a Manager, Manager under an Admin, Admin under nobody.
async function checkParent(store: AccountsStore, role: Role, reportsTo: string | null | undefined): Promise<void> {
  const want = PARENT_ROLE[role];
  if (!want) {
    if (reportsTo) throw invalid({ reportsTo: `${role} has no manager` });
    return;
  }
  if (!reportsTo) {
    throw invalid({ reportsTo: want === 'Manager' ? 'An Agent needs a Manager' : 'A Manager reports to an Admin' });
  }
  const parent = await store.getUser(reportsTo);
  if (!parent || parent.role !== want || parent.status !== 'Active') {
    throw invalid({ reportsTo: `Must be an active ${want}` });
  }
}

const routes: FastifyPluginAsync = async (app) => {
  // A change here (new account, client limit, availability) reaches core-api's copy before the
  // reply, so the screen that reloads right after shows it. With the 1 s poll, the manager's
  // reports showed the old limit after Save.
  app.addHook('onSend', async (req, reply, payload) => {
    if (req.method !== 'GET' && reply.statusCode < 300) await deliverDirectoryNow();
    return payload;
  });
  app.get('/users', async (req, reply) => {
    const caller = await authenticateReady(req);
    if (caller.role !== 'Admin' && caller.role !== 'Manager') throw new AppError('FORBIDDEN', 'Not allowed');
    const q = ListQuery.parse(req.query);
    const store = await getAccountsStore();
    const page = await store.list(
      { role: q.role, status: q.status, q: q.q, ...(caller.role === 'Manager' ? { teamOf: caller.id } : {}) },
      q.limit,
      q.cursor ?? null,
    );
    reply.header('cache-control', 'no-store');
    return { items: page.items.map(entry), nextCursor: page.nextCursor };
  });

  app.get('/users/:id', async (req, reply) => {
    const caller = await authenticateReady(req);
    if (caller.role !== 'Admin' && caller.role !== 'Manager') throw new AppError('FORBIDDEN', 'Not allowed');
    const { id } = Id.parse(req.params);
    const store = await getAccountsStore();
    const u = await store.getUser(id);
    if (!u || (caller.role === 'Manager' && !(await inManagerTeam(store, caller, u)))) throw new AppError('NOT_FOUND', 'Account not found');
    reply.header('cache-control', 'no-store');
    return entry(u);
  });

  app.post('/users', async (req, reply) => {
    const caller = await authenticateReady(req);
    if (caller.role !== 'Admin') throw new AppError('FORBIDDEN', 'Only an Admin can create accounts');
    const body = CreateBody.parse(req.body);
    if (!isStrongPassword(body.temporaryPassword)) throw invalid({ temporaryPassword: PASSWORD_HINT });
    if (body.role === 'Manager' && body.maxClients !== undefined) throw invalid({ maxClients: 'Only agents have a client limit' });
    const store = await getAccountsStore();
    const reportsTo = body.reportsTo ?? (body.role === 'Manager' ? caller.id : undefined);
    await checkParent(store, body.role, reportsTo);
    try {
      const created = await store.create({
        fullName: body.fullName,
        email: body.email.trim().toLowerCase(),
        passwordHash: await hashPassword(body.temporaryPassword),
        role: body.role,
        reportsTo: reportsTo!,
        // No limit given: the agent follows the Admin's default (spec 04).
        maxClients: body.role === 'Agent' ? (body.maxClients ?? null) : null,
      });
      return reply.status(201).send(entry(created));
    } catch (err) {
      if (err instanceof DuplicateEmailError) throw new AppError('CONFLICT', 'An account with this email already exists', { email: 'Already registered' });
      if (err instanceof ConstraintError) throw invalid({ reportsTo: 'Role and manager do not match' });
      throw err;
    }
  });

  app.patch('/users/:id', async (req, reply) => {
    const caller = await authenticateReady(req);
    if (caller.role !== 'Admin' && caller.role !== 'Manager') throw new AppError('FORBIDDEN', 'Not allowed');
    const { id } = Id.parse(req.params);
    const body = PatchBody.parse(req.body);
    const store = await getAccountsStore();
    const target = await store.getUser(id);
    if (!target || (caller.role === 'Manager' && !(await inManagerTeam(store, caller, target)))) {
      throw new AppError('NOT_FOUND', 'Account not found');
    }

    if (caller.role === 'Manager') {
      // A manager may only change the client limit of an agent in their own team.
      const extra = Object.keys(body).filter((k) => k !== 'maxClients');
      if (extra.length > 0 || target.role !== 'Agent') throw new AppError('FORBIDDEN', 'Managers can only change an agent’s client limit');
      const updated = await store.update(id, { maxClients: body.maxClients }, new Date());
      return entry(updated!);
    }

    const patch: AccountPatch = {};
    if (body.fullName !== undefined) patch.fullName = body.fullName;

    const role: Role = body.role ?? target.role;
    if (body.role !== undefined && body.role !== target.role) {
      const staff = (r: Role): boolean => r === 'Manager' || r === 'Agent';
      if (!staff(target.role) || !staff(body.role)) throw invalid({ role: 'Only Manager and Agent roles can be switched' });
      patch.role = body.role;
      patch.availability = body.role === 'Agent' ? 'Available' : null;
      if (body.role === 'Agent' && body.maxClients === undefined) patch.useDefaultLimit = true;
      else patch.maxClients = body.role === 'Agent' ? body.maxClients! : null;
    }
    if (body.role !== undefined || body.reportsTo !== undefined) {
      const reportsTo = body.reportsTo !== undefined ? body.reportsTo : body.role !== undefined && body.role !== target.role ? null : (target.reportsTo?.id ?? null);
      if (target.role !== 'Client' && target.role !== 'Admin') {
        await checkParent(store, role, reportsTo ?? (role === 'Manager' ? caller.id : null));
        patch.reportsTo = reportsTo ?? (role === 'Manager' ? caller.id : null);
      } else if (body.reportsTo !== undefined) {
        throw invalid({ reportsTo: 'Use assignment to move clients' });
      }
    }
    if (body.maxClients !== undefined) {
      if (role !== 'Agent') throw invalid({ maxClients: 'Only agents have a client limit' });
      patch.maxClients = body.maxClients;
    }
    if (body.status !== undefined) {
      if (body.status === 'Deactivated' && id === caller.id) throw new AppError('INVALID_STATE', 'You cannot deactivate your own account');
      // A deactivated agent cannot sign in, so their clients would be left with nobody to answer
      // them and would never go back to the waiting queue; a manager's agents would be left with
      // no manager. Moving them first keeps every client and agent with someone active.
      if (body.status === 'Deactivated' && target.status !== 'Deactivated' && target.clientCount > 0) {
        if (target.role === 'Agent') {
          throw new AppError('INVALID_STATE', `Move ${target.fullName}'s clients to another agent before deactivating them`);
        }
        if (target.role === 'Manager') {
          throw new AppError('INVALID_STATE', `Move ${target.fullName}'s agents to another manager before deactivating them`);
        }
      }
      // Reactivating someone under a deactivated manager or agent would leave them with nobody
      // active above them (an agent with no manager, a client with no one to answer).
      if (body.status === 'Active' && target.status === 'Deactivated' && target.reportsTo && patch.reportsTo === undefined) {
        const parent = await store.getUser(target.reportsTo.id);
        if (parent && parent.status !== 'Active') {
          throw new AppError('INVALID_STATE', `${target.fullName} reports to ${parent.fullName}, who is deactivated. Reactivate ${parent.fullName} first`);
        }
      }
      patch.status = body.status;
    }

    try {
      const updated = await store.update(id, patch, new Date());
      if (!updated) throw new AppError('NOT_FOUND', 'Account not found');
      return entry(updated);
    } catch (err) {
      if (err instanceof ConstraintError) throw invalid({ reportsTo: 'Role and manager do not match' });
      throw err;
    }
  });

  // Contract setReportsTo: core-api moves a client to another agent for a manager, after it has
  // checked the team. Auth stays the single writer of reports_to (spec 05 C5); the update writes
  // a user.reassigned event and re-runs assignment like any other move.
  app.put('/internal/users/:id/reports-to', async (req, reply) => {
    const m = /^Bearer (.+)$/.exec(req.headers.authorization ?? '');
    if (!m) throw new AppError('UNAUTHORIZED', 'Service token required');
    if (!verifyServiceToken(m[1]!, 'users:reassign')) throw new AppError('FORBIDDEN', 'This token cannot reassign clients');
    const { id } = Id.parse(req.params);
    const { reportsTo } = ReassignBody.parse(req.body);
    const store = await getAccountsStore();
    const client = await store.getUser(id);
    if (!client || client.role !== 'Client') throw new AppError('NOT_FOUND', 'Client not found');
    const agent = await store.getUser(reportsTo);
    if (!agent || agent.role !== 'Agent' || agent.status !== 'Active') throw invalid({ reportsTo: 'Must be an active Agent' });
    if (client.reportsTo?.id !== reportsTo) await store.update(id, { reportsTo }, new Date());
    return reply.status(204).send();
  });

  app.post('/auth/change-password', async (req, reply) => {
    const caller = await authenticate(req);
    const body = ChangeBody.parse(req.body);
    if (!(await verifyPassword(caller.passwordHash, body.currentPassword))) {
      throw invalid({ currentPassword: 'Current password is incorrect' });
    }
    if (!isStrongPassword(body.newPassword)) throw invalid({ newPassword: PASSWORD_HINT });
    if (body.newPassword === body.currentPassword) throw invalid({ newPassword: 'Choose a different password' });
    await (await getAccountsStore()).setPassword(caller.id, await hashPassword(body.newPassword), caller.sid, new Date());
    return reply.status(204).send();
  });
};

// A manager sees their agents, and those agents' clients.
async function inManagerTeam(store: AccountsStore, manager: Caller, u: AccountUser): Promise<boolean> {
  if (u.reportsTo?.id === manager.id) return true;
  if (u.role !== 'Client' || !u.reportsTo) return false;
  const agent = await store.getUser(u.reportsTo.id);
  return agent?.reportsTo?.id === manager.id;
}

export default routes;
