import { Prisma, type Claim, type ClaimDocument, type ClaimEvent, type ClaimStatus, type ClaimType, type PrismaClient, type RewardStatus } from '@prisma/client';
import { AppError } from '../../errors.js';
import { prisma } from '../estimates/service.js';
import { historyOf, manilaToday, rowOn, statusOn } from '../policies/service.js';
import { loadFullRules } from '../rewards/service.js';

// Claims service (T040, T041; stories D1, D2, D3, G5).
// Staff DTOs (toClaimStaff) NEVER include payoutDueDate, payoutDelayDays, or any reward field.

const DAY = 86_400_000;
const dateOnly = (d: Date) => d.toISOString().slice(0, 10);

export type ClaimWithRelations = Claim & {
  policy: { policyNumber: string };
  documents: ClaimDocument[];
  events: ClaimEvent[];
};

// Who made each timeline change (spec 02 D3: "who, when and note"), from the directory copy.
type Names = Map<string, string>;
const actorOf = (userId: string, names: Names) => (names.has(userId) ? { id: userId, fullName: names.get(userId)! } : null);
async function namesFor(p: PrismaClient, claims: ClaimWithRelations[]): Promise<Names> {
  const ids = [...new Set(claims.flatMap((c) => c.events.map((e) => e.actorUserId)))];
  if (ids.length === 0) return new Map();
  const rows = await p.directoryUser.findMany({ where: { userId: { in: ids } }, select: { userId: true, fullName: true } });
  return new Map(rows.map((r) => [r.userId, r.fullName]));
}

export function toClaimClient(c: ClaimWithRelations, names: Names = new Map()) {
  return {
    id: c.id,
    claimNumber: c.claimNumber,
    policyId: c.policyId,
    policyNumber: c.policy.policyNumber,
    claimType: c.claimType,
    eventDate: dateOnly(c.eventDate),
    amountRequested: c.amountRequested.toFixed(2),
    amountApproved: c.amountApproved ? c.amountApproved.toFixed(2) : null,
    description: c.description,
    status: c.status,
    documents: c.documents.map((d) => ({
      id: d.id,
      fileName: d.fileName,
      fileSizeBytes: d.fileSizeBytes,
      mimeType: d.mimeType,
      createdAt: d.createdAt.toISOString(),
    })),
    timeline: c.events.map((e) => ({
      id: e.id,
      fromStatus: e.fromStatus,
      toStatus: e.toStatus,
      note: e.note,
      actor: actorOf(e.actorUserId, names),
      createdAt: e.createdAt.toISOString(),
    })),
    payoutDueDate: c.payoutDueDate ? dateOnly(c.payoutDueDate) : null,
    payoutDelayDays: c.payoutDelayDays,
    reasonLabel: c.payoutDelayDays > 0 ? 'Based on your Rewards activity' : null,
    submittedAt: c.submittedAt?.toISOString() ?? null,
    decidedAt: c.decidedAt?.toISOString() ?? null,
    createdAt: c.createdAt.toISOString(),
  };
}

/** Staff view: NEVER includes payoutDueDate, payoutDelayDays, or reward fields. */
export function toClaimStaff(c: ClaimWithRelations, clientName: string, names: Names = new Map()) {
  return {
    id: c.id,
    claimNumber: c.claimNumber ?? 'DRAFT',
    client: { id: c.clientUserId, fullName: clientName },
    policyNumber: c.policy.policyNumber,
    claimType: c.claimType,
    eventDate: dateOnly(c.eventDate),
    amountRequested: c.amountRequested.toFixed(2),
    amountApproved: c.amountApproved ? c.amountApproved.toFixed(2) : null,
    description: c.description,
    status: c.status,
    documents: c.documents.map((d) => ({
      id: d.id,
      fileName: d.fileName,
      fileSizeBytes: d.fileSizeBytes,
      mimeType: d.mimeType,
      createdAt: d.createdAt.toISOString(),
    })),
    timeline: c.events.map((e) => ({
      id: e.id,
      fromStatus: e.fromStatus,
      toStatus: e.toStatus,
      note: e.note,
      actor: actorOf(e.actorUserId, names),
      createdAt: e.createdAt.toISOString(),
    })),
    // Spec 02 D3: the agent sees the approval date (decidedAt), never the payout date.
    submittedAt: c.submittedAt?.toISOString() ?? null,
    decidedAt: c.decidedAt?.toISOString() ?? null,
    createdAt: c.createdAt.toISOString(),
  };
}

