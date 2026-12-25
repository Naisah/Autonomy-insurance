// core-api demo data (T013, spec 04 section 6). Run through `npm run db:reset` (prisma migrate
// reset --force, which then runs this file). Everything here is sample data.
import { randomBytes } from 'node:crypto';
import { Prisma, PrismaClient } from '@prisma/client';

/** uuidv7 for a given time: message ids are time-ordered (spec 04), and chat orders and pages by id. */
function uuidv7At(d: Date): string {
  const b = randomBytes(16);
  const ms = BigInt(d.getTime());
  for (let i = 0; i < 6; i++) b[i] = Number((ms >> BigInt(8 * (5 - i))) & 0xffn);
  b[6] = (b[6]! & 0x0f) | 0x70;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = b.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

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

type Role = 'Admin' | 'Manager' | 'Agent' | 'Client';
const DIRECTORY: [string, string, Role, string | null, ('Available' | 'Away')?, number?][] = [
  [U.admin, 'Ada Ramos', 'Admin', null],
  [U.managerMarco, 'Marco Villanueva', 'Manager', U.admin],
  [U.managerLiza, 'Liza Cruz', 'Manager', U.admin],
  [U.maya, 'Maya Santos', 'Agent', U.managerMarco, 'Available', 10],
  [U.jun, 'Jun Navarro', 'Agent', U.managerMarco, 'Away', 10],
  [U.paolo, 'Paolo Reyes', 'Agent', U.managerLiza, 'Available', 2],
  [U.elena, 'Elena Rostova', 'Client', U.maya],
  [U.leo, 'Leo Mendoza', 'Client', U.maya],
  [U.nadia, 'Nadia Chen', 'Client', U.maya],
  [U.carlo, 'Carlo Diaz', 'Client', U.paolo],
  [U.bea, 'Bea Lim', 'Client', U.paolo],
  [U.rico, 'Rico Tan', 'Client', null],
];

// Formula v1, same as packages/contracts/src/premium.ts (integer centavos, round half up).
function premiumCentavos(age: number, coverage: number, term: number): bigint {
  const n = BigInt(coverage) * 7n * BigInt(1000 + Math.max(0, age - 25) * 32) * BigInt(1000 + (term - 10) * 12);
  return (2n * n + 100000000n) / 200000000n;
}
const money = (centavos: bigint) => new Prisma.Decimal(centavos.toString()).div(100);
function breakdown(age: number, coverage: number, term: number) {
  const total = premiumCentavos(age, coverage, term);
  const base = (BigInt(coverage) * 7n * 1000n * 1000n * 2n + 100000000n) / 200000000n;
  return { base: money(base).toFixed(2), adjustments: money(total - base).toFixed(2), total: money(total).toFixed(2), formulaVersion: 'v1' };
}

const day = (s: string) => new Date(`${s}T00:00:00Z`);
const at = (s: string) => new Date(s);

const RULES = {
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
} as const;
type Status = 'Bronze' | 'Silver' | 'Gold' | 'Platinum';
const tier = (s: Status) => RULES.tiers.find((t) => t.status === s)!;
const REASON = 'Based on your Rewards activity';

export async function seed(p: PrismaClient): Promise<void> {
  // Directory projection (normally filled by auth events, T023 and T031).
  for (const [userId, fullName, role, reportsTo, availability, maxClients] of DIRECTORY) {
    await p.directoryUser.create({
      data: { userId, fullName, role, reportsTo, status: 'Active', availability: availability ?? null, maxClients: maxClients ?? null, version: 1, syncedAt: at('2026-11-01T00:00:00Z') },
    });
  }

  await p.setting.createMany({
    data: [
      { key: 'estimate.rate', value: { baseRate: 0.7, ageFactorPerYear: 0.032, ageFreeUntil: 25, termFactorPerYear: 0.012, formulaVersion: 'v1' } },
      { key: 'reward.rules', value: RULES as unknown as Prisma.InputJsonValue },
      { key: 'claims.processing', value: { standardProcessingDays: 7 } },
      { key: 'assignment', value: { defaultMaxClients: 10 } },
    ],
  });

  // Conversations: every client has one, the waiting client too (spec 03 section 5.1).
  const conv: Record<string, string> = {};
  for (const c of [U.elena, U.leo, U.nadia, U.carlo, U.bea, U.rico]) {
    conv[c] = (await p.conversation.create({ data: { clientUserId: c, createdAt: at('2026-11-02T01:00:00Z') } })).id;
  }
  const say = (c: string, sender: string | null, body: string, when: string, kind: 'Text' | 'System' = 'Text') =>
    p.message.create({ data: { id: uuidv7At(at(when)), conversationId: conv[c]!, senderUserId: sender, kind, body, createdAt: at(when) } });
  await say(U.elena, null, 'Maya Santos is your agent.', '2026-11-02T01:00:00Z', 'System');
  await say(U.elena, U.elena, 'Hi Maya! I sent my estimate for the 20-year plan.', '2026-11-03T02:10:00Z');
  await say(U.elena, U.maya, 'Thanks Elena, I approved it. Your policy number is INS-4829.', '2026-11-03T02:40:00Z');
  await say(U.elena, U.elena, 'Can I add my daughter as a beneficiary?', '2026-12-16T03:05:00Z');
  await say(U.leo, U.leo, 'My claim was rejected. Can someone explain why?', '2026-12-10T05:00:00Z');
  await say(U.leo, U.maya, 'I have asked my manager to look at this with us.', '2026-12-10T05:20:00Z');
  await say(U.carlo, U.carlo, 'I uploaded the hospital certificate you asked for.', '2026-12-12T01:00:00Z');
  await say(U.carlo, U.paolo, 'Got it, thank you. I will review it today.', '2026-12-12T02:00:00Z');

  // One Open escalation (Leo's chat, Maya to Marco).
  await p.escalation.create({
    data: { conversationId: conv[U.leo]!, escalatedByUserId: U.maya, managerUserId: U.managerMarco, reason: 'Client disputes a rejected claim', status: 'Open', createdAt: at('2026-12-10T05:21:00Z') },
  });

  // AI chat for Elena.
  const ai = await p.aiConversation.create({ data: { clientUserId: U.elena } });
  await p.aiMessage.createMany({
    data: [
      { aiConversationId: ai.id, role: 'User', body: 'What does a 20-year term cover?', createdAt: at('2026-11-02T08:00:00Z') },
      { aiConversationId: ai.id, role: 'Assistant', body: 'A 20-year term pays the coverage amount to your beneficiaries if you pass away within the 20 years. Your agent can explain the details for your policy.', createdAt: at('2026-11-02T08:00:05Z') },
    ],
  });

  // Estimates: Draft, Sent, Changes requested, and three Approved that became policies.
  const estimate = async (client: string, age: number, coverage: number, term: number, status: 'Draft' | 'Sent' | 'ChangesRequested' | 'Approved', extra: Partial<Prisma.EstimateUncheckedCreateInput> = {}) =>
    p.estimate.create({
      data: {
        clientUserId: client, age, coverageAmount: new Prisma.Decimal(coverage), termYears: term,
        monthlyPremium: money(premiumCentavos(age, coverage, term)), formulaVersion: 'v1', breakdown: breakdown(age, coverage, term), status, ...extra,
      },
    });
  const eElena = await estimate(U.elena, 30, 2000000, 20, 'Approved', { sentAt: at('2026-11-03T02:00:00Z'), reviewerUserId: U.maya, reviewedAt: at('2026-11-03T02:35:00Z') });
  const eLeo = await estimate(U.leo, 41, 3000000, 20, 'Approved', { sentAt: at('2026-07-10T02:00:00Z'), reviewerUserId: U.maya, reviewedAt: at('2026-07-10T04:00:00Z') });
  const eCarlo = await estimate(U.carlo, 35, 1000000, 10, 'Approved', { sentAt: at('2026-06-05T02:00:00Z'), reviewerUserId: U.paolo, reviewedAt: at('2026-06-05T03:00:00Z') });
  await estimate(U.elena, 30, 3000000, 30, 'Draft');
  await estimate(U.nadia, 28, 1500000, 20, 'Sent', { sentAt: at('2026-12-15T06:00:00Z') });
  await estimate(U.bea, 52, 5000000, 20, 'ChangesRequested', { sentAt: at('2026-12-11T06:00:00Z'), reviewerUserId: U.paolo, reviewedAt: at('2026-12-12T06:00:00Z'), reviewNote: 'Please confirm the coverage amount; 5,000,000 needs income details.' });

  // Policies with their full schedule (M2): items whose due date has passed are Paid.
  const policy = async (num: string, e: typeof eElena, client: string, agent: string, start: string, beneficiaries: object[]) => {
    const pol = await p.policy.create({
      data: {
        policyNumber: num, estimateId: e.id, clientUserId: client, agentUserId: agent, productName: `${e.termYears}-Year Term Life`,
        coverageAmount: e.coverageAmount, termYears: e.termYears, monthlyPremium: e.monthlyPremium, startDate: day(start), beneficiaries: beneficiaries as Prisma.InputJsonValue,
      },
    });
    const first = day(start);
    const items: Prisma.PremiumScheduleItemCreateManyInput[] = [];
    for (let i = 0; i < e.termYears * 12; i++) {
      const due = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + i, 1));
      const paid = due < day('2026-12-01');
      items.push({ policyId: pol.id, sequence: i + 1, dueDate: due, amount: e.monthlyPremium, status: paid ? 'Paid' : 'Upcoming', paidAt: paid ? new Date(due.getTime() + 2 * 86400000) : null });
    }
    await p.premiumScheduleItem.createMany({ data: items });
    return pol;
  };
  const pElena = await policy('INS-4829', eElena, U.elena, U.maya, '2026-11-01', [{ name: 'Mikhail Rostov', relationship: 'Spouse', sharePercent: 100 }]);
  const pLeo = await policy('INS-4830', eLeo, U.leo, U.maya, '2026-08-01', [{ name: 'Ana Mendoza', relationship: 'Spouse', sharePercent: 100 }]);
  const pCarlo = await policy('INS-4831', eCarlo, U.carlo, U.paolo, '2026-07-01', [{ name: 'Rosa Diaz', relationship: 'Parent', sharePercent: 100 }]);

  // Reward results for November: all four levels with the 199/200 and 599/600 edges, plus an
  // October Gold for Elena so the history has more than one row.
  const history: Record<string, string> = {};
  const result = async (client: string, period: string, points: number, status: Status, when: string, policyId: string | null) => {
    await p.rewardResult.upsert({
      where: { clientUserId_period: { clientUserId: client, period } },
      create: { clientUserId: client, period, points, rewardStatus: status, receivedAt: at(when) },
      update: { points, rewardStatus: status },
    });
    const h = await p.rewardStatusHistory.create({ data: { clientUserId: client, period, rewardStatus: status, points, effectiveFrom: at(when) } });
    history[`${client}/${period}`] = h.id;
    if (policyId) {
      await p.rewardEffect.create({ data: { clientUserId: client, historyId: h.id, kind: 'CollectionExtension', policyId, days: tier(status).extensionDays, reasonLabel: REASON, createdAt: at(when) } });
    }
  };
  await result(U.elena, '2026-10', 450, 'Gold', '2026-11-01T00:05:00Z', null);
  await result(U.elena, '2026-11', 600, 'Platinum', '2026-12-01T00:05:00Z', pElena.id);
  await result(U.leo, '2026-11', 599, 'Gold', '2026-12-01T00:05:00Z', pLeo.id);
  await result(U.nadia, '2026-11', 200, 'Silver', '2026-12-01T00:05:00Z', null);
  await result(U.carlo, '2026-11', 199, 'Bronze', '2026-12-01T00:05:00Z', pCarlo.id);

  // Claims in every status. CLM-1042 is the one in the designs (Under review).
  type CS = 'Draft' | 'Submitted' | 'UnderReview' | 'NeedsInfo' | 'Approved' | 'Paid' | 'Rejected';
  const claim = async (
    num: string, client: string, pol: { id: string }, agent: string, type: 'Death' | 'CriticalIllness' | 'Disability',
    amount: number, status: CS, trail: [CS, string, string?][], extra: Partial<Prisma.ClaimUncheckedCreateInput> = {},
  ) => {
    const c = await p.claim.create({
      data: {
        claimNumber: status === 'Draft' ? null : num, clientUserId: client, policyId: pol.id, claimType: type, eventDate: day('2026-11-20'), amountRequested: new Prisma.Decimal(amount),
        description: `Sample ${type === 'CriticalIllness' ? 'critical illness' : type.toLowerCase()} claim for the demo.`, status,
        assignedAgentUserId: status === 'Draft' ? null : agent, submittedAt: status === 'Draft' ? null : at('2026-12-01T03:00:00Z'), ...extra,
      },
    });
    let from: CS | null = null;
    for (const [to, when, note] of trail) {
      await p.claimEvent.create({ data: { claimId: c.id, actorUserId: to === 'Draft' || to === 'Submitted' ? client : agent, fromStatus: from, toStatus: to, note: note ?? null, createdAt: at(when) } });
      from = to;
    }
    if (status !== 'Draft') {
      await p.claimDocument.create({ data: { claimId: c.id, fileName: 'medical-certificate.pdf', fileSizeBytes: 182340, mimeType: 'application/pdf', uploadedByUserId: client } });
    }
    return c;
  };
  const sub = (s: string): [CS, string][] => [['Draft', '2026-11-30T03:00:00Z'], ['Submitted', s]];
  await claim('CLM-1042', U.elena, pElena, U.maya, 'CriticalIllness', 250000, 'UnderReview', [...sub('2026-12-01T03:00:00Z'), ['UnderReview', '2026-12-02T02:00:00Z']]);
  await claim('CLM-1043', U.leo, pLeo, U.maya, 'Disability', 120000, 'Draft', [['Draft', '2026-12-14T03:00:00Z']]);
  await claim('CLM-1044', U.leo, pLeo, U.maya, 'CriticalIllness', 300000, 'Submitted', sub('2026-12-15T03:00:00Z'));
  await claim('CLM-1045', U.carlo, pCarlo, U.paolo, 'Disability', 80000, 'NeedsInfo', [...sub('2026-12-05T03:00:00Z'), ['UnderReview', '2026-12-06T02:00:00Z'], ['NeedsInfo', '2026-12-07T02:00:00Z', 'Please upload the hospital discharge summary.']]);
  await claim('CLM-1048', U.leo, pLeo, U.maya, 'Disability', 500000, 'Rejected', [...sub('2026-11-25T03:00:00Z'), ['UnderReview', '2026-11-26T02:00:00Z'], ['Rejected', '2026-12-09T02:00:00Z', 'The event happened before the policy start date.']], { decidedAt: at('2026-12-09T02:00:00Z') });

  // Approved and Paid: payout date = approval date + standard days + the client's reward delay.
  const approved = async (num: string, client: string, pol: { id: string }, agent: string, amount: number, status: 'Approved' | 'Paid', approvedOn: string, rewardKey: string, rewardStatus: Status) => {
    const delay = tier(rewardStatus).payoutDelayDays;
    const due = new Date(day(approvedOn).getTime() + (7 + delay) * 86400000);
    const c = await claim(num, client, pol, agent, 'CriticalIllness', amount, status,
      [...sub('2026-11-21T03:00:00Z'), ['UnderReview', '2026-11-22T02:00:00Z'], ['Approved', `${approvedOn}T02:00:00Z`], ...(status === 'Paid' ? ([['Paid', due.toISOString()]] as [CS, string][]) : [])],
      { amountApproved: new Prisma.Decimal(amount), standardProcessingDays: 7, payoutDelayDays: delay, payoutDueDate: due, decidedAt: at(`${approvedOn}T02:00:00Z`), paidAt: status === 'Paid' ? due : null });
    const effect = await p.rewardEffect.create({ data: { clientUserId: client, historyId: history[rewardKey]!, kind: 'PayoutDelay', claimId: c.id, days: delay, reasonLabel: REASON } });
    await p.claim.update({ where: { id: c.id }, data: { rewardEffectId: effect.id } });
  };
  await approved('CLM-1046', U.carlo, pCarlo, U.paolo, 60000, 'Approved', '2026-12-10', `${U.carlo}/2026-11`, 'Bronze');
  await approved('CLM-1047', U.elena, pElena, U.maya, 40000, 'Paid', '2026-11-24', `${U.elena}/2026-10`, 'Gold');

  // The waiting client notified the Admin and both managers (spec 03 section 5.1).
  await p.notification.createMany({
    data: [U.admin, U.managerMarco, U.managerLiza].map((r) => ({
      recipientUserId: r, type: 'NoAgentAvailable' as const, body: 'A new client is waiting for an agent. No agent is available or has room.', relatedUserId: U.rico, createdAt: at('2026-12-15T02:00:01Z'),
    })),
  });
}

