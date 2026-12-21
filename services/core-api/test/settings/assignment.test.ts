// Admin assignment setting against Postgres (spec 04 section 7: key `assignment`). Skips without Postgres.
// Guards the bug where the route used the key `assignment.default`, which settings_key_check rejects, so Save failed with 500.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bearer, fetchJwks, migrate, people, reachable, resetChat, testDbUrl } from '../chat/helpers.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const DB = testDbUrl('autonomy_core_settings_test');
const up = await reachable(DB);
if (!up) console.warn('settings suite skipped: Postgres not reachable. Run `docker compose up -d postgres`.');

type Prisma = import('@prisma/client').PrismaClient;
let prisma: Prisma;
let app: FastifyInstance;

describe.skipIf(!up)('assignment setting (Postgres)', () => {
  beforeAll(async () => {
    migrate(DB);
    const { PrismaClient } = await import('@prisma/client');
    prisma = new PrismaClient();
    const { buildApp } = await import('../../src/app.js');
    const { settingsRoutes } = await import('../../src/modules/settings/routes.js');
    app = await buildApp({ modulesDir: path.join(here, 'no-modules') });
    await app.register(settingsRoutes({ fetch: fetchJwks, rateLimitMax: 100_000 }));
    await app.ready();
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  beforeEach(async () => {
    await prisma.$executeRawUnsafe('TRUNCATE TABLE "settings"');
    await resetChat(prisma);
  });

  it('Admin saves the default client limit under the `assignment` key and reads it back', async () => {
    const put = await app.inject({ method: 'PUT', url: '/settings/assignment', headers: bearer(people.admin), payload: { defaultMaxClients: 12 } });
    expect(put.statusCode).toBe(200);
    expect((await prisma.setting.findUniqueOrThrow({ where: { key: 'assignment' } })).value).toEqual({ defaultMaxClients: 12 });
    const get = await app.inject({ url: '/settings/assignment', headers: bearer(people.admin) });
    expect(get.json()).toEqual({ defaultMaxClients: 12 });
  });

  it('reads the seeded `assignment` row', async () => {
    await prisma.setting.create({ data: { key: 'assignment', value: { defaultMaxClients: 9 } } });
    expect((await app.inject({ url: '/settings/assignment', headers: bearer(people.admin) })).json()).toEqual({ defaultMaxClients: 9 });
  });
});
