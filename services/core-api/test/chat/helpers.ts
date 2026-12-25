// Shared setup for chat tests (T033, T034, T039 use the same shape): a test database per suite,
// RS256 test tokens verified through an injected JWKS fetch, and directory rows.
import { execSync } from 'node:child_process';
import { generateKeyPairSync, sign } from 'node:crypto';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const coreRoot = path.resolve(here, '../..');

export function testDbUrl(name: string): string {
  const url = new URL(process.env.TEST_CORE_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/autonomy_core_test');
  url.pathname = `/${name}`;
  return url.toString();
}

// Three tries, 3 s each: under a full parallel run one 1.5 s try could time out while Postgres
// was up, and the database tests were then skipped instead of run (seen in auth's copy).
export async function reachable(dbUrl: string): Promise<boolean> {
  for (let attempt = 0; attempt < 3; attempt++) if (await connectOnce(dbUrl)) return true;
  return false;
}

function connectOnce(dbUrl: string): Promise<boolean> {
  const url = new URL(dbUrl);
  return new Promise<boolean>((resolve) => {
    const s = net.connect({ host: url.hostname, port: Number(url.port || 5432) });
    const done = (ok: boolean) => (s.destroy(), resolve(ok));
    s.setTimeout(3000, () => done(false));
    s.once('connect', () => done(true));
    s.once('error', () => done(false));
  });
}

/** Applies migrations to the suite's own database and points Prisma at it. */
export function migrate(dbUrl: string): void {
  execSync('npx prisma migrate deploy', { cwd: coreRoot, env: { ...process.env, DATABASE_URL: dbUrl }, stdio: 'pipe' });
  process.env.DATABASE_URL = dbUrl;
}

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url');

export function token(claims: Record<string, unknown>, opts: { expSeconds?: number } = {}): string {
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: 'RS256', typ: 'JWT', kid: 'chat' });
  const body = b64({ iss: 'autonomy-auth', iat: now, exp: now + (opts.expSeconds ?? 900), aud: 'core-api', ...claims });
  return `${head}.${body}.${sign('RSA-SHA256', Buffer.from(`${head}.${body}`), privateKey).toString('base64url')}`;
}

export const fetchJwks = async () => ({
  ok: true,
  json: async () => ({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'chat', use: 'sig', alg: 'RS256' }] }),
});

export const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export interface Person {
  userId: string;
  fullName: string;
  role: 'Admin' | 'Manager' | 'Agent' | 'Client';
  reportsTo: string | null;
}

export function userToken(p: Person): string {
  return token({ sub: p.userId, role: p.role, sid: id(999) });
}

export const bearer = (p: Person) => ({ authorization: `Bearer ${userToken(p)}` });

// A small org: admin > manager > two agents; clients of agent A, one of agent B, one waiting.
export const people = {
  admin: { userId: id(1), fullName: 'Ada Admin', role: 'Admin', reportsTo: null },
  manager: { userId: id(2), fullName: 'Mona Manager', role: 'Manager', reportsTo: id(1) },
  otherManager: { userId: id(9), fullName: 'Omar Manager', role: 'Manager', reportsTo: id(1) },
  agentA: { userId: id(3), fullName: 'Maya Santos', role: 'Agent', reportsTo: id(2) },
  agentB: { userId: id(4), fullName: 'Ben Cruz', role: 'Agent', reportsTo: id(2) },
  elena: { userId: id(5), fullName: 'Elena Rostova', role: 'Client', reportsTo: id(3) },
  paolo: { userId: id(6), fullName: 'Paolo Reyes', role: 'Client', reportsTo: id(3) },
  bianca: { userId: id(7), fullName: 'Bianca Lim', role: 'Client', reportsTo: id(4) },
  waiting: { userId: id(8), fullName: 'Wendy Wait', role: 'Client', reportsTo: null },
} satisfies Record<string, Person>;

type Prisma = import('@prisma/client').PrismaClient;

export async function resetChat(prisma: Prisma): Promise<void> {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "message_attachments", "messages", "conversation_reads", "escalations", "conversations", "notifications", "directory_users" CASCADE',
  );
  for (const p of Object.values(people)) {
    await prisma.directoryUser.create({
      data: {
        ...p,
        status: 'Active',
        version: 1,
        syncedAt: new Date(),
        availability: p.role === 'Agent' ? 'Available' : null,
        maxClients: p.role === 'Agent' ? 10 : null,
      },
    });
  }
}