// Every listed state exists (T013 Done when). Throws on the first gap.
export async function verify(p: PrismaClient): Promise<void> {
  const want: [string, () => Promise<number>, number][] = [
    ['directory users', () => p.directoryUser.count(), 12],
    ['waiting client in directory', () => p.directoryUser.count({ where: { role: 'Client', reportsTo: null } }), 1],
    ['settings', () => p.setting.count(), 4],
    ['Draft estimate', () => p.estimate.count({ where: { status: 'Draft' } }), 1],
    ['Sent estimate', () => p.estimate.count({ where: { status: 'Sent' } }), 1],
    ['Approved estimates', () => p.estimate.count({ where: { status: 'Approved' } }), 3],
    ['INS-4829 at 1818.88', () => p.policy.count({ where: { policyNumber: 'INS-4829', monthlyPremium: new Prisma.Decimal('1818.88'), coverageAmount: new Prisma.Decimal(2000000), termYears: 20 } }), 1],
    ['INS-4829 schedule', () => p.premiumScheduleItem.count({ where: { policy: { policyNumber: 'INS-4829' } } }), 240],
    ['paid schedule items', () => p.premiumScheduleItem.count({ where: { status: 'Paid' } }).then((n) => (n > 0 ? 1 : 0)), 1],
    ['CLM-1042 under review', () => p.claim.count({ where: { claimNumber: 'CLM-1042', status: 'UnderReview' } }), 1],
    ...(['Draft', 'Submitted', 'UnderReview', 'NeedsInfo', 'Approved', 'Paid', 'Rejected'] as const).map(
      (s): [string, () => Promise<number>, number] => [`claim ${s}`, () => p.claim.count({ where: { status: s } }).then((n) => Math.min(n, 1)), 1],
    ),
    ['Open escalation', () => p.escalation.count({ where: { status: 'Open' } }), 1],
    ['messages', () => p.message.count().then((n) => (n >= 6 ? 1 : 0)), 1],
    ...(['Bronze', 'Silver', 'Gold', 'Platinum'] as const).map(
      (s): [string, () => Promise<number>, number] => [`reward ${s}`, () => p.rewardResult.count({ where: { rewardStatus: s } }).then((n) => Math.min(n, 1)), 1],
    ),
    ['edge 199/200/599/600', () => p.rewardResult.count({ where: { period: '2026-11', points: { in: [199, 200, 599, 600] } } }), 4],
    ['status history', () => p.rewardStatusHistory.count(), 5],
    ['waiting notifications', () => p.notification.count({ where: { type: 'NoAgentAvailable' } }), 3],
  ];
  const wrong: string[] = [];
  for (const [name, q, n] of want) {
    const got = await q();
    if (got !== n) wrong.push(`${name} ${got}/${n}`);
  }
  if (wrong.length) throw new Error(`core seed check failed: ${wrong.join(', ')}`);
}

const isMain = process.argv[1]?.endsWith('seed.ts');
if (isMain) {
  const p = new PrismaClient();
  seed(p)
    .then(() => verify(p))
    .then(() => console.log('core seed: directory, settings, chats, estimates, 3 policies, claims in every status, rewards'))
    .catch((e) => {
      console.error(e instanceof Error ? e.message : e);
      process.exitCode = 1;
    })
    .finally(() => p.$disconnect());
}
