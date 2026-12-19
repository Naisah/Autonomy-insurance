import { createPrivateKey, generateKeyPairSync, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { setDirectoryLookup } from '../../src/access/can.js';
import { AppError, errorBody } from '../../src/errors.js';
import { computePayoutDates, toClaimStaff, type ClaimWithRelations } from '../../src/modules/claims/service.js';
import { escalationRoutes } from '../../src/modules/escalation/routes.js';
import { notificationsRoutes } from '../../src/modules/notifications/routes.js';
import { DEFAULT_FULL_RULES } from '../../src/modules/rewards/service.js';
import { settingsRoutes, validateRewardRules } from '../../src/modules/settings/routes.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const vectors = JSON.parse(
  readFileSync(path.resolve(here, '../../../../packages/contracts/test-vectors/rewards.json'), 'utf8'),
) as {
  payoutExample: {
    approvalDate: string;
    standardProcessingDays: number;
    expectedPayoutDelayDays: number;
    expectedPayoutDate: string;
  };
};

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', use: 'sig', alg: 'RS256' };
const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url');
const signJwt = (claims: Record<string, unknown>) => {
  const iat = Math.floor(Date.now() / 1000);
  const head = b64({ alg: 'RS256', typ: 'JWT', kid: 'k1' });
  const body = b64({ iss: 'autonomy-auth', aud: 'core-api', iat, exp: iat + 300, ...claims });
  const sig = sign('RSA-SHA256', Buffer.from(`${head}.${body}`), createPrivateKey(privateKey.export({ type: 'pkcs8', format: 'pem' }))).toString('base64url');
  return `${head}.${body}.${sig}`;
};

const fakeFetch = async () =>
  new Response(JSON.stringify({ keys: [jwk] }), { status: 200, headers: { 'content-type': 'application/json' } });

describe('Phase 7 backend (T035, T040, T041, T048, T049)', () => {
  afterEach(() => {
    setDirectoryLookup(undefined);
  });

  it('computes payout date using reward status on approval date (T041)', () => {
    const ex = vectors.payoutExample;
    const approvalDate = new Date(`${ex.approvalDate}T00:00:00.000Z`);
    const res = computePayoutDates({
      approvalDate,
      standardProcessingDays: ex.standardProcessingDays,
      history: [{ rewardStatus: 'Platinum', effectiveFrom: new Date('2025-12-31T00:00:00.000Z') }],
      rules: DEFAULT_FULL_RULES,
    });
    expect(res.payoutDelayDays).toBe(ex.expectedPayoutDelayDays);
    expect(res.payoutDueDate.toISOString().slice(0, 10)).toBe(ex.expectedPayoutDate);
  });

  it('toClaimStaff never includes payoutDueDate or reward fields (T041)', () => {
    const fakeClaim = {
      id: 'c1',
      claimNumber: 'CLM-1001',
      clientUserId: 'u1',
      policyId: 'p1',
      claimType: 'Hospitalization',
      eventDate: new Date('2026-12-01T00:00:00Z'),
      amountRequested: { toFixed: () => '10000.00' },
      amountApproved: { toFixed: () => '10000.00' },
      description: 'Hospital stay',
      status: 'Approved',
      standardProcessingDays: 7,
      payoutDelayDays: 7,
      payoutDueDate: new Date('2026-12-15T00:00:00Z'),
      rewardStatusAtApproval: 'Platinum',
      rewardEffectId: null,
      createdAt: new Date('2026-12-02T00:00:00Z'),
      updatedAt: new Date('2026-12-02T00:00:00Z'),
      policy: { policyNumber: 'POL-1001' },
      documents: [],
      events: [],
    } as unknown as ClaimWithRelations;

    const dto = toClaimStaff(fakeClaim, 'Elena Rostova');
    const keys = Object.keys(dto);
    expect(keys).not.toContain('payoutDueDate');
    expect(keys).not.toContain('payoutDelayDays');
    expect(keys).not.toContain('rewardStatusAtApproval');
    expect(keys).not.toContain('reasonLabel');
  });

  it('validates reward rule thresholds (T048)', () => {
    expect(() =>
      validateRewardRules({
        dailyPoints: [{ minSteps: 0, points: 0 }],
        tiers: [
          { status: 'Bronze', minPoints: 0, extensionDays: 0, payoutDelayDays: 0 },
          { status: 'Silver', minPoints: 200, extensionDays: 7, payoutDelayDays: 3 },
          { status: 'Gold', minPoints: 200, extensionDays: 14, payoutDelayDays: 5 },
          { status: 'Platinum', minPoints: 600, extensionDays: 21, payoutDelayDays: 7 },
        ],
        applyEffects: true,
      }),
    ).toThrow();
  });

  it('enforces role guards on settings, notifications, and escalations (T035, T048, T049)', async () => {
    setDirectoryLookup({
      async get(userId) {
        return { userId, role: 'Client', reportsTo: null, status: 'Active' };
      },
    });
    const app = Fastify();
    app.setErrorHandler((err: Error, req, reply) => {
      if (err instanceof AppError) return reply.code(err.statusCode).send(errorBody(err.code, err.message, req.id));
      return reply.code(500).send(errorBody('INTERNAL', err.message, req.id));
    });
    await app.register(settingsRoutes({ fetch: fakeFetch }));
    await app.register(notificationsRoutes({ fetch: fakeFetch }));
    await app.register(escalationRoutes({ fetch: fakeFetch }));

    const clientTok = signJwt({ sub: 'u1', role: 'Client', sid: 's1' });
    const r1 = await app.inject({
      method: 'PUT',
      url: '/settings/claims-processing',
      headers: { authorization: `Bearer ${clientTok}` },
      payload: { standardProcessingDays: 10 },
    });
    expect(r1.statusCode).toBe(403);

    const r2 = await app.inject({
      method: 'GET',
      url: '/notifications',
      headers: { authorization: `Bearer ${clientTok}` },
    });
    expect(r2.statusCode).toBe(403);

    const r3 = await app.inject({
      method: 'GET',
      url: '/escalations',
      headers: { authorization: `Bearer ${clientTok}` },
    });
    expect(r3.statusCode).toBe(403);
  });
});
