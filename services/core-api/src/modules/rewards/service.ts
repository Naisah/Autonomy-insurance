import type { PrismaClient, RewardStatus } from '@prisma/client';
import { AppError } from '../../errors.js';
import { prisma } from '../estimates/service.js';

// Reward result intake & effects computation (T044, T045; stories G4, G5).

export interface RewardTierRule {
  status: RewardStatus;
  minPoints: number;
  extensionDays: number;
  payoutDelayDays: number;
}

export interface FullRewardRules {
  tiers: RewardTierRule[];
  applyEffects: boolean;
}

export const DEFAULT_FULL_RULES: FullRewardRules = {
  tiers: [
    { status: 'Bronze', minPoints: 0, extensionDays: 0, payoutDelayDays: 0 },
    { status: 'Silver', minPoints: 200, extensionDays: 7, payoutDelayDays: 3 },
    { status: 'Gold', minPoints: 400, extensionDays: 14, payoutDelayDays: 5 },
    { status: 'Platinum', minPoints: 600, extensionDays: 21, payoutDelayDays: 7 },
  ],
  applyEffects: true,
};

export async function loadFullRules(p: PrismaClient): Promise<FullRewardRules> {
  const row = await p.setting.findUnique({ where: { key: 'reward.rules' } });
  const v = row?.value as Partial<FullRewardRules> | undefined;
  if (!v || !Array.isArray(v.tiers)) return DEFAULT_FULL_RULES;
  return {
    tiers: v.tiers.map((t) => ({
      status: t.status,
      minPoints: Number(t.minPoints ?? 0),
      extensionDays: Number(t.extensionDays ?? 0),
      payoutDelayDays: Number(t.payoutDelayDays ?? 0),
    })),
    applyEffects: v.applyEffects !== false,
  };
}

export function expectedStatusForPoints(points: number, rules: FullRewardRules): RewardStatus {
  const sorted = [...rules.tiers].sort((a, b) => a.minPoints - b.minPoints);
  let matched: RewardStatus = 'Bronze';
  for (const t of sorted) {
    if (points >= t.minPoints) matched = t.status;
  }
  return matched;
}

export async function recordRewardResult(input: {
  clientId: string;
  period: string;
  points: number;
  status: RewardStatus;
}) {
  const p = await prisma();
  const user = await p.directoryUser.findUnique({ where: { userId: input.clientId } });
  if (!user || user.role !== 'Client') throw new AppError('NOT_FOUND', 'Client not found');

  const rules = await loadFullRules(p);
  const expected = expectedStatusForPoints(input.points, rules);
  if (expected !== input.status) {
    throw new AppError('VALIDATION', `Status ${input.status} does not match ${input.points} points (expected ${expected})`);
  }

  const tier = rules.tiers.find((t) => t.status === input.status);
  const extDays = rules.applyEffects ? (tier?.extensionDays ?? 0) : 0;

  return p.$transaction(async (tx) => {
    const existing = await tx.rewardResult.findUnique({
      where: { clientUserId_period: { clientUserId: input.clientId, period: input.period } },
    });
    const replaced = Boolean(existing);
    // The same result again (an outbox retry after a lost reply, or the demo button pressed twice)
    // changes nothing: no second history line and no second effect rows.
    if (existing && existing.points === input.points && existing.rewardStatus === input.status) {
      return { client_id: input.clientId, period: input.period, status: input.status, replaced: true };
    }

    await tx.rewardResult.upsert({
      where: { clientUserId_period: { clientUserId: input.clientId, period: input.period } },
      update: { points: input.points, rewardStatus: input.status },
      create: { clientUserId: input.clientId, period: input.period, points: input.points, rewardStatus: input.status },
    });

    const history = await tx.rewardStatusHistory.create({
      data: { clientUserId: input.clientId, period: input.period, rewardStatus: input.status, points: input.points },
    });

    // One informational row per Active policy (spec 04 reward_effects). The due dates themselves are
    // always computed from the history.
    if (extDays > 0) {
      const policies = await tx.policy.findMany({ where: { clientUserId: input.clientId, status: 'Active' }, select: { id: true } });
      for (const pol of policies) {
        await tx.rewardEffect.create({
          data: {
            clientUserId: input.clientId,
            historyId: history.id,
            kind: 'CollectionExtension',
            policyId: pol.id,
            days: extDays,
            reasonLabel: 'Based on your Rewards activity',
          },
        });
      }
    }

    return {
      client_id: input.clientId,
      period: input.period,
      status: input.status,
      replaced,
    };
  });
}

export async function getClientRewardEffects(clientId: string) {
  const p = await prisma();
  const user = await p.directoryUser.findUnique({ where: { userId: clientId } });
  if (!user || user.role !== 'Client') throw new AppError('NOT_FOUND', 'Client not found');

  const [latest, rules] = await Promise.all([
    p.rewardStatusHistory.findFirst({ where: { clientUserId: clientId }, orderBy: { effectiveFrom: 'desc' } }),
    loadFullRules(p),
  ]);

  const status: RewardStatus = latest?.rewardStatus ?? 'Bronze';
  const tier = rules.tiers.find((t) => t.status === status);
  const extensionDays = rules.applyEffects ? (tier?.extensionDays ?? 0) : 0;
  const payoutDelayDays = rules.applyEffects ? (tier?.payoutDelayDays ?? 0) : 0;

  let rewardNote: string;
  if (!rules.applyEffects) {
    rewardNote = 'Reward effects are currently paused by the administrator.';
  } else if (extensionDays === 0 && payoutDelayDays === 0) {
    rewardNote = 'Bronze level has no due-date extension or payout delay. Reach Silver (200 points) for 7 extra days.';
  } else {
    rewardNote = `Your ${status} level gives you ${extensionDays} extra days to pay each premium and delays claim payouts by ${payoutDelayDays} days.`;
  }

  return {
    rewardStatus: status,
    period: latest?.period ?? null,
    rewardPoints: latest?.points ?? null,
    extensionDays,
    payoutDelayDays,
    applyEffects: rules.applyEffects,
    rewardNote,
    simulated: true as const,
  };
}