const claimInclude = {
  policy: { select: { policyNumber: true } },
  documents: { orderBy: { createdAt: 'asc' as const } },
  events: { orderBy: { createdAt: 'asc' as const } },
};

// Spec 02 D1: an Active policy (checked when the claim is filed), an event date not in the future,
// and an amount not above the coverage. The amount must also be whole centavos: the database keeps
// 2 decimals, so 0.001 would round to 0 and fail its check with a 500.
// An event before the policy's start date is refused: the policy did not cover it yet. D1 left this
// open (BUG-2026-12-24-7); this is the team's pick for now (BUG-2026-12-25-1), easy to undo here.
function checkClaimInput(
  policy: { status: string; coverageAmount: unknown; startDate: Date },
  eventDt: Date,
  amount: number,
  now: Date,
  filing: boolean,
) {
  if (filing && policy.status !== 'Active') throw new AppError('VALIDATION', 'Claims can only be filed on an active policy');
  if (eventDt > manilaToday(now)) throw new AppError('VALIDATION', 'Event date cannot be in the future');
  if (eventDt < policy.startDate) {
    throw new AppError('VALIDATION', `The event date is before your policy started on ${policy.startDate.toISOString().slice(0, 10)}, so it is not covered`);
  }
  if (amount < 0.01 || Math.abs(Math.round(amount * 100) - amount * 100) > 1e-6) {
    throw new AppError('VALIDATION', 'Enter an amount of at least 0.01 with up to 2 decimals');
  }
  if (amount > Number(policy.coverageAmount)) {
    throw new AppError('VALIDATION', 'Amount requested cannot exceed policy coverage');
  }
}

export async function createClaim(
  clientUserId: string,
  input: { policyId: string; claimType: ClaimType; eventDate: string; amountRequested: number; description: string },
  now = new Date(),
) {
  const p = await prisma();
  const policy = await p.policy.findUnique({ where: { id: input.policyId } });
  if (!policy || policy.clientUserId !== clientUserId) throw new AppError('NOT_FOUND', 'Policy not found');

  const eventDt = new Date(`${input.eventDate}T00:00:00.000Z`);
  checkClaimInput(policy, eventDt, input.amountRequested, now, true);

  return createDraft(p, clientUserId, input, eventDt);
}

const FIRST_CLAIM_NUMBER = 1042;

const isUnique = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

/** Next display number, `CLM-` + the highest number so far plus one (spec 04: CLM-1042 first). */
async function nextClaimNumber(tx: Prisma.TransactionClient): Promise<string> {
  const rows = await tx.$queryRaw<{ n: number | null }[]>`
    SELECT MAX(CAST(SUBSTRING(claim_number FROM 5) AS INTEGER)) AS n FROM claims WHERE claim_number ~ '^CLM-[0-9]+$'`;
  const max = rows[0]?.n;
  return `CLM-${max == null ? FIRST_CLAIM_NUMBER : Number(max) + 1}`;
}

async function createDraft(
  p: PrismaClient,
  clientUserId: string,
  input: { policyId: string; claimType: ClaimType; amountRequested: number; description: string },
  eventDt: Date,
) {
  const claim = await p.$transaction(async (tx) => {
    const created = await tx.claim.create({
      data: {
        clientUserId,
        policyId: input.policyId,
        claimType: input.claimType,
        eventDate: eventDt,
        amountRequested: input.amountRequested,
        description: input.description,
        status: 'Draft',
      },
    });
    await tx.claimEvent.create({
      data: { claimId: created.id, actorUserId: clientUserId, fromStatus: null, toStatus: 'Draft' },
    });
    return tx.claim.findUniqueOrThrow({ where: { id: created.id }, include: claimInclude });
  });

  return toClaimClient(claim, await namesFor(p, [claim]));
}

