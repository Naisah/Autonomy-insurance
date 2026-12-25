import type { PrismaClient } from '@prisma/client';
import { buildApp } from './app.js';
import { db } from './db.js';
import { startDeliveryWorker } from './modules/rewards/delivery.js';
import { recomputePeriod } from './modules/rewards/service.js';

const app = await buildApp({ logger: true });

// Reward results reach core-api when a day closes or a level changes, without the demo button
// (spec 02 G4). REWARDS_DELIVERY=off turns the worker off, for example on a second local stack.
let stopDelivery: (() => void) | undefined;
app.addHook('onClose', async () => stopDelivery?.());

await app.listen({ port: Number(process.env.PORT ?? 4003), host: '0.0.0.0' });

if (process.env.REWARDS_DELIVERY !== 'off') {
  stopDelivery = startDeliveryWorker({
    db: async () => (await db()) as unknown as PrismaClient,
    recompute: recomputePeriod,
    log: (msg, err) => (err ? app.log.warn({ errName: (err as Error).name }, msg) : app.log.info(msg)),
  });
}
