import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { allowRoles } from '../../access/can.js';
import { AppError } from '../../errors.js';
import authPlugin, { type AuthPluginOptions } from '../../plugins/auth/index.js';
import { prisma } from '../estimates/service.js';

// Admin settings routes (T048, stories F3, C2, D3, G5, A4).

// Contract EstimateRate (spec 04 settings): the linear formula's four inputs plus its version.
const DEFAULT_RATE = { baseRate: 0.7, ageFactorPerYear: 0.032, ageFreeUntil: 25, termFactorPerYear: 0.012, formulaVersion: 'v1', updatedAt: new Date('2026-11-26T00:00:00Z').toISOString() };
const DEFAULT_REWARD_RULES = {
  dailyPoints: [
    { minSteps: 0, points: 0 },
    { minSteps: 5000, points: 10 },
    { minSteps: 8000, points: 20 },
    { minSteps: 12000, points: 30 },
  ],
  tiers: [
    { status: 'Bronze', minPoints: 0, extensionDays: 0, payoutDelayDays: 0 },
    { status: 'Silver', minPoints: 200, extensionDays: 7, payoutDelayDays: 3 },
    { status: 'Gold', minPoints: 400, extensionDays: 14, payoutDelayDays: 5 },
    { status: 'Platinum', minPoints: 600, extensionDays: 21, payoutDelayDays: 7 },
  ],
  applyEffects: true,
};
const DEFAULT_CLAIMS = { standardProcessingDays: 7 };
const DEFAULT_ASSIGNMENT = { defaultMaxClients: 10 };

const RateBody = z.object({
  baseRate: z.number().positive().max(100),
  ageFactorPerYear: z.number().min(0).max(1),
  ageFreeUntil: z.number().int().min(18).max(65),
  termFactorPerYear: z.number().min(0).max(1),
});
const RewardRulesBody = z.object({
  dailyPoints: z.array(z.object({ minSteps: z.number().int().min(0), points: z.number().int().min(0).max(1000) })).min(1),
  tiers: z
    .array(
      z.object({
        status: z.enum(['Bronze', 'Silver', 'Gold', 'Platinum']),
        minPoints: z.number().int().min(0),
        // Contract RewardTier: 0 to 60. claims_payout_delay_check also stops at 60, so a saved 90
        // made every later approval for that level fail with a 500.
        extensionDays: z.number().int().min(0).max(60),
        payoutDelayDays: z.number().int().min(0).max(60),
      }),
    )
    .length(4),
  applyEffects: z.boolean(),
});
const ClaimsBody = z.object({ standardProcessingDays: z.number().int().min(1).max(60) });
const AssignmentBody = z.object({ defaultMaxClients: z.number().int().min(1).max(100) });

export function validateRewardRules(rules: z.infer<typeof RewardRulesBody>) {
  for (let i = 1; i < rules.tiers.length; i++) {
    if (rules.tiers[i]!.minPoints <= rules.tiers[i - 1]!.minPoints) {
      throw new AppError('VALIDATION', 'Tier minPoints must be strictly increasing');
    }
  }
}