/** The client's open claims (Submitted, Under review, Needs info), newest first, for the dashboard (F4). */
export async function openClaimsOf(clientUserId: string) {
  const p = await prisma();
  const rows = await p.claim.findMany({
    where: { clientUserId, status: { in: ['Submitted', 'UnderReview', 'NeedsInfo'] } },
    orderBy: { createdAt: 'desc' },
    take: 5,
    include: claimInclude,
  });
  const names = await namesFor(p, rows);
  return rows.map((r) => toClaimClient(r, names));
}

export async function listClientClaims(clientUserId: string) {
  const p = await prisma();
  const rows = await p.claim.findMany({
    where: { clientUserId },
    orderBy: { createdAt: 'desc' },
    include: claimInclude,
  });
  const names = await namesFor(p, rows);
  return {
    items: rows.map((r) => toClaimClient(r, names)),
    counts: {
      total: rows.length,
      open: rows.filter((r) => ['Submitted', 'UnderReview', 'NeedsInfo'].includes(r.status)).length,
      approved: rows.filter((r) => r.status === 'Approved' || r.status === 'Paid').length,
      rejected: rows.filter((r) => r.status === 'Rejected').length,
    },
  };
}

export async function getClientClaim(clientUserId: string, id: string) {
  const p = await prisma();
  const c = await p.claim.findUnique({ where: { id }, include: claimInclude });
  if (!c || c.clientUserId !== clientUserId) throw new AppError('NOT_FOUND', 'Claim not found');
  return toClaimClient(c, await namesFor(p, [c]));
}

