// T025 acceptance suite for spec 02 stories A1 (register and log in) and A3 (token session
// and logout). Every test drives the real HTTP routes and the real Prisma stores against a
// dedicated PostgreSQL test database; see ./support.ts for setup.
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { PASSWORD_HINT, verifyPassword } from '../../src/modules/login/password.js';
import { ACCESS_TTL_SECONDS, REFRESH_TTL_SECONDS, hashRefreshToken, newRefreshToken } from '../../src/modules/login/tokens.js';
import { setAssignHook } from '../../src/modules/register/assignment.js';
import { db as appDb } from '../../src/shared/db.js';
import {
  decodeJwt,
  disconnectTestDatabase,
  postgresReachable,
  prepareTestDatabase,
  resetTestData,
  seedAgentHierarchy,
  seedUser,
  testDb,
} from './support.js';

const DB_TIMEOUT = 120_000;
const TEST_TIMEOUT = 20_000;

const validRegistration = {
  fullName: 'Ana Reyes',
  email: 'ana@example.com',
  password: 'Passw0rdOk',
  acceptTerms: true,
};

let app: FastifyInstance;

// Skip (not fail) when no Postgres is reachable, so `npm test` works without Docker.
const dbUp = await postgresReachable();
if (!dbUp) {
  console.warn('auth acceptance suite skipped: Postgres not reachable. Run `docker compose up -d postgres`.');
}

const register = (payload: Record<string, unknown>) =>
  app.inject({ method: 'POST', url: '/auth/register', payload });
const login = (payload: Record<string, unknown>) => app.inject({ method: 'POST', url: '/auth/login', payload });
const refresh = (payload: Record<string, unknown>) => app.inject({ method: 'POST', url: '/auth/refresh', payload });
const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
const cookieValue = (res: { headers: Record<string, unknown> }): string =>
  /^ai_refresh=([^;]*)/.exec(String(res.headers['set-cookie']))![1]!;

beforeAll(async () => {
  if (!dbUp) return;
  await prepareTestDatabase();
  app = await buildApp();
}, DB_TIMEOUT);

beforeEach(async () => {
  if (!dbUp) return;
  setAssignHook(undefined);
  await resetTestData();
});

afterAll(async () => {
  if (!dbUp) return;
  setAssignHook(undefined);
  if (app) await app.close();
  if (app) {
    const serviceClient = (await appDb()) as unknown as { $disconnect(): Promise<void> };
    await serviceClient.$disconnect();
  }
  await disconnectTestDatabase();
}, DB_TIMEOUT);

