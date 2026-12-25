import type { PrismaClient } from '@prisma/client';
import type { FastifyPluginAsync } from 'fastify';
import { db } from '../../shared/db.js';
import { DirectoryWorker, httpSender, prismaOutboxStore } from './worker.js';

let running: DirectoryWorker | undefined;

/** Sends waiting directory events to core-api now (best effort, at most [timeoutMs]). */
export async function deliverDirectoryNow(timeoutMs = 2_000): Promise<void> {
  await running?.deliverNow(timeoutMs);
}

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
    running = worker;
  });
  app.addHook('onClose', async () => {
    if (running === worker) running = undefined;
    await worker?.stop();
  });
};

export default plugin;
