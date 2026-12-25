import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { allowRoles } from '../../access/can.js';
import { moneyInput } from '../../zod-messages.js';
import authPlugin, { type AuthPluginOptions } from '../../plugins/auth/index.js';
import {
  addClaimDocument,
  createClaim,
  getClientClaim,
  listClientClaims,
  replyClaim,
  submitClaim,
  updateClientClaim,
} from './service.js';

// Client claims routes (T040, stories D1, D2).

const IdParams = z.object({ id: z.string().uuid() });
const CreateBody = z.object({
  policyId: z.string().uuid(),
  claimType: z.enum(['Death', 'CriticalIllness', 'Disability']),
  eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  amountRequested: moneyInput,
  description: z.string().trim().min(1).max(2000),
});
const UpdateBody = CreateBody.omit({ policyId: true }).partial();
const DocBody = z.object({
  fileName: z.string().trim().min(1).max(255),
  fileSizeBytes: z.number().int().min(1).max(5_242_880),
  mimeType: z.enum(['image/jpeg', 'image/png', 'application/pdf']),
});
const ReplyBody = z.object({ note: z.string().trim().min(1).max(1000) }); // contract: 1 to 1000

export function claimsRoutes(authOptions: AuthPluginOptions = {}): FastifyPluginAsync {
  return async (app) => {
    await app.register(authPlugin, authOptions);
    const pre = { preHandler: [app.authenticateUser, allowRoles('Client')] };

    app.post('/claims', pre, async (req, reply) => {
      const b = CreateBody.parse(req.body);
      return reply.code(201).send(await createClaim(req.user!.userId, b));
    });

    app.get('/claims', pre, async (req) => listClientClaims(req.user!.userId));

    app.get('/claims/:id', pre, async (req) => getClientClaim(req.user!.userId, IdParams.parse(req.params).id));

    app.patch('/claims/:id', pre, async (req) => {
      const { id } = IdParams.parse(req.params);
      const b = UpdateBody.parse(req.body);
      return updateClientClaim(req.user!.userId, id, b);
    });

    app.post('/claims/:id/documents', pre, async (req, reply) => {
      const { id } = IdParams.parse(req.params);
      const b = DocBody.parse(req.body);
      return reply.code(201).send(await addClaimDocument(req.user!.userId, id, b));
    });

    app.post('/claims/:id/submit', pre, async (req) => submitClaim(req.user!.userId, IdParams.parse(req.params).id));

    app.post('/claims/:id/reply', pre, async (req) => {
      const { id } = IdParams.parse(req.params);
      const { note } = ReplyBody.parse(req.body);
      return replyClaim(req.user!.userId, id, note);
    });
  };
}

export default claimsRoutes();
