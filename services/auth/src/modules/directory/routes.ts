import type { PrismaClient } from '@prisma/client';
import type { FastifyPluginAsync } from 'fastify';
import { db } from '../../shared/db.js';
import { DirectoryWorker, httpSender, prismaOutboxStore } from './worker.js';

// No HTTP routes: this module runs the outbox delivery worker while the server is up.
// It starts only when CORE_API_URL is set and DIRECTORY_WORKER is not "off", so tests and
// a lone auth service run without it.
const plugin: FastifyPluginAsync = async (app) => {
  const coreApiUrl = process.env.CORE_API_URL;
  if (!coreApiUrl || process.env.DIRECTORY_WORKER === 'off') return;
  let worker: DirectoryWorker | undefined;
  app.addHook('onReady', async () => {
    const store = prismaOutboxStore((await db()) as unknown as PrismaClient);
    worker = new DirectoryWorker(store, httpSender({ coreApiUrl, serviceId: process.env.DIRECTORY_SERVICE_ID }), app.log);
    worker.start();
  });
  app.addHook('onClose', async () => {
    await worker?.stop();
  });
};

export default plugin;
