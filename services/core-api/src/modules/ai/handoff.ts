import type { PrismaClient } from '@prisma/client';
import { chatEvents } from '../chat/events.js';
import { ensureConversation, messageDtos } from '../chat/service.js';
import { uuidv7 } from '../chat/uuid.js';
import { prisma } from '../estimates/service.js';
import { conversationOf } from './service.js';

// Handoff (T043, story E2): one summary message (kind Handoff) in the client's chat, built from
// the client's recent questions. The agent sees only this summary, never the AI transcript.

const LAST = 6;
const MAX_QUESTION = 200;

export function summarize(questions: string[]): string {
  if (!questions.length) return 'The client asked to talk to their agent from the AI assistant.';
  const lines = questions.map((q) => `- ${q.length > MAX_QUESTION ? `${q.slice(0, MAX_QUESTION - 1)}…` : q}`);
  return `The client asked to talk to their agent from the AI assistant. Their recent questions:\n${lines.join('\n')}`;
}

export async function handoff(clientUserId: string) {
  const p: PrismaClient = await prisma();
  const conv = await conversationOf(p, clientUserId);
  const recent = await p.aiMessage.findMany({ where: { aiConversationId: conv.id }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: LAST });
  const questions = recent.reverse().filter((m) => m.role === 'User').map((m) => m.body.trim());
  const chat = await ensureConversation(clientUserId);
  const row = await p.message.create({
    data: { id: uuidv7(), conversationId: chat.id, senderUserId: null, kind: 'Handoff', body: summarize(questions) },
    include: { attachment: true },
  });
  await p.aiConversation.update({ where: { id: conv.id }, data: { unknownCount: 0 } });
  const message = (await messageDtos([row]))[0]!;
  chatEvents.emit('message', { conversationId: chat.id, message, senderUserId: null });
  const me = await p.directoryUser.findUnique({ where: { userId: clientUserId }, select: { reportsTo: true } });
  return { message, agentStatus: me?.reportsTo ? ('Assigned' as const) : ('Waiting' as const) };
}