describe.skipIf(!dbUp)('A1 register and log in with email and password', () => {
  it('A1: register needs full name, email, password and agreement to terms', async () => {
    const res = await register({});

    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.error.code).toBe('VALIDATION');
    expect(Object.keys(body.error.fields)).toEqual(
      expect.arrayContaining(['fullName', 'email', 'password', 'acceptTerms']),
    );
    expect(body.error.fields.acceptTerms).toBe('You must agree to the terms');
  }, TEST_TIMEOUT);

  it('A1: email must be unique; a repeat returns 409', async () => {
    expect((await register(validRegistration)).statusCode).toBe(201);

    const res = await register({ ...validRegistration, email: 'ANA@example.com' });

    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('CONFLICT');
    expect(res.json().error.fields.email).toBeTruthy();
    expect(await testDb().user.count({ where: { email: 'ana@example.com' } })).toBe(1);
  }, TEST_TIMEOUT);

  it('A1: a weak password is rejected with a hint and creates nothing', async () => {
    for (const password of ['short1', 'allletters', '12345678']) {
      const res = await register({ ...validRegistration, password });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('VALIDATION');
      expect(res.json().error.fields.password).toBe(PASSWORD_HINT);
    }
    expect(await testDb().user.count()).toBe(0);
  }, TEST_TIMEOUT);

  it('A1: successful registration creates a Client, signs the user in and the token opens the dashboard', async () => {
    const res = await register(validRegistration);

    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.user).toMatchObject({
      email: 'ana@example.com',
      fullName: 'Ana Reyes',
      role: 'Client',
      status: 'Active',
      mustChangePassword: false,
      reportsTo: null,
      agentStatus: 'Waiting',
    });
    expect(body.expiresInSeconds).toBe(900);
    const { claims } = decodeJwt(body.accessToken as string);
    expect(claims).toMatchObject({ sub: body.user.id, role: 'Client', aud: 'core-api' });

    // F4 (the client dashboard) is a web/mobile screen; the auth side of it is the signed-in
    // user and a token the client service accepts.
    const me = await app.inject({ method: 'GET', url: '/auth/me', headers: bearer(body.accessToken as string) });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({ id: body.user.id, email: 'ana@example.com', role: 'Client' });
  }, TEST_TIMEOUT);

  it('A1: registration assigns the client to the agent returned by assignment', async () => {
    const { agentId } = await seedAgentHierarchy();
    // The selection rule itself is T026; this test covers A1's register transaction and response.
    setAssignHook(async () => agentId);

    const res = await register({ ...validRegistration, email: 'assigned@example.com' });

    expect(res.statusCode).toBe(201);
    expect(res.json().user).toMatchObject({
      reportsTo: { id: agentId, fullName: 'Alex Agent' },
      agentStatus: 'Assigned',
    });
    const row = await testDb().user.findUnique({ where: { email: 'assigned@example.com' } });
    expect(row).toMatchObject({ reportsTo: agentId, waitingSince: null });
  }, TEST_TIMEOUT);

  it('A1: without an eligible agent the client waits with agentStatus Waiting', async () => {
    const res = await register({ ...validRegistration, email: 'waiting@example.com' });

    expect(res.statusCode).toBe(201);
    expect(res.json().user).toMatchObject({ reportsTo: null, agentStatus: 'Waiting' });
    const row = await testDb().user.findUnique({ where: { email: 'waiting@example.com' } });
    expect(row!.waitingSince).toBeInstanceOf(Date);
  }, TEST_TIMEOUT);

  it('A1: correct credentials sign in and the token opens the dashboard', async () => {
    await seedUser({ email: 'client@example.com', role: 'Client' });

    const res = await login({ email: 'client@example.com', password: 'Passw0rdOk', client: 'mobile' });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.user).toMatchObject({ email: 'client@example.com', role: 'Client' });
    expect(body.expiresInSeconds).toBe(900);
    const me = await app.inject({ method: 'GET', url: '/auth/me', headers: bearer(body.accessToken as string) });
    expect(me.statusCode).toBe(200);
    expect(me.json().id).toBe(body.user.id);
  }, TEST_TIMEOUT);

  it('A1: wrong credentials show the same generic message', async () => {
    await seedUser({ email: 'client@example.com', role: 'Client' });

    const wrongEmail = await login({ email: 'nobody@example.com', password: 'Passw0rdOk' });
    const wrongPassword = await login({ email: 'client@example.com', password: 'Wrong1234' });

    expect(wrongEmail.statusCode).toBe(401);
    expect(wrongPassword.statusCode).toBe(401);
    expect(wrongEmail.json().error.code).toBe('UNAUTHORIZED');
    expect(wrongPassword.json().error.code).toBe('UNAUTHORIZED');
    expect(wrongPassword.json().error.message).toBe(wrongEmail.json().error.message);
    expect(wrongEmail.json().error.message).toBe('Email or password is incorrect');
  }, TEST_TIMEOUT);

  it('A1: five failed attempts in ten minutes block the account for five minutes (429, retryAfterSeconds)', async () => {
    await seedUser({ email: 'client@example.com', role: 'Client' });

    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const res = await login({ email: 'client@example.com', password: 'Wrong1234' });
      expect(res.statusCode).toBe(401);
    }

    const blocked = await login({ email: 'client@example.com', password: 'Passw0rdOk' });

    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().error.code).toBe('ACCOUNT_BLOCKED');
    expect(blocked.json().error.message).toMatch(/try again later/i);
    const retryAfterSeconds = blocked.json().error.retryAfterSeconds as number;
    expect(Number.isInteger(retryAfterSeconds)).toBe(true);
    expect(retryAfterSeconds).toBeGreaterThan(0);
    // Five minutes, plus a little tolerance for clock skew between the app and Postgres.
    expect(retryAfterSeconds).toBeLessThanOrEqual(305);
    expect(Number(blocked.headers['retry-after'])).toBe(retryAfterSeconds);
    expect(await testDb().loginAttempt.count()).toBe(5);
  }, TEST_TIMEOUT);

  it('A1: passwords are stored only as argon2id hashes', async () => {
    const res = await register(validRegistration);

    expect(res.statusCode).toBe(201);
    const row = await testDb().user.findUnique({ where: { email: 'ana@example.com' } });
    expect(row!.passwordHash).toMatch(/^\$argon2id\$/);
    expect(await verifyPassword(row!.passwordHash, validRegistration.password)).toBe(true);
    expect(row!.passwordHash).not.toContain(validRegistration.password);
    expect(res.body).not.toContain(validRegistration.password);
    expect(res.body).not.toMatch(/passwordHash|\$argon2/);
  }, TEST_TIMEOUT);
});

