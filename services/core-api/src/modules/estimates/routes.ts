import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { allowRoles, type Actor } from '../../access/can.js';
import { AppError } from '../../errors.js';
import authPlugin, { type AuthPluginOptions } from '../../plugins/auth/index.js';
import { LIMITS, breakdown } from './premium.js';
import { create, currentRate, duplicate, list, ownEstimate, send, toEstimateDto, update } from './service.js';

// Client estimate routes (T036, contract tag Estimates).

export const EstimateInput = z.object({
  age: z.number({ invalid_type_error: 'Enter your age' }).int().min(LIMITS.ageMin, 'Age must be 18 to 65').max(LIMITS.ageMax, 'Age must be 18 to 65'),
  coverageAmount: z
    .number({ invalid_type_error: 'Enter a coverage amount' })
    .int('Coverage must be whole pesos')
    .min(LIMITS.coverageMin, 'Coverage must be ₱500,000 to ₱20,000,000')
    .max(LIMITS.coverageMax, 'Coverage must be ₱500,000 to ₱20,000,000'),
  termYears: z.union([z.literal(10), z.literal(20), z.literal(30)], { errorMap: () => ({ message: 'Term must be 10, 20 or 30 years' }) }),
});
const IdParams = z.object({ id: z.string().uuid() });
const ListQuery = z.object({
  status: z.enum(['Draft', 'Sent', 'ChangesRequested', 'Approved']).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.string().max(20).optional(),
});

/** Validates inputs; on failure answers 400 VALIDATION with a message per field (contract Error.fields). */
export class FieldError extends Error {
  constructor(readonly fields: Record<string, string>) {
    super('Check the highlighted fields');
  }
}

export function inputOf(body: unknown) {
  const r = EstimateInput.safeParse(body);
  if (r.success) return r.data;
  const fields: Record<string, string> = {};
  for (const issue of r.error.issues) {
    const key = String(issue.path[0] ?? 'body');
    fields[key] ??= issue.message;
  }
  throw new FieldError(fields);
}

function sendFieldError(err: FieldError, req: FastifyRequest, reply: FastifyReply) {
  return reply.code(400).send({ error: { code: 'VALIDATION', message: err.message, requestId: req.id, fields: err.fields } });
}

function actorOf(req: FastifyRequest): Actor {
  if (!req.actor) throw new AppError('UNAUTHORIZED', 'Sign in again');
  return req.actor;
}

/** A malformed id is a missing estimate, not a validation error. */
function idOf(req: FastifyRequest): string {
  const r = IdParams.safeParse(req.params);
  if (!r.success) throw new AppError('NOT_FOUND', 'Estimate not found');
  return r.data.id;
}

export function estimateRoutes(authOptions: AuthPluginOptions = {}): FastifyPluginAsync {
  return async (app) => {
    await app.register(authPlugin, authOptions);
    const pre = { preHandler: [app.authenticateUser, allowRoles('Client')] };
    // Field messages for this plugin's routes; everything else goes to the app handler.
    app.setErrorHandler((err, req, reply) => {
      if (err instanceof FieldError) return sendFieldError(err, req, reply);
      throw err;
    });

    app.get('/estimates', pre, async (req) => list(actorOf(req), ListQuery.parse(req.query)));

    app.post('/estimates/preview', pre, async (req) => breakdown(inputOf(req.body), await currentRate()));

    app.post('/estimates', pre, async (req, reply) => reply.code(201).send(await create(actorOf(req), inputOf(req.body))));

    app.get('/estimates/:id', pre, async (req) => toEstimateDto(await ownEstimate(actorOf(req), idOf(req))));

    app.patch('/estimates/:id', pre, async (req) => {
      const id = idOf(req);
      return update(actorOf(req), id, inputOf(req.body));
    });

    app.post('/estimates/:id/duplicate', pre, async (req, reply) => reply.code(201).send(await duplicate(actorOf(req), idOf(req))));

    app.post('/estimates/:id/send', pre, async (req) => send(actorOf(req), idOf(req)));
  };
}

export default estimateRoutes();
