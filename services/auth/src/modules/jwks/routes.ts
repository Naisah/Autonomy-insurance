import type { FastifyPluginAsync } from 'fastify';
import { jwks } from './keys.js';

const routes: FastifyPluginAsync = async (app) => {
  app.get('/.well-known/jwks.json', async (_req, reply) => {
    reply.header('cache-control', 'public, max-age=300');
    return jwks();
  });
};

export default routes;
