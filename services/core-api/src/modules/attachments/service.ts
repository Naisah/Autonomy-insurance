import { createHash, randomUUID } from 'node:crypto';
import type { Actor } from '../../access/can.js';
import { AppError } from '../../errors.js';
import { chatEvents } from '../chat/events.js';
import { messageDtos, openConversation, prisma, type MessageDto } from '../chat/service.js';
import { uuidv7 } from '../chat/uuid.js';
import { cleanName, mimeOfDb, sniff, type AllowedMime } from './sniff.js';
import { fileStore } from './store.js';

// Chat attachments (T033b, story B5, spec 03 section 7). Same write rule as a text message.
// Order: store the object, then message + attachment rows in one transaction, then emit.
// File names and bytes are never logged, and files never go to the AI module.

export const MAX_BYTES = 5_242_880;
export const CAPTION_MAX = 2000;
export const UPLOADS_PER_HOUR = 20;

/** A rejected file: answered as 400 VALIDATION with `error.fields.file`. */
export class FileRejected extends Error {
  constructor(readonly reason: 'FILE_TOO_LARGE' | 'FILE_TYPE_NOT_ALLOWED') {
    super(reason === 'FILE_TOO_LARGE' ? 'Files can be at most 5 MB' : 'Only JPEG, PNG or PDF files are allowed');
  }
}

const recent = new Map<string, number[]>();
/** Counts one upload attempt; the 21st in an hour is RATE_LIMITED. */
export function countUpload(userId: string, now = Date.now()): void {
  const hourAgo = now - 3_600_000;
  const list = (recent.get(userId) ?? []).filter((t) => t > hourAgo);
  if (list.length >= UPLOADS_PER_HOUR) {
    recent.set(userId, list);
    throw new AppError('RATE_LIMITED', 'Too many uploads. Try again later.');
  }
  list.push(now);
  recent.set(userId, list);
}
export function resetUploadCounts(): void {
  recent.clear();
}

export interface UploadInput {
  conversationId: string;
  clientMessageId: string;
  caption: string;
  fileName: string;
  declaredMime: string;
  bytes: Buffer;
}

function isUniqueViolation(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { code?: string }).code === 'P2002';
}

export async function uploadAttachment(actor: Actor, input: UploadInput): Promise<{ message: MessageDto; created: boolean }> {
  const conv = await openConversation(actor, input.conversationId, 'write');
  const p = await prisma();
  const key = {
    conversationId_senderUserId_clientMessageId: { conversationId: conv.id, senderUserId: actor.userId, clientMessageId: input.clientMessageId },
  };
  const existing = await p.message.findUnique({ where: key, include: { attachment: true } });
  if (existing) return { message: (await messageDtos([existing]))[0]!, created: false };

  if (input.bytes.length > MAX_BYTES) throw new FileRejected('FILE_TOO_LARGE');
  const kind = sniff(input.bytes, input.declaredMime, input.fileName);
  if (!kind) throw new FileRejected('FILE_TYPE_NOT_ALLOWED');

  const attachmentId = randomUUID();
  const storageKey = `conv/${conv.id}/${attachmentId}`;
  const store = fileStore();
  await store.put(storageKey, input.bytes, kind.mime);
  try {
    const row = await p.$transaction(async (tx) => {
      const msg = await tx.message.create({
        data: { id: uuidv7(), conversationId: conv.id, senderUserId: actor.userId, kind: 'Attachment', body: input.caption, clientMessageId: input.clientMessageId },
      });
      await tx.messageAttachment.create({
        data: {
          id: attachmentId,
          messageId: msg.id,
          conversationId: conv.id,
          uploadedByUserId: actor.userId,
          fileName: cleanName(input.fileName),
          mimeType: kind.db,
          sizeBytes: input.bytes.length,
          storageKey,
          sha256: createHash('sha256').update(input.bytes).digest('hex'),
        },
      });
      return tx.message.findUniqueOrThrow({ where: { id: msg.id }, include: { attachment: true } });
    });
    const message = (await messageDtos([row]))[0]!;
    chatEvents.emit('message', { conversationId: conv.id, message, senderUserId: actor.userId });
    return { message, created: true };
  } catch (e) {
    await store.delete(storageKey).catch(() => undefined);
    if (isUniqueViolation(e)) {
      const again = await p.message.findUnique({ where: key, include: { attachment: true } });
      if (again) return { message: (await messageDtos([again]))[0]!, created: false };
    }
    throw e;
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The file for someone who may read its conversation. Anyone else, Admin included, gets 404. */
export async function attachmentContent(actor: Actor, attachmentId: string): Promise<{ bytes: Buffer; mime: AllowedMime; fileName: string }> {
  const notFound = new AppError('NOT_FOUND', 'Not found');
  if (actor.role === 'Admin' || !UUID.test(attachmentId)) throw notFound;
  const p = await prisma();
  const att = await p.messageAttachment.findUnique({ where: { id: attachmentId } });
  if (!att) throw notFound;
  try {
    await openConversation(actor, att.conversationId, 'read');
  } catch (e) {
    if (e instanceof AppError && (e.code === 'FORBIDDEN' || e.code === 'NOT_FOUND')) throw notFound;
    throw e;
  }
  const bytes = await fileStore().get(att.storageKey);
  if (!bytes) throw notFound;
  return { bytes, mime: mimeOfDb(att.mimeType), fileName: att.fileName };
}
