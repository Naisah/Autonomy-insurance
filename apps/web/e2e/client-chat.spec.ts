// T063 live chat in two browsers against the real core-api (REST and Socket.IO) on Postgres.
// auth is replaced by page.route: /auth/refresh hands out RS256 test tokens that core-api
// verifies through a small JWKS server started here. Skips when Postgres is not reachable.
import { execSync, spawn, type ChildProcess } from 'node:child_process';
import { generateKeyPairSync, sign } from 'node:crypto';
import http from 'node:http';
import net from 'node:net';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Browser, type Page } from '@playwright/test';

const here = path.dirname(fileURLToPath(import.meta.url));
const coreRoot = path.resolve(here, '../../../services/core-api');
const DB = 'postgresql://postgres:postgres@localhost:5432/autonomy_core_e2e';
const AUTH = 'http://localhost:4001';
const CORE = 'http://localhost:4002';

const listening = (port: number) => new Promise<boolean>((resolve) => {
  const s = net.connect({ host: 'localhost', port });
  const done = (ok: boolean) => (s.destroy(), resolve(ok));
  s.setTimeout(1500, () => done(false));
  s.once('connect', () => done(true));
  s.once('error', () => done(false));
});
const reachable = await listening(5432);
// This test starts its own core-api on 4002 (the port the web build calls). If the demo's
// core-api already holds it, ours cannot start and the test would run against the demo
// with the wrong signing key, so it fails for no reason of its own.
const portTaken = await listening(4002);

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const users = {
  manager: { userId: id(2), fullName: 'Mona Manager', role: 'Manager', reportsTo: null },
  maya: { userId: id(3), fullName: 'Maya Santos', role: 'Agent', reportsTo: id(2) },
  elena: { userId: id(5), fullName: 'Elena Rostova', role: 'Client', reportsTo: id(3) },
} as const;

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url');
function tokenFor(u: { userId: string; role: string }) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: 'RS256', typ: 'JWT', kid: 'e2e' });
  const body = b64({ iss: 'autonomy-auth', aud: 'core-api', iat: now, exp: now + 900, sub: u.userId, role: u.role, sid: id(99) });
  return `${head}.${body}.${sign('RSA-SHA256', Buffer.from(`${head}.${body}`), privateKey).toString('base64url')}`;
}

let jwks: http.Server;
let core: ChildProcess;

test.describe('live chat between two browsers', () => {
  test.skip(!reachable, 'Postgres not reachable. Run `docker compose up -d postgres`.');
  test.skip(portTaken, 'Port 4002 is in use, probably by the demo core-api. Stop it to run this test.');

  test.beforeAll(async () => {
    test.setTimeout(180_000);
    jwks = http.createServer((_req, res) => {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'e2e', use: 'sig', alg: 'RS256' }] }));
    });
    await new Promise<void>((r) => jwks.listen(0, '127.0.0.1', r));
    const jwksUrl = `http://127.0.0.1:${(jwks.address() as net.AddressInfo).port}/.well-known/jwks.json`;

    execSync('npx prisma migrate deploy', { cwd: coreRoot, env: { ...process.env, DATABASE_URL: DB }, stdio: 'pipe' });
    const { PrismaClient } = createRequire(path.join(coreRoot, 'package.json'))('@prisma/client') as typeof import('@prisma/client');
    const prisma = new PrismaClient({ datasources: { db: { url: DB } } });
    await prisma.$executeRawUnsafe('TRUNCATE TABLE "message_attachments", "messages", "conversation_reads", "escalations", "conversations", "notifications", "directory_users" CASCADE');
    for (const u of Object.values(users)) {
      await prisma.directoryUser.create({
        data: { ...u, status: 'Active', version: 1, syncedAt: new Date(), availability: u.role === 'Agent' ? 'Available' : null, maxClients: u.role === 'Agent' ? 10 : null },
      });
    }
    await prisma.$disconnect();

    core = spawn('npx', ['tsx', 'src/server.ts'], {
      cwd: coreRoot,
      shell: true,
      stdio: 'ignore',
      env: { ...process.env, PORT: '4002', DATABASE_URL: DB, AUTH_JWKS_URL: jwksUrl, CORS_ORIGIN: 'http://127.0.0.1:4173' },
    });
    for (let i = 0; i < 60; i++) {
      try {
        if ((await fetch(`${CORE}/health`)).ok) return;
      } catch {
        // not up yet
      }
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error('core-api did not start on port 4002');
  });

  test.afterAll(async () => {
    if (core?.pid) {
      if (process.platform === 'win32') execSync(`taskkill /pid ${core.pid} /T /F`, { stdio: 'ignore' });
      else core.kill();
    }
    await new Promise((r) => jwks?.close(r));
  });

  async function signedIn(browser: Browser, who: (typeof users)[keyof typeof users]): Promise<Page> {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.route(`${AUTH}/auth/refresh`, (r) => r.fulfill({ status: 200, json: { accessToken: tokenFor(who), expiresInSeconds: 900 } }));
    await page.route(`${AUTH}/auth/me`, (r) =>
      r.fulfill({ status: 200, json: { id: who.userId, email: 'x@example.com', fullName: who.fullName, role: who.role, status: 'Active', agentStatus: 'Assigned', availability: who.role === 'Agent' ? 'Available' : null, createdAt: new Date().toISOString() } }),
    );
    return page;
  }

  test('client and agent exchange messages live in under 2 seconds', async ({ browser }) => {
    const elena = await signedIn(browser, users.elena);
    await elena.goto('/client/chat');
    await expect(elena.getByLabel('Message', { exact: true })).toBeEnabled();

    const maya = await signedIn(browser, users.maya);
    await maya.goto('/agent');
    await maya.getByRole('button', { name: /Elena Rostova/ }).click();
    await expect(maya.getByLabel('Message', { exact: true })).toBeEnabled();
    await maya.waitForTimeout(500); // let both sockets join

    await elena.getByLabel('Message', { exact: true }).fill('Hi Maya, can I add a beneficiary?');
    await elena.getByRole('button', { name: 'Send' }).click();
    await expect(maya.getByRole('list', { name: 'Messages' }).getByText('Hi Maya, can I add a beneficiary?')).toBeVisible({ timeout: 2000 });

    await maya.getByLabel('Message', { exact: true }).fill('Yes Elena, I will send the form.');
    await maya.getByRole('button', { name: 'Send' }).click();
    await expect(elena.getByRole('list', { name: 'Messages' }).getByText('Yes Elena, I will send the form.')).toBeVisible({ timeout: 2000 });

    // History survives a reload, once each.
    await elena.reload();
    await expect(elena.getByRole('list', { name: 'Messages' }).getByText('Hi Maya, can I add a beneficiary?')).toHaveCount(1);
    await expect(elena.getByRole('list', { name: 'Messages' }).getByText('Yes Elena, I will send the form.')).toHaveCount(1);
  });
});