describe.skipIf(!dbUp)('A3 token-based session and logout', () => {
  it('A3: login returns a 15-minute access token and a 7-day refresh token, rotated on use', async () => {
    await seedUser({ email: 'client@example.com', role: 'Client' });

    const res = await login({ email: 'client@example.com', password: 'Passw0rdOk', client: 'mobile' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.expiresInSeconds).toBe(ACCESS_TTL_SECONDS);

    const { claims } = decodeJwt(body.accessToken as string);
    expect((claims.exp as number) - (claims.iat as number)).toBe(ACCESS_TTL_SECONDS);

    const token = body.refreshToken as string;
    expect(token).toBeTypeOf('string');
    const stored = await testDb().refreshToken.findFirst({ where: { sessionId: claims.sid as string } });
    expect(stored!.tokenHash).toBe(hashRefreshToken(token));
    expect(stored!.tokenHash).not.toBe(token);
    const ttlSeconds = (stored!.expiresAt.getTime() - Date.now()) / 1000;
    expect(ttlSeconds).toBeGreaterThan(REFRESH_TTL_SECONDS - 60);
    expect(ttlSeconds).toBeLessThanOrEqual(REFRESH_TTL_SECONDS + 5);

    // Web gets the same 7-day token as an httpOnly cookie instead of in the body.
    const web = await login({ email: 'client@example.com', password: 'Passw0rdOk', client: 'web' });
    expect(web.statusCode).toBe(200);
    expect(web.json().refreshToken).toBeUndefined();
    expect(String(web.headers['set-cookie'])).toMatch(/^ai_refresh=.+HttpOnly.*Max-Age=604800/);

    // Rotated on use: a refresh returns a different token and retires the old one.
    const rotated = await refresh({ refreshToken: token });
    expect(rotated.statusCode).toBe(200);
    expect(rotated.json().refreshToken).toBeTypeOf('string');
    expect(rotated.json().refreshToken).not.toBe(token);
    const old = await testDb().refreshToken.findUnique({ where: { tokenHash: hashRefreshToken(token) } });
    expect(old!.usedAt).toBeInstanceOf(Date);
    const replay = await refresh({ refreshToken: token });
    expect(replay.statusCode).toBe(401);
  }, TEST_TIMEOUT);

  it('A3: an expired session fails one refresh with 401 and the client returns to sign in', async () => {
    await seedUser({ email: 'client@example.com', role: 'Client' });
    const body = (await login({ email: 'client@example.com', password: 'Passw0rdOk', client: 'mobile' })).json();
    const { claims } = decodeJwt(body.accessToken as string);
    await testDb().refreshToken.updateMany({
      where: { sessionId: claims.sid as string },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    const first = await refresh({ refreshToken: body.refreshToken as string });
    expect(first.statusCode).toBe(401);
    expect(first.json().error.code).toBe('UNAUTHORIZED');
    expect(first.json().error.message).toMatch(/sign in again/i);

    const second = await refresh({ refreshToken: body.refreshToken as string });
    expect(second.statusCode).toBe(401);
  }, TEST_TIMEOUT);

  it('A3: logout ends the session on that device and invalidates its refresh token', async () => {
    await seedUser({ email: 'client@example.com', role: 'Client' });
    const first = (await login({ email: 'client@example.com', password: 'Passw0rdOk', client: 'mobile' })).json();
    const second = (await login({ email: 'client@example.com', password: 'Passw0rdOk', client: 'mobile' })).json();
    const firstSid = decodeJwt(first.accessToken as string).claims.sid as string;
    const secondSid = decodeJwt(second.accessToken as string).claims.sid as string;

    const out = await app.inject({
      method: 'POST',
      url: '/auth/logout',
      headers: bearer(first.accessToken as string),
    });
    expect(out.statusCode).toBe(204);

    expect((await app.inject({ method: 'GET', url: '/auth/me', headers: bearer(first.accessToken as string) })).statusCode).toBe(401);
    expect((await refresh({ refreshToken: first.refreshToken as string })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/auth/me', headers: bearer(second.accessToken as string) })).statusCode).toBe(200);
    expect((await refresh({ refreshToken: second.refreshToken as string })).statusCode).toBe(200);

    expect((await testDb().session.findUnique({ where: { id: firstSid } }))!.revokedAt).toBeInstanceOf(Date);
    expect((await testDb().session.findUnique({ where: { id: secondSid } }))!.revokedAt).toBeNull();
    const tokens = await testDb().refreshToken.findMany({ where: { sessionId: firstSid } });
    expect(tokens.every((t) => t.usedAt instanceof Date)).toBe(true);
  }, TEST_TIMEOUT);

  it('A3: sign out of all devices ends every session', async () => {
    await seedUser({ email: 'client@example.com', role: 'Client' });
    const sessions = await Promise.all(
      ['web', 'mobile', 'mobile'].map((client) =>
        login({ email: 'client@example.com', password: 'Passw0rdOk', client }),
      ),
    );
    const bodies = sessions.map((s) => s.json());
    const refreshTokens = bodies.flatMap((b) => (b.refreshToken ? [b.refreshToken as string] : []));
    // The web login's refresh token lives in its cookie.
    const webCookie = cookieValue(sessions[0]!);

    const out = await app.inject({
      method: 'POST',
      url: '/auth/logout-all',
      headers: bearer(bodies[0]!.accessToken as string),
    });
    expect(out.statusCode).toBe(204);

    for (const body of bodies) {
      const me = await app.inject({ method: 'GET', url: '/auth/me', headers: bearer(body.accessToken as string) });
      expect(me.statusCode).toBe(401);
    }
    for (const token of refreshTokens) {
      expect((await refresh({ refreshToken: token })).statusCode).toBe(401);
    }
    const cookieRefresh = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      headers: { cookie: `ai_refresh=${webCookie}` },
    });
    expect(cookieRefresh.statusCode).toBe(401);

    const rows = await testDb().session.findMany();
    expect(rows).toHaveLength(3);
    expect(rows.every((s) => s.revokedAt instanceof Date)).toBe(true);
  }, TEST_TIMEOUT);

  it('A3: logging out of the main app ends the SSO-linked Rewards session', async () => {
    const user = await seedUser({ email: 'client@example.com', role: 'Client' });
    const main = (await login({ email: 'client@example.com', password: 'Passw0rdOk', client: 'mobile' })).json();
    const sid = decodeJwt(main.accessToken as string).claims.sid as string;

    const rewardsToken = newRefreshToken();
    const child = await testDb().session.create({
      data: { userId: user.id, parentSid: sid, audience: 'RewardsApi', deviceLabel: 'rewards' },
    });
    await testDb().refreshToken.create({
      data: { sessionId: child.id, tokenHash: rewardsToken.hash, expiresAt: rewardsToken.expiresAt },
    });

    const out = await app.inject({ method: 'POST', url: '/auth/logout', headers: bearer(main.accessToken as string) });
    expect(out.statusCode).toBe(204);

    const childAfter = await testDb().session.findUnique({ where: { id: child.id } });
    expect(childAfter!.revokedAt).toBeInstanceOf(Date);
    const childToken = await testDb().refreshToken.findFirst({ where: { sessionId: child.id } });
    expect(childToken!.usedAt).toBeInstanceOf(Date);
    expect((await refresh({ refreshToken: rewardsToken.token })).statusCode).toBe(401);
  }, TEST_TIMEOUT);
});
