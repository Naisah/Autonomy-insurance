import type { FastifyPluginAsync } from 'fastify';

// Exact-origin CORS for the web app (spec 03 section 11: auth and core-api allow only the web
// origin from config). Credentials are allowed so the httpOnly refresh cookie works from the
// web origin. Runs on every route: the plugin skips Fastify's encapsulation, the same thing
// fastify-plugin does, without adding that dependency.
const plugin: FastifyPluginAsync = async (app) => {
  app.addHook('onRequest', async (req, reply) => {
    const allowed = process.env.CORS_ORIGIN;
    const origin = req.headers.origin;
    if (!allowed || origin !== allowed) return;
    reply.header('access-control-allow-origin', origin);
    reply.header('access-control-allow-credentials', 'true');
    reply.header('vary', 'Origin');
    if (req.method === 'OPTIONS' && req.headers['access-control-request-method']) {
      return reply
        .status(204)
        .header('access-control-allow-methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS')
        .header('access-control-allow-headers', 'authorization,content-type,x-request-id')
        .header('access-control-max-age', '600')
        .send();
    }
  });
};
(plugin as unknown as Record<symbol, boolean>)[Symbol.for('skip-override')] = true;

export default plugin;
