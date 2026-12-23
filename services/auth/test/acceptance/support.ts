// Real-database support for the auth acceptance suite (T025).
//
// The suite runs the real Prisma-backed stores, so it needs a PostgreSQL database that is
// separate from the dev databases. By default it uses autonomy_auth_test on the docker-compose
// Postgres. Set TEST_DATABASE_URL to point somewhere else.
//
// Start Postgres with: docker compose up -d postgres
import { execSync } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const authRoot = path.resolve(here, '../..');

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/autonomy_auth_test';

// True when the test database server accepts a TCP connection. The acceptance suite skips
// itself (with a message) when this is false, so `npm test` works on machines without Docker.
export function postgresReachable(timeoutMs = 1500): Promise<boolean> {
  const url = new URL(TEST_DATABASE_URL);
  return new Promise((resolve) => {
    const socket = net.connect({ host: url.hostname, port: Number(url.port || 5432) });
    const done = (ok: boolean) => {
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

type PrismaClientType = import('@prisma/client').PrismaClient;
type PrismaModule = typeof import('@prisma/client');

let prisma: PrismaClientType | undefined;
let prismaModule: PrismaModule | undefined;

function run(command: string, env: NodeJS.ProcessEnv = {}): string {
  try {
    return execSync(command, {
      cwd: authRoot,
      env: { ...process.env, ...env },
      encoding: 'utf8',
      stdio: 'pipe',
    });
  } catch (err) {
    const e = err as { stdout?: string; stderr?: string; message: string };
    throw new Error(
      [
        `Command failed: ${command}`,
        e.stdout?.trim(),
        e.stderr?.trim() || e.message,
        `Is Postgres running? docker compose up -d postgres (test database: ${TEST_DATABASE_URL})`,
      ]
        .filter(Boolean)
        .join('\n'),
    );
  }
}

// Creates the test database when needed, applies the auth migrations, and points the service
// at it. Safe to call repeatedly: an existing database and already-applied migrations are
// left as they are.
export async function prepareTestDatabase(): Promise<PrismaClientType> {
  const url = new URL(TEST_DATABASE_URL);
  const database = decodeURIComponent(url.pathname.replace(/^\//, ''));
  // The suite truncates every auth table, so it must never run against a dev database.
  if (!/^[a-z][a-z0-9_]*_test$/.test(database)) {
    throw new Error(`Refusing to run: the test database name must end in _test (got "${database}")`);
  }

  // The Prisma client is generated from services/auth/prisma/schema.prisma. Running generate
  // here keeps the suite runnable after a clean npm ci.
  run('npx prisma generate');

  prismaModule = (await import('@prisma/client')) as PrismaModule;
  const adminUrl = new URL(TEST_DATABASE_URL);
  adminUrl.pathname = '/postgres';
  const admin = new prismaModule.PrismaClient({ datasources: { db: { url: adminUrl.toString() } } });
  try {
    await admin.$executeRawUnsafe(`CREATE DATABASE "${database}"`);
  } catch (err) {
    // 42P04 = duplicate_database: an earlier run created it. Prisma wraps the PostgreSQL code
    // in meta.code (P2010), so check both places and the message.
    const e = err as { code?: string; meta?: { code?: string }; message?: string };
    const duplicate = e.code === '42P04' || e.meta?.code === '42P04' || /already exists/.test(e.message ?? '');
    if (!duplicate) throw err;
  } finally {
    await admin.$disconnect();
  }

  run('npx prisma migrate deploy', { DATABASE_URL: TEST_DATABASE_URL });

  process.env.DATABASE_URL = TEST_DATABASE_URL;
  prisma = new prismaModule.PrismaClient();
  return prisma;
}

export function testDb(): PrismaClientType {
  if (!prisma) throw new Error('prepareTestDatabase() has not run');
  return prisma;
}

function assertTestDatabase(): void {
  const database = decodeURIComponent(new URL(TEST_DATABASE_URL).pathname.replace(/^\//, ''));
  if (!/^[a-z][a-z0-9_]*_test$/.test(database)) {
    throw new Error(`Refusing to truncate: the test database name must end in _test (got "${database}")`);
  }
}

// Empties every auth table between tests. RESTART IDENTITY keeps ids predictable.
export async function resetTestData(): Promise<void> {
  assertTestDatabase();
  await testDb().$executeRawUnsafe(
    'TRUNCATE TABLE "auth_settings", "auth_events", "service_accounts", "login_attempts", "sso_codes", "refresh_tokens", "sessions", "users" RESTART IDENTITY CASCADE',
  );
}

export type SeedRole = 'Admin' | 'Manager' | 'Agent' | 'Client';

export interface SeedUserOptions {
  email: string;
  fullName?: string;
  password?: string;
  role: SeedRole;
  reportsTo?: string | null;
  status?: 'Active' | 'Deactivated';
  availability?: 'Available' | 'Away';
  maxClients?: number;
}

export async function seedUser(opts: SeedUserOptions) {
  // Imported lazily so support.ts can be loaded before the Prisma client is generated.
  const { hashPassword } = await import('../../src/modules/login/password.js');
  const passwordHash = await hashPassword(opts.password ?? 'Passw0rdOk');
  return testDb().user.create({
    data: {
      email: opts.email,
      fullName: opts.fullName ?? opts.email.split('@')[0]!,
      passwordHash,
      role: opts.role,
      reportsTo: opts.reportsTo ?? null,
      status: opts.status ?? 'Active',
      availability: opts.role === 'Agent' ? (opts.availability ?? 'Available') : null,
      maxClients: opts.role === 'Agent' ? (opts.maxClients ?? 10) : null,
      waitingSince: opts.role === 'Client' && !opts.reportsTo ? new Date() : null,
    },
  });
}

// Admin -> Manager -> Agent, the reports_to chain the database trigger requires.
export async function seedAgentHierarchy(): Promise<{ adminId: string; managerId: string; agentId: string }> {
  const admin = await seedUser({ email: 'admin@example.com', role: 'Admin', fullName: 'Ada Admin' });
  const manager = await seedUser({
    email: 'manager@example.com',
    role: 'Manager',
    fullName: 'Mia Manager',
    reportsTo: admin.id,
  });
  const agent = await seedUser({
    email: 'agent@example.com',
    role: 'Agent',
    fullName: 'Alex Agent',
    reportsTo: manager.id,
  });
  return { adminId: admin.id, managerId: manager.id, agentId: agent.id };
}

export function decodeJwt(token: string): { header: Record<string, unknown>; claims: Record<string, unknown> } {
  const [header, payload] = token.split('.');
  return {
    header: JSON.parse(Buffer.from(header!, 'base64url').toString()) as Record<string, unknown>,
    claims: JSON.parse(Buffer.from(payload!, 'base64url').toString()) as Record<string, unknown>,
  };
}

export async function disconnectTestDatabase(): Promise<void> {
  await prisma?.$disconnect();
  prisma = undefined;
}
