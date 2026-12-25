import type { PrismaClient } from '@prisma/client';
import { buildApp } from './app.js';
import { exitOnBadConfig, noPlaceholder, origin } from './config-check.js';
import { db } from './db.js';
import { startDeliveryWorker } from './modules/rewards/delivery.js';
import { recomputePeriod } from './modules/rewards/service.js';

exitOnBadConfig('rewards-api', [
  { name: 'DATABASE_URL', why: 'the rewards database' },
  { name: 'AUTH_JWKS_URL', why: 'used to check sign-in tokens; the default is localhost' },
  { name: 'AUTH_URL', why: 'where it gets its service token; the default is localhost' },
  { name: 'CORE_API_URL', why: 'reward results are sent there; the default is localhost' },
  { name: 'CORS_ORIGIN', why: 'the web app address', check: origin },
  { name: 'SERVICE_CLIENT_SECRET', why: 'must match REWARDS_SERVICE_SECRET used when seeding auth', check: noPlaceholder },
]);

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
