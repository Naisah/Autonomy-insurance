import fp from 'fastify-plugin';

// Exact-origin CORS for the web app on every core-api route, preflights included (spec 03
// section 11). Module routes also set it through the auth plugin, but a preflight OPTIONS has no
// route of its own, so without this root hook the browser blocks every call with a bearer token.
// The folder starts with "_" so it loads before the feature modules.
export default fp(async (app) => {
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
        .header('access-control-allow-headers', 'authorization,content-type,idempotency-key,x-request-id')
        .header('access-control-max-age', '600')
        .send();
    }
  });
});