export async function updateClientClaim(
  clientUserId: string,
  id: string,
  input: { claimType?: ClaimType; eventDate?: string; amountRequested?: number; description?: string },
  now = new Date(),
) {
  const p = await prisma();
  const c = await p.claim.findUnique({ where: { id }, include: { policy: true } });
  if (!c || c.clientUserId !== clientUserId) throw new AppError('NOT_FOUND', 'Claim not found');
  if (c.status !== 'Draft' && c.status !== 'NeedsInfo') {
    throw new AppError('INVALID_STATE', 'Claim can only be edited in Draft or NeedsInfo');
  }
  const eventDt = input.eventDate ? new Date(`${input.eventDate}T00:00:00.000Z`) : c.eventDate;
  const amt = input.amountRequested ?? Number(c.amountRequested);
  checkClaimInput(c.policy, eventDt, amt, now, false);

  // Conditional on the status read above, like every status move: an edit that races the client's
  // own reply (Needs info to Under review) or a submit must not change a claim the agent now holds.
  const moved = await p.claim.updateMany({
    where: { id, status: c.status },
    data: {
      ...(input.claimType ? { claimType: input.claimType } : {}),
      ...(input.eventDate ? { eventDate: eventDt } : {}),
      ...(input.amountRequested !== undefined ? { amountRequested: input.amountRequested } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
    },
  });
  if (moved.count !== 1) throw new AppError('INVALID_STATE', CHANGED);
  const updated = await p.claim.findUniqueOrThrow({ where: { id }, include: claimInclude });
  return toClaimClient(updated, await namesFor(p, [updated]));
}

const MAX_CLAIM_DOCUMENTS = 10;

export async function addClaimDocument(
  clientUserId: string,
  id: string,
  doc: { fileName: string; fileSizeBytes: number; mimeType: string },
) {
  const p = await prisma();
  const c = await p.claim.findUnique({ where: { id } });
  if (!c || c.clientUserId !== clientUserId) throw new AppError('NOT_FOUND', 'Claim not found');
  // Documents belong to the claim the client is still writing (or answering, when the agent asks
  // for more information). A decided claim stays as it was decided.
  if (c.status !== 'Draft' && c.status !== 'NeedsInfo') {
    throw new AppError('INVALID_STATE', 'Documents can only be added while the claim is a Draft or needs more information');
  }
  if ((await p.claimDocument.count({ where: { claimId: id } })) >= MAX_CLAIM_DOCUMENTS) {
    throw new AppError('VALIDATION', `A claim can have at most ${MAX_CLAIM_DOCUMENTS} documents`);
  }
  const created = await p.claimDocument.create({
    data: { claimId: id, uploadedByUserId: clientUserId, ...doc },
  });
  return {
    id: created.id,
    fileName: created.fileName,
    fileSizeBytes: created.fileSizeBytes,
    mimeType: created.mimeType,
    createdAt: created.createdAt.toISOString(),
  };
}

// Two requests can read the same status and both pass the checks above. Each move is therefore
// conditional on the status that was read: the second finds no row and stops, so a claim never gets
// two decisions (Rejected, then Approved) or a duplicate history line.
const CHANGED = 'This claim changed while you were working on it. Reload to see where it is now.';
async function moveClaim(tx: Prisma.TransactionClient, id: string, from: ClaimStatus, data: Record<string, unknown>): Promise<boolean> {
  const r = await tx.claim.updateMany({ where: { id, status: from }, data });
  return r.count === 1;
}

export async function submitClaim(clientUserId: string, id: string) {
  const p = await prisma();
  const c = await p.claim.findUnique({ where: { id }, include: claimInclude });
  if (!c || c.clientUserId !== clientUserId) throw new AppError('NOT_FOUND', 'Claim not found');
  if (c.status === 'Submitted') return toClaimClient(c, await namesFor(p, [c])); // idempotent
  if (c.status !== 'Draft') throw new AppError('INVALID_STATE', 'Only Draft claims can be submitted');
  // A draft can wait while its policy lapses or is cancelled: D1 files claims on an active policy,
  // so the check that ran when the draft was created runs again at submit.
  const policy = await p.policy.findUnique({ where: { id: c.policyId }, select: { status: true } });
  if (policy?.status !== 'Active') {
    throw new AppError('VALIDATION', 'This policy is no longer active, so the claim cannot be submitted. Ask your agent for help.');
  }

  // Submit creates the CLM- number (spec 02 D1, spec 04). Two claims submitted at once can read the
  // same next number: the unique index rejects the second, which then retries with a fresh number.
  const agent = (await p.directoryUser.findUnique({ where: { userId: clientUserId }, select: { reportsTo: true } }))?.reportsTo ?? null;
  for (let attempt = 1; ; attempt++) {
    try {
      const updated = await p.$transaction(async (tx) => {
        // A repeated submit that lost the race is still a success: the claim is Submitted.
        const data = { status: 'Submitted', submittedAt: new Date(), claimNumber: await nextClaimNumber(tx), assignedAgentUserId: agent };
        if (await moveClaim(tx, id, 'Draft', data)) {
          await tx.claimEvent.create({ data: { claimId: id, actorUserId: clientUserId, fromStatus: 'Draft', toStatus: 'Submitted' } });
        }
        return tx.claim.findUniqueOrThrow({ where: { id }, include: claimInclude });
      });
      return toClaimClient(updated, await namesFor(p, [updated]));
    } catch (err) {
      if (attempt >= 5 || !isUnique(err)) throw err;
    }
  }
}

export async function replyClaim(clientUserId: string, id: string, note: string) {
  const p = await prisma();
  const c = await p.claim.findUnique({ where: { id } });
  if (!c || c.clientUserId !== clientUserId) throw new AppError('NOT_FOUND', 'Claim not found');
  if (c.status !== 'NeedsInfo') throw new AppError('INVALID_STATE', 'Claim is not awaiting information');

  const updated = await p.$transaction(async (tx) => {
    if (!(await moveClaim(tx, id, 'NeedsInfo', { status: 'UnderReview' }))) throw new AppError('INVALID_STATE', CHANGED);
    await tx.claimEvent.create({
      data: { claimId: id, actorUserId: clientUserId, fromStatus: 'NeedsInfo', toStatus: 'UnderReview', note },
    });
    return tx.claim.findUniqueOrThrow({ where: { id }, include: claimInclude });
  });
  return toClaimClient(updated, await namesFor(p, [updated]));
}

// Agent decisions: whole centavos (the column keeps 2 decimals) and the contract's note limit.
const wholeCentavos = (amount: number) => Math.abs(Math.round(amount * 100) - amount * 100) <= 1e-6;
const NOTE_MAX = 1000;

export function computePayoutDates(params: {
  approvalDate: Date;
  standardProcessingDays: number;
  history: { rewardStatus: RewardStatus; effectiveFrom: Date }[];
  rules: { tiers: { status: RewardStatus; payoutDelayDays: number }[]; applyEffects: boolean };
}) {
  const status = statusOn(params.history, params.approvalDate);
  const tierDelay = params.rules.tiers.find((t) => t.status === status)?.payoutDelayDays ?? 0;
  const payoutDelayDays = params.rules.applyEffects ? tierDelay : 0;
  const payoutDueDate = new Date(params.approvalDate.getTime() + (params.standardProcessingDays + payoutDelayDays) * DAY);
  return { status, payoutDelayDays, payoutDueDate };
}

export async function listAgentClaims(agentUserId: string, status?: ClaimStatus) {
  const p = await prisma();
  const clients = await p.directoryUser.findMany({
    where: { role: 'Client', reportsTo: agentUserId },
    select: { userId: true, fullName: true },
  });
  const names = new Map(clients.map((c) => [c.userId, c.fullName]));
  const rows = await p.claim.findMany({
    where: {
      clientUserId: { in: clients.map((c) => c.userId) },
      status: status ?? { not: 'Draft' },
    },
    orderBy: { createdAt: 'desc' },
    include: claimInclude,
  });
  const actors = await namesFor(p, rows);
  return { items: rows.map((r) => toClaimStaff(r, names.get(r.clientUserId) ?? 'Client', actors)) };
}

export async function getAgentClaim(agentUserId: string, id: string) {
  const p = await prisma();
  const c = await p.claim.findUnique({ where: { id }, include: claimInclude });
  if (!c || c.status === 'Draft') throw new AppError('NOT_FOUND', 'Claim not found');
  const client = await p.directoryUser.findUnique({ where: { userId: c.clientUserId } });
  if (!client || client.reportsTo !== agentUserId) throw new AppError('NOT_FOUND', 'Claim not found');
  return toClaimStaff(c, client.fullName, await namesFor(p, [c]));
}

// The agent sees these on web and phone, usually because the claim moved on in another tab or was
// decided by someone else. "Invalid state for Reject" said nothing an agent could act on.
const STATUS_WORDS: Record<ClaimStatus, string> = {
  Draft: 'a draft',
  Submitted: 'submitted',
  UnderReview: 'under review',
  NeedsInfo: 'waiting for the client',
  Approved: 'approved',
  Rejected: 'rejected',
  Paid: 'paid',
};
const notNow = (status: ClaimStatus, action: string) =>
  `This claim is ${STATUS_WORDS[status]} now, so you can't ${action}. Reload to see where it is now.`;

export async function decideClaim(
  agentUserId: string,
  id: string,
  input: { action: 'StartReview' | 'Approve' | 'RequestInfo' | 'Reject' | 'MarkPaid'; amountApproved?: number; note?: string },
  now = new Date(),
) {
  const p: PrismaClient = await prisma();
  const c = await p.claim.findUnique({ where: { id }, include: claimInclude });
  if (!c || c.status === 'Draft') throw new AppError('NOT_FOUND', 'Claim not found');
  const client = await p.directoryUser.findUnique({ where: { userId: c.clientUserId } });
  if (!client || client.reportsTo !== agentUserId) throw new AppError('NOT_FOUND', 'Claim not found');

  if (input.action === 'RequestInfo' || input.action === 'Reject') {
    if (!input.note?.trim()) throw new AppError('VALIDATION', 'A note is required');
  }
  // Contract ClaimDecisionRequest: a note of at most 1000 characters (the route allowed 2000).
  if ((input.note?.trim().length ?? 0) > NOTE_MAX) throw new AppError('VALIDATION', `Keep the note to ${NOTE_MAX} characters or fewer`);

  let toStatus: ClaimStatus;
  let extraData: Record<string, unknown> = {};
  // The status history row behind a payout delay, logged as a PayoutDelay effect (spec 02 G5, spec 04).
  let delayCause: { historyId: string; days: number } | null = null;

  if (input.action === 'StartReview') {
    if (c.status !== 'Submitted') throw new AppError('INVALID_STATE', notNow(c.status, 'start a review'));
    toStatus = 'UnderReview';
  } else if (input.action === 'RequestInfo') {
    if (c.status !== 'Submitted' && c.status !== 'UnderReview') throw new AppError('INVALID_STATE', notNow(c.status, 'ask for more information'));
    toStatus = 'NeedsInfo';
  } else if (input.action === 'Reject') {
    if (c.status !== 'Submitted' && c.status !== 'UnderReview') throw new AppError('INVALID_STATE', notNow(c.status, 'reject it'));
    toStatus = 'Rejected';
  } else if (input.action === 'MarkPaid') {
    if (c.status !== 'Approved') throw new AppError('INVALID_STATE', notNow(c.status, 'mark it paid'));
    toStatus = 'Paid';
  } else {
    // Approve
    if (c.status !== 'Submitted' && c.status !== 'UnderReview') throw new AppError('INVALID_STATE', notNow(c.status, 'approve it'));
    const amt = input.amountApproved ?? Number(c.amountRequested);
    if (amt <= 0 || amt > Number(c.amountRequested)) {
      throw new AppError('VALIDATION', 'Approved amount must be positive and at most the requested amount');
    }
    // Whole centavos, as for the requested amount: the column keeps 2 decimals, so 0.001 was
    // stored as an approval of 0.00.
    if (!wholeCentavos(amt)) throw new AppError('VALIDATION', 'Enter an amount with up to 2 decimals');
    const approvalDate = manilaToday(now);
    const [procRow, history, rules] = await Promise.all([
      p.setting.findUnique({ where: { key: 'claims.processing' } }),
      historyOf(p, c.clientUserId),
      loadFullRules(p),
    ]);
    const standardProcessingDays = Number((procRow?.value as { standardProcessingDays?: number } | undefined)?.standardProcessingDays ?? 7);
    const payout = computePayoutDates({ approvalDate, standardProcessingDays, history, rules });
    const cause = rowOn(history, approvalDate);
    if (payout.payoutDelayDays > 0 && cause) delayCause = { historyId: cause.id, days: payout.payoutDelayDays };
    toStatus = 'Approved';
    extraData = {
      amountApproved: amt,
      standardProcessingDays,
      payoutDelayDays: payout.payoutDelayDays,
      payoutDueDate: payout.payoutDueDate,
    };
  }
  // Claim has no rewardStatusAtApproval column: passing one made Prisma reject every approval.
  if (toStatus === 'Approved' || toStatus === 'Rejected') extraData.decidedAt = now;
  if (toStatus === 'Paid') extraData.paidAt = now;

  const updated = await p.$transaction(async (tx) => {
    if (!(await moveClaim(tx, id, c.status, { status: toStatus, ...extraData }))) throw new AppError('INVALID_STATE', CHANGED);
    await tx.claimEvent.create({
      data: { claimId: id, actorUserId: agentUserId, fromStatus: c.status, toStatus, note: input.note?.trim() ?? null },
    });
    if (delayCause) {
      const effect = await tx.rewardEffect.create({
        data: {
          clientUserId: c.clientUserId,
          historyId: delayCause.historyId,
          kind: 'PayoutDelay',
          claimId: id,
          days: delayCause.days,
          reasonLabel: 'Based on your Rewards activity',
        },
      });
      await tx.claim.update({ where: { id }, data: { rewardEffectId: effect.id } });
    }
    return tx.claim.findUniqueOrThrow({ where: { id }, include: claimInclude });
  });

  return toClaimStaff(updated, client.fullName, await namesFor(p, [updated]));
}
