// T032 generated authorization matrix (spec 03 section 5, spec 02 A2). For every core-api
// operation in packages/contracts/openapi.yaml that is implemented, each caller (no token,
// Client, Agent, Manager, Admin, service key) is checked against the operation's x-roles:
// a caller outside x-roles gets 401 or 403, a caller inside never does. Every registered route
// must have x-roles in the contract. Needs Postgres for the live-role projection; skips without.
import { execSync } from 'node:child_process';
import { generateKeyPairSync, sign } from 'node:crypto';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadContract, parseContract, routesWithoutRoles, type ContractOperation } from '../../src/access/contract.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const coreRoot = path.resolve(here, '../..');
const url = new URL(process.env.TEST_CORE_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/autonomy_core_test');
url.pathname = '/autonomy_core_matrix_test';
const TEST_URL = url.toString();

const reachable = await new Promise<boolean>((resolve) => {
  const s = net.connect({ host: url.hostname, port: Number(url.port || 5432) });
  const done = (ok: boolean) => (s.destroy(), resolve(ok));
  s.setTimeout(1500, () => done(false));
  s.once('connect', () => done(true));
  s.once('error', () => done(false));
});
if (!reachable) console.warn('authorization matrix skipped: Postgres not reachable. Run `docker compose up -d postgres`.');

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url');
function token(claims: Record<string, unknown>) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: 'RS256', typ: 'JWT', kid: 'matrix' });
  const body = b64({ iss: 'autonomy-auth', iat: now, exp: now + 900, aud: 'core-api', ...claims });
  return `${head}.${body}.${sign('RSA-SHA256', Buffer.from(`${head}.${body}`), privateKey).toString('base64url')}`;
}

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const actors = {
  Admin: { userId: id(1), role: 'Admin', reportsTo: null },
  Manager: { userId: id(2), role: 'Manager', reportsTo: id(1) },
  Agent: { userId: id(3), role: 'Agent', reportsTo: id(2) },
  Client: { userId: id(4), role: 'Client', reportsTo: id(3) },
} as const;
type Caller = keyof typeof actors | 'service' | 'none';
const CALLERS: Caller[] = ['none', 'Client', 'Agent', 'Manager', 'Admin', 'service'];

function headersFor(caller: Caller, op: ContractOperation): Record<string, string> {
  if (caller === 'none') return {};
  if (caller === 'service') return { authorization: `Bearer ${token({ sub: 'svc-matrix', scope: op.scope ?? 'none' })}` };
  const a = actors[caller];
  return { authorization: `Bearer ${token({ sub: a.userId, role: a.role, sid: id(50) })}` };
}

function allowed(caller: Caller, op: ContractOperation): boolean {
  const roles = op.roles ?? [];
  if (roles.includes('public')) return true;
  if (caller === 'none') return false;
  return roles.includes(caller);
}

const coreOps = loadContract().filter((o) => o.servers.includes('core'));

describe('contract reader', () => {
  it('reads every operation with x-roles and a server', () => {
    const ops = loadContract();
    expect(ops.length).toBeGreaterThan(50);
    expect(ops.filter((o) => !o.roles || o.servers.length === 0)).toEqual([]);
  });

  it('reports a registered route whose operation has no x-roles (the matrix then fails)', () => {
    const ops = parseContract(['paths:', '  /things/{id}:', '    servers: *core', '    get:', '      operationId: getThing', 'components:'].join('\n'));
    expect(routesWithoutRoles([{ method: 'GET', url: '/things/:id' }], ops)).toEqual(['GET /things/:id']);
    expect(routesWithoutRoles([{ method: 'GET', url: '/unknown' }], ops)).toEqual(['GET /unknown']);
  });
});

describe.skipIf(!reachable)('authorization matrix (generated from x-roles)', () => {
  let app: FastifyInstance;
  let jwks: http.Server;
  let registered: { method: string; url: string }[] = [];

  beforeAll(async () => {
    jwks = http.createServer((_req, res) => {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'matrix', use: 'sig', alg: 'RS256' }] }));
    });
    await new Promise<void>((r) => jwks.listen(0, '127.0.0.1', r));
    process.env.AUTH_JWKS_URL = `http://127.0.0.1:${(jwks.address() as net.AddressInfo).port}/.well-known/jwks.json`;

    const admin = new URL(TEST_URL);
    admin.pathname = '/postgres';
    try {
      execSync(`psql "${admin}" -c 'CREATE DATABASE autonomy_core_matrix_test'`, { stdio: 'pipe' });
    } catch {
      // already exists
    }
    execSync('npx prisma migrate deploy', { cwd: coreRoot, env: { ...process.env, DATABASE_URL: TEST_URL }, stdio: 'pipe' });
    process.env.DATABASE_URL = TEST_URL;
    const { PrismaClient } = await import('@prisma/client');
    const prisma = new PrismaClient();
    await prisma.$executeRawUnsafe('TRUNCATE TABLE "notifications", "directory_users" CASCADE');
    for (const a of Object.values(actors)) {
      await prisma.directoryUser.create({
        data: { ...a, fullName: a.role, status: 'Active', version: 1, syncedAt: new Date(), availability: a.role === 'Agent' ? 'Available' : null },
      });
    }
    await prisma.$disconnect();

    const { buildApp } = await import('../../src/app.js');
    app = await buildApp();
    await app.ready();
    // printRoutes is a tree: a child line holds only its own segment, so rebuild full paths from
    // the indentation (4 characters per level).
    const stack: string[] = [];
    registered = app
      .printRoutes({ commonPrefix: false })
      .split('\n')
      .flatMap((line) => {
        const m = /^(.*?)[├└]── (\/\S*)(?: \(([^)]+)\))?$/.exec(line);
        if (!m) return [];
        const depth = m[1]!.length / 4;
        stack.length = depth;
        stack.push(m[2]!);
        const url = stack.join('');
        return m[3] ? m[3].split(',').map((method) => ({ method: method.trim(), url })) : [];
      });
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await new Promise((r) => jwks?.close(r));
  });

  it('every registered route has x-roles in the contract', () => {
    expect(registered.length).toBeGreaterThan(0);
    expect(routesWithoutRoles(registered, coreOps)).toEqual([]);
  });

  it('every implemented operation answers each caller as its x-roles say', async () => {
    const implemented = coreOps.filter((o) => app.hasRoute({ method: o.method, url: o.route }));
    expect(implemented.length).toBeGreaterThan(0);
    const wrong: string[] = [];
    for (const op of implemented) {
      const target = op.route.replace(/:(\w+)/g, () => id(900));
      for (const caller of CALLERS) {
        const res = await app.inject({
          method: op.method,
          url: target,
          headers: headersFor(caller, op),
          ...(op.method === 'GET' || op.method === 'DELETE' ? {} : { payload: {} }),
        });
        const denied = res.statusCode === 401 || res.statusCode === 403;
        if (allowed(caller, op) === denied) wrong.push(`${op.method} ${op.path} as ${caller}: ${res.statusCode}`);
      }
    }
    expect(wrong).toEqual([]);
  });
});
