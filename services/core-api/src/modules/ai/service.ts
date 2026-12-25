import type { PrismaClient } from '@prisma/client';
import { AppError } from '../../errors.js';
import { prisma } from '../estimates/service.js';
import { checkReply } from './filter.js';
import { loadKnowledge, retrieve } from './knowledge.js';
import { IDK, type AiProvider, type Turn } from './provider.js';
import { guardQuestion } from './guard.js';

// AI chat (T042, story E1). Private to the owning client. 20 messages per client per hour.

export const HOURLY_LIMIT = 20;
const HISTORY = 10;
const NO_MATCH = "I can't help with that, but your agent can. Tap Talk to my agent.";

type Row = { id: string; role: 'User' | 'Assistant'; body: string; refused: boolean; createdAt: Date };
export const toAiMessage = (m: Row) => ({ id: m.id, role: m.role, body: m.body, refused: m.refused, createdAt: m.createdAt.toISOString() });

export async function conversationOf(p: PrismaClient, clientUserId: string) {
  return p.aiConversation.upsert({ where: { clientUserId }, update: {}, create: { clientUserId } });
}

export async function getConversation(clientUserId: string) {
  const p = await prisma();
  const conv = await conversationOf(p, clientUserId);
  const rows = await p.aiMessage.findMany({ where: { aiConversationId: conv.id }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
  return { id: conv.id, messages: rows.map(toAiMessage) };
}

export async function clear(clientUserId: string) {
  const p = await prisma();
  const conv = await p.aiConversation.findUnique({ where: { clientUserId } });
  if (!conv) return;
  await p.aiMessage.deleteMany({ where: { aiConversationId: conv.id } });
  await p.aiConversation.update({ where: { id: conv.id }, data: { unknownCount: 0 } });
}

const isIdk = (s: string) => /\bi don'?t know\b/i.test(s);

/** onProviderError hears why the provider failed (never the message text), so a bad key or a
 * provider outage shows in the server log instead of only as FAQ answers. */
export async function ask(provider: AiProvider, clientUserId: string, body: string, now = new Date(), onProviderError?: (reason: string) => void) {
  const p = await prisma();
  const conv = await conversationOf(p, clientUserId);
  const recent = await p.aiMessage.count({
    where: { aiConversationId: conv.id, role: 'User', createdAt: { gt: new Date(now.getTime() - 3600_000) } },
  });
  if (recent >= HOURLY_LIMIT) throw new AppError('RATE_LIMITED', 'You can send 20 messages an hour to the assistant. Try again later.');

  const kb = loadKnowledge();
  const passages = retrieve(body, kb);
  const past = await p.aiMessage.findMany({ where: { aiConversationId: conv.id }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: HISTORY });
  const history: Turn[] = [...past.reverse().map((m) => ({ role: m.role, body: m.body })), { role: 'User', body }];

  let text: string;
  let source: 'model' | 'fallback' = 'model';
  const guarded = guardQuestion(body);
  try {
    text = guarded ?? (await provider.reply(history, passages));
  } catch (e) {
    // Provider down or rate-limited: answer from the knowledge base so the demo never breaks.
    onProviderError?.(e instanceof Error ? e.message : 'unknown error');
    source = 'fallback';
    text = passages[0]?.body ?? NO_MATCH;
  }
  const checked = checkReply(text, kb);
  const unknown = !checked.refused && (isIdk(checked.body) || (source === 'fallback' && !passages.length));

  const userMessage = await p.aiMessage.create({ data: { aiConversationId: conv.id, role: 'User', body, createdAt: now } });
  const reply = await p.aiMessage.create({
    data: { aiConversationId: conv.id, role: 'Assistant', body: checked.body, refused: checked.refused, createdAt: new Date(now.getTime() + 1) },
  });
  const updated = await p.aiConversation.update({ where: { id: conv.id }, data: { unknownCount: unknown ? { increment: 1 } : 0 } });
  return { userMessage: toAiMessage(userMessage), reply: toAiMessage(reply), handoffSuggested: updated.unknownCount >= 2, source };
}

export { IDK };
