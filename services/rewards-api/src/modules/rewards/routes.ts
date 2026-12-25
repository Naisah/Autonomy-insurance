import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../errors.js';
import authPlugin, { type RewardsAuthOptions } from '../../plugins/auth/index.js';
import { closePeriodAll, closePeriodForUser, generateSampleSteps, getEffectForClient, getSummary, getToday, listStepDays, recordSteps } from './service.js';

// Rewards routes (T051, T052, T053; stories G2, G3, G4, G5).

const StepsBody = z.object({
  // Contract and spec 04: 0 to 100,000. daily_steps_steps_range_check rejects more, which was a 500.
  steps: z.number().int().min(0).max(100_000),
  source: z.enum(['Sensor', 'Sample']),
});

const RangeQuery = z.object({ from: z.string(), to: z.string() });
const DayParams = z.object({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });
const SampleBody = z.object({ targetLevel: z.enum(['Bronze', 'Silver', 'Gold', 'Platinum']).optional() }).default({});

function requireDemo() {
  if (process.env.DEMO_MODE !== 'true') throw new AppError('FORBIDDEN', 'Demo actions are disabled');
}

export function rewardsApiRoutes(authOptions: RewardsAuthOptions = {}): FastifyPluginAsync {
  return async (app) => {
    await app.register(authPlugin, authOptions);

    app.get('/rewards/today', { preHandler: [app.authenticateClient] }, async (req) => getToday(req.user!.userId));

    app.get('/rewards/steps', { preHandler: [app.authenticateClient] }, async (req) => {
      const q = RangeQuery.parse(req.query);
      return listStepDays(req.user!.userId, q.from, q.to);
    });

    app.put('/rewards/steps', { preHandler: [app.authenticateClient] }, async (req) => {
      const b = StepsBody.parse(req.body);
      return recordSteps(req.user!.userId, null, b.steps, b.source);
    });

    app.put('/rewards/steps/:day', { preHandler: [app.authenticateClient] }, async (req) => {
      const { day } = DayParams.parse(req.params);
      const b = StepsBody.parse(req.body);
      return recordSteps(req.user!.userId, day, b.steps, b.source);
    });

    app.get('/rewards/summary', { preHandler: [app.authenticateClient] }, async (req) => getSummary(req.user!.userId));

    app.get('/rewards/effect', { preHandler: [app.authenticateClient] }, async (req) => getEffectForClient(req.user!.userId));

    app.post('/rewards/demo/sample-steps', { preHandler: [app.authenticateClient] }, async (req) => {
      requireDemo();
      const b = SampleBody.parse(req.body ?? {});
      return generateSampleSteps(req.user!.userId, b.targetLevel ?? 'Gold');
    });

    app.post('/rewards/demo/close-period', { preHandler: [app.authenticateClient] }, async (req) => {
      requireDemo();
      return closePeriodForUser(req.user!.userId);
    });

    app.post('/internal/rewards/close-period', { preHandler: [app.authenticateService('rewards:close-period')] }, async () => {
      return closePeriodAll();
    });
  };
}

export default rewardsApiRoutes();
