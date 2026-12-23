import multipart from '@fastify/multipart';
import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { allowRoles, type Actor } from '../../access/can.js';
import { AppError } from '../../errors.js';
import authPlugin, { type AuthPluginOptions } from '../../plugins/auth/index.js';
import { attachmentContent, CAPTION_MAX, countUpload, FileRejected, MAX_BYTES, uploadAttachment } from './service.js';

// Chat attachment routes (T033b, contract sendAttachment and getAttachmentContent).

const IdParams = z.object({ id: z.string() });
const Fields = z.object({
  clientMessageId: z.string().min(1).max(64),
  body: z.string().max(CAPTION_MAX).default(''),
});

function actorOf(req: FastifyRequest): Actor {
  if (!req.actor) throw new AppError('UNAUTHORIZED', 'Sign in again');
  return req.actor;
}

/** RFC 6266 header: an ASCII fallback plus the UTF-8 name. */
export function disposition(kind: 'inline' | 'attachment', fileName: string): string {
  const ascii = fileName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

export function attachmentRoutes(authOptions: AuthPluginOptions = {}): FastifyPluginAsync {
  return async (app) => {
    await app.register(authPlugin, authOptions);
    // One file, a few small fields; the limit is enforced while the file streams in.
    await app.register(multipart, { limits: { fileSize: MAX_BYTES, files: 1, fields: 4, fieldSize: 8192, parts: 6 } });

    app.post(
      '/conversations/:id/attachments',
      { preHandler: [app.authenticateUser, allowRoles('Client', 'Agent')] },
      async (req, reply) => {
        const { id } = IdParams.parse(req.params);
        const actor = actorOf(req);
        if (!req.isMultipart()) throw new AppError('VALIDATION', 'Invalid request');
        countUpload(actor.userId);

        const fields: Record<string, string> = {};
        let file: { name: string; mime: string; bytes: Buffer } | null = null;
        let tooLarge = false;
        try {
          for await (const part of req.parts()) {
            if (part.type === 'file') {
              if (part.fieldname !== 'file' || file) {
                await part.toBuffer().catch(() => undefined);
                continue;
              }
              const bytes = await part.toBuffer();
              if (part.file.truncated) tooLarge = true;
              file = { name: part.filename ?? '', mime: part.mimetype ?? '', bytes };
            } else if (typeof part.value === 'string') {
              fields[part.fieldname] = part.value;
            }
          }
        } catch (e) {
          if ((e as { code?: string }).code === 'FST_REQ_FILE_TOO_LARGE') tooLarge = true;
          else throw new AppError('VALIDATION', 'Invalid request');
        }
        const f = Fields.parse(fields);
        try {
          if (tooLarge) throw new FileRejected('FILE_TOO_LARGE');
          if (!file || file.bytes.length === 0) throw new FileRejected('FILE_TYPE_NOT_ALLOWED');
          const res = await uploadAttachment(actor, {
            conversationId: id,
            clientMessageId: f.clientMessageId,
            caption: f.body,
            fileName: file.name,
            declaredMime: file.mime,
            bytes: file.bytes,
          });
          return reply.code(201).send(res.message);
        } catch (e) {
          if (!(e instanceof FileRejected)) throw e;
          return reply.code(400).send({ error: { code: 'VALIDATION', message: e.message, fields: { file: e.reason }, requestId: req.id } });
        }
      },
    );

    // Admin is refused by role before any lookup (403 for every id, as on the other chat routes and
    // per x-roles), so a file's existence is never revealed. Others without access get 404.
    app.get('/attachments/:id/content', { preHandler: [app.authenticateUser, allowRoles('Client', 'Agent', 'Manager')] }, async (req, reply) => {
      const { id } = IdParams.parse(req.params);
      const file = await attachmentContent(actorOf(req), id);
      return reply
        .header('content-type', file.mime)
        .header('x-content-type-options', 'nosniff')
        .header('cache-control', 'private, no-store')
        .header('content-disposition', disposition(file.mime === 'application/pdf' ? 'attachment' : 'inline', file.fileName))
        .send(file.bytes);
    });
  };
}

export default attachmentRoutes();
