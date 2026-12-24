import type { PrismaClient } from '@prisma/client';
import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { db } from '../../shared/db.js';
import { AppError } from '../../shared/errors.js';
import { verifyServiceToken } from '../service-token/token.js';
import { getDefaultMaxClients, setDefaultMaxClients } from './assign.js';

// The default client limit (spec 02 F3, spec 04 assignment.defaultMaxClients). Auth enforces
// limits, so auth keeps the default it applies. core-api's Admin setting route
// (PUT /settings/assignment) forwards here with the core-api-auth service token.

const Body = z.object({ defaultMaxClients: z.number().int().min(1).max(100) });

function requireScope(req: FastifyRequest) {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization ?? '');
  if (!m) throw new AppError('UNAUTHORIZED', 'Service token required');
  if (!verifyServiceToken(m[1]!, 'settings:assignment')) throw new AppError('FORBIDDEN', 'This token cannot change assignment settings');
}

const prisma = async () => (await db()) as unknown as PrismaClient;

const assignmentRoutes: FastifyPluginAsync = async (app) => {
  app.get('/internal/settings/assignment', async (req) => {
    requireScope(req);
    const p = await prisma();
    return { defaultMaxClients: await getDefaultMaxClients(p) };
  });

  app.put('/internal/settings/assignment', async (req) => {
    requireScope(req);
    const { defaultMaxClients } = Body.parse(req.body);
    const p = await prisma();
    return p.$transaction((tx) => setDefaultMaxClients(tx, defaultMaxClients));
  });
};

export default assignmentRoutes;
