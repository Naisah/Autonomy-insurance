import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { errorBody } from '../../shared/errors.js';
import { burnVerify, verifyPassword } from '../login/password.js';
import { getServiceAccountStore } from './store.js';
import { SERVICE_TTL_SECONDS, signServiceToken } from './token.js';

const Body = z.object({ clientId: z.string().min(1).max(100), clientSecret: z.string().min(1).max(256) });

const routes: FastifyPluginAsync = async (app) => {
  app.post('/service/token', async (req, reply) => {
    const { clientId, clientSecret } = Body.parse(req.body);
    const account = await (await getServiceAccountStore()).findByName(clientId);
    // Same message and similar cost for an unknown id and a wrong secret.
    const ok = account ? await verifyPassword(account.secretHash, clientSecret) : (await burnVerify(clientSecret), false);
    if (!ok || !account) {
      return reply.status(401).send(errorBody('UNAUTHORIZED', 'Invalid service credentials', req.id));
    }
    return {
      accessToken: signServiceToken(account),
      expiresInSeconds: SERVICE_TTL_SECONDS,
      scopes: account.scopes,
    };
  });
};

export default routes;
