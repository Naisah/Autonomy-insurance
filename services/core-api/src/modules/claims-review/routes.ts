import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { allowRoles } from '../../access/can.js';
import { moneyInput } from '../../zod-messages.js';
import authPlugin, { type AuthPluginOptions } from '../../plugins/auth/index.js';
import { decideClaim, getAgentClaim, listAgentClaims } from '../claims/service.js';

// Agent claims review routes (T041, stories D3, G5). Never exposes payoutDueDate or reward fields.

const IdParams = z.object({ id: z.string().uuid() });
const ListQuery = z.object({ status: z.enum(['Submitted', 'UnderReview', 'NeedsInfo', 'Approved', 'Rejected', 'Paid']).optional() });
const DecisionBody = z.object({
  action: z.enum(['StartReview', 'Approve', 'RequestInfo', 'Reject', 'MarkPaid']),
  amountApproved: moneyInput.optional(),
  note: z.string().trim().max(2000).optional(),
});

export function claimsReviewRoutes(authOptions: AuthPluginOptions = {}): FastifyPluginAsync {
  return async (app) => {
    await app.register(authPlugin, authOptions);
    const pre = { preHandler: [app.authenticateUser, allowRoles('Agent')] };

    app.get('/agent/claims', pre, async (req) => {
      const q = ListQuery.parse(req.query);
      return listAgentClaims(req.user!.userId, q.status);
    });

    app.get('/agent/claims/:id', pre, async (req) => getAgentClaim(req.user!.userId, IdParams.parse(req.params).id));

    app.post('/agent/claims/:id/decision', pre, async (req) => {
      const { id } = IdParams.parse(req.params);
      const b = DecisionBody.parse(req.body);
      return decideClaim(req.user!.userId, id, b);
    });
  };
}

export default claimsReviewRoutes();
