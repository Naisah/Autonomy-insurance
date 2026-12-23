// Auth demo data (T013, spec 04 section 6). Run through `npm run db:reset` (prisma migrate
// reset --force, which then runs this file). Logins are listed in docs/seed-readme.md.
import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../src/modules/login/password.js';

// Demo user ids. The same table is in services/auth, core-api and rewards-api prisma/seed.ts,
// so a user has one id in all three databases (T013 step 4). Change all three together.
const id = (n: number) => `00000000-0000-4000-a000-${String(n).padStart(12, '0')}`;
export const U = {
  admin: id(1),
  managerMarco: id(11),
  managerLiza: id(12),
  maya: id(21),
  jun: id(22),
  paolo: id(23),
  elena: id(31),
  leo: id(32),
  nadia: id(33),
  carlo: id(34),
  bea: id(35),
  rico: id(36),
} as const;

const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD ?? 'Autonomy2026';

type Row = {
  id: string;
  email: string;
  fullName: string;
  role: 'Admin' | 'Manager' | 'Agent' | 'Client';
  reportsTo: string | null;
  availability?: 'Available' | 'Away';
  maxClients?: number;
  waitingSince?: Date;
};

// Order matters: the role/parent trigger needs the parent first.
export const USERS: Row[] = [
  { id: U.admin, email: 'admin@example.com', fullName: 'Ada Ramos', role: 'Admin', reportsTo: null },
  { id: U.managerMarco, email: 'marco.villanueva@example.com', fullName: 'Marco Villanueva', role: 'Manager', reportsTo: U.admin },
  { id: U.managerLiza, email: 'liza.cruz@example.com', fullName: 'Liza Cruz', role: 'Manager', reportsTo: U.admin },
  { id: U.maya, email: 'maya.santos@example.com', fullName: 'Maya Santos', role: 'Agent', reportsTo: U.managerMarco, availability: 'Available', maxClients: 10 },
  { id: U.jun, email: 'jun.navarro@example.com', fullName: 'Jun Navarro', role: 'Agent', reportsTo: U.managerMarco, availability: 'Away', maxClients: 10 },
  { id: U.paolo, email: 'paolo.reyes@example.com', fullName: 'Paolo Reyes', role: 'Agent', reportsTo: U.managerLiza, availability: 'Available', maxClients: 2 },
  { id: U.elena, email: 'elena.rostova@example.com', fullName: 'Elena Rostova', role: 'Client', reportsTo: U.maya },
  { id: U.leo, email: 'leo.mendoza@example.com', fullName: 'Leo Mendoza', role: 'Client', reportsTo: U.maya },
  { id: U.nadia, email: 'nadia.chen@example.com', fullName: 'Nadia Chen', role: 'Client', reportsTo: U.maya },
  { id: U.carlo, email: 'carlo.diaz@example.com', fullName: 'Carlo Diaz', role: 'Client', reportsTo: U.paolo },
  { id: U.bea, email: 'bea.lim@example.com', fullName: 'Bea Lim', role: 'Client', reportsTo: U.paolo },
  { id: U.rico, email: 'rico.tan@example.com', fullName: 'Rico Tan', role: 'Client', reportsTo: null, waitingSince: new Date('2026-12-15T02:00:00Z') },
];

export async function seed(p: PrismaClient): Promise<void> {
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  for (const u of USERS) {
    await p.user.create({
      data: {
        id: u.id,
        email: u.email,
        fullName: u.fullName,
        role: u.role,
        reportsTo: u.reportsTo,
        passwordHash,
        availability: u.role === 'Agent' ? u.availability : null,
        maxClients: u.role === 'Agent' ? u.maxClients : null,
        // Paolo's 2 is his own limit; the others follow the default (10).
        maxClientsCustom: u.role === 'Agent' && u.maxClients !== 10,
        waitingSince: u.waitingSince ?? null,
        termsAcceptedAt: u.role === 'Client' ? new Date('2026-11-01T00:00:00Z') : null,
        createdAt: new Date(Date.UTC(2026, 10, 1, 0, USERS.indexOf(u))),
      },
    });
  }
  await seedServiceAccounts(p);
}

// Local service accounts, so rewards-api can post results to core-api and core-api can ask
// rewards-api to close a period (demo step 4) and auth to move a client to another agent. The secrets come from this service's .env
// (CORE_SERVICE_SECRET, REWARDS_SERVICE_SECRET) and must match SERVICE_CLIENT_SECRET in the
// caller's .env. Nothing secret is in git: with no variable set, that account is not created.
export async function seedServiceAccounts(p: PrismaClient): Promise<void> {
  const accounts = [
    { name: 'core-api', secret: process.env.CORE_SERVICE_SECRET, audience: 'rewards-api', scopes: ['rewards:close-period'] },
    // One audience per account, so core-api calls auth itself (manager reassign) as core-api-auth.
    { name: 'core-api-auth', secret: process.env.CORE_SERVICE_SECRET, audience: 'auth', scopes: ['users:reassign', 'settings:assignment'] },
    { name: 'rewards-api', secret: process.env.REWARDS_SERVICE_SECRET, audience: 'core-api', scopes: ['reward:write', 'reward:read-effects'] },
  ];
  for (const a of accounts) {
    if (!a.secret) {
      console.warn(`auth seed: ${a.name.split('-')[0]!.toUpperCase()}_SERVICE_SECRET not set, service account ${a.name} not created`);
      continue;
    }
    const data = { secretHash: await hashPassword(a.secret), audience: a.audience, scopes: a.scopes };
    await p.serviceAccount.upsert({ where: { name: a.name }, update: data, create: { name: a.name, ...data } });
  }
}

// Every role and listed state exists (T013 Done when). Throws on the first gap.
export async function verify(p: PrismaClient): Promise<void> {
  const count = (where: object) => p.user.count({ where });
  const checks: [string, number, number][] = [
    ['admin', await count({ role: 'Admin' }), 1],
    ['managers', await count({ role: 'Manager' }), 2],
    ['agents', await count({ role: 'Agent' }), 3],
    ['Away agent', await count({ role: 'Agent', availability: 'Away' }), 1],
    ['clients', await count({ role: 'Client' }), 6],
    ['assigned clients', await count({ role: 'Client', reportsTo: { not: null } }), 5],
    ['waiting clients', await count({ role: 'Client', reportsTo: null, waitingSince: { not: null } }), 1],
    ['Maya Santos', await count({ fullName: 'Maya Santos', role: 'Agent' }), 1],
    ['Elena Rostova', await count({ fullName: 'Elena Rostova' }), 1],
    ['Leo Mendoza', await count({ fullName: 'Leo Mendoza' }), 1],
    ['Paolo at limit', await count({ reportsTo: U.paolo, role: 'Client' }), 2],
  ];
  const wrong = checks.filter(([, got, want]) => got !== want);
  if (wrong.length) throw new Error(`auth seed check failed: ${wrong.map(([n, g, w]) => `${n} ${g}/${w}`).join(', ')}`);
}

const isMain = import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('seed.ts');
if (isMain) {
  const p = new PrismaClient();
  seed(p)
    .then(() => verify(p))
    .then(() => console.log('auth seed: 12 users (1 admin, 2 managers, 3 agents, 6 clients)'))
    .catch((e) => {
      console.error(e instanceof Error ? e.message : e);
      process.exitCode = 1;
    })
    .finally(() => p.$disconnect());
}