// The default client limit takes effect in auth, which assigns clients and keeps the limits
// (spec 03 section 5.1). The Admin saves it here; core-api sends it to auth first and keeps its own
// row (spec 04 `assignment`) only once auth has it, so the two never disagree.
async function sendDefaultLimitToAuth(defaultMaxClients: number, doFetch: typeof fetch = (u, i) => fetch(u, i)): Promise<void> {
  const authUrl = process.env.AUTH_BASE_URL ?? 'http://localhost:4001';
  const fail = () => new AppError('INTERNAL', 'Could not reach the account service, so the limit was not changed. Try again.');
  let res: Response;
  try {
    const tokenRes = await doFetch(`${authUrl}/service/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ clientId: process.env.AUTH_SERVICE_CLIENT_ID ?? 'core-api-auth', clientSecret: process.env.SERVICE_CLIENT_SECRET ?? '' }),
    });
    if (!tokenRes.ok) throw fail();
    const { accessToken } = (await tokenRes.json()) as { accessToken: string };
    res = await doFetch(`${authUrl}/internal/settings/assignment`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ defaultMaxClients }),
    });
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw fail();
  }
  if (!res.ok) throw fail();
}

// servicesFetch: how core-api calls auth (tests pass a stub).
export function settingsRoutes(authOptions: AuthPluginOptions & { servicesFetch?: typeof fetch } = {}): FastifyPluginAsync {
  return async (app) => {
    await app.register(authPlugin, authOptions);
    const adminOnly = { preHandler: [app.authenticateUser, allowRoles('Admin')] };

    app.get(
      '/settings/estimate-rate',
      { preHandler: [app.authenticateUser, allowRoles('Client', 'Agent', 'Manager', 'Admin')] },
      async () => {
        const p = await prisma();
        const row = await p.setting.findUnique({ where: { key: 'estimate.rate' } });
        return (row?.value as typeof DEFAULT_RATE | undefined) ?? DEFAULT_RATE;
      },
    );

    app.put('/settings/estimate-rate', adminOnly, async (req) => {
      const body = RateBody.parse(req.body);
      const p = await prisma();
      const existing = await p.setting.findUnique({ where: { key: 'estimate.rate' } });
      const prev = (existing?.value as typeof DEFAULT_RATE | undefined) ?? DEFAULT_RATE;
      // Saving the same four numbers again keeps the version, so a version always means a new rate.
      const same =
        prev.baseRate === body.baseRate &&
        prev.ageFactorPerYear === body.ageFactorPerYear &&
        prev.ageFreeUntil === body.ageFreeUntil &&
        prev.termFactorPerYear === body.termFactorPerYear;
      if (same) return prev;
      const prevNum = Number.parseInt(prev.formulaVersion.replace(/^v/, ''), 10) || 1;
      const next = {
        ...body,
        formulaVersion: `v${prevNum + 1}`,
        updatedAt: new Date().toISOString(),
      };
      await p.setting.upsert({
        where: { key: 'estimate.rate' },
        update: { value: next, updatedByUserId: req.user!.userId },
        create: { key: 'estimate.rate', value: next, updatedByUserId: req.user!.userId },
      });
      return next;
    });

    app.get('/settings/reward-rules', adminOnly, async () => {
      const p = await prisma();
      const row = await p.setting.findUnique({ where: { key: 'reward.rules' } });
      return (row?.value as typeof DEFAULT_REWARD_RULES | undefined) ?? DEFAULT_REWARD_RULES;
    });

    app.put('/settings/reward-rules', adminOnly, async (req) => {
      const body = RewardRulesBody.parse(req.body);
      validateRewardRules(body);
      const p = await prisma();
      await p.setting.upsert({
        where: { key: 'reward.rules' },
        update: { value: body, updatedByUserId: req.user!.userId },
        create: { key: 'reward.rules', value: body, updatedByUserId: req.user!.userId },
      });
      return body;
    });

    app.get('/settings/claims-processing', adminOnly, async () => {
      const p = await prisma();
      const row = await p.setting.findUnique({ where: { key: 'claims.processing' } });
      return (row?.value as typeof DEFAULT_CLAIMS | undefined) ?? DEFAULT_CLAIMS;
    });

    app.put('/settings/claims-processing', adminOnly, async (req) => {
      const body = ClaimsBody.parse(req.body);
      const p = await prisma();
      await p.setting.upsert({
        where: { key: 'claims.processing' },
        update: { value: body, updatedByUserId: req.user!.userId },
        create: { key: 'claims.processing', value: body, updatedByUserId: req.user!.userId },
      });
      return body;
    });

    app.get('/settings/assignment', adminOnly, async () => {
      const p = await prisma();
      const row = await p.setting.findUnique({ where: { key: 'assignment' } });
      return (row?.value as typeof DEFAULT_ASSIGNMENT | undefined) ?? DEFAULT_ASSIGNMENT;
    });

    app.put('/settings/assignment', adminOnly, async (req) => {
      const body = AssignmentBody.parse(req.body);
      await sendDefaultLimitToAuth(body.defaultMaxClients, authOptions.servicesFetch);
      const p = await prisma();
      await p.setting.upsert({
        where: { key: 'assignment' },
        update: { value: body, updatedByUserId: req.user!.userId },
        create: { key: 'assignment', value: body, updatedByUserId: req.user!.userId },
      });
      return body;
    });
  };
}

export default settingsRoutes();
