import fp from 'fastify-plugin';
import { Server } from 'socket.io';

declare module 'fastify' {
  interface FastifyInstance {
    io: Server;
  }
}

/** Socket.IO on the core-api port, path /socket.io. Events live in modules/chat-socket (T034). */
export default fp(async (app) => {
  // The web app runs on another origin in dev (CORS_ORIGIN, exact match, as for REST).
  const origin = process.env.CORS_ORIGIN;
  const io = new Server(app.server, { cors: { origin: origin ? [origin] : false } });
  app.decorate('io', io);
  app.addHook('onClose', async () => {
    await new Promise<void>((resolve) => io.close(() => resolve()));
  });
});
