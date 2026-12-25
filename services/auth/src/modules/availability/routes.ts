import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getAccountsStore } from '../accounts/store.js';
import { AppError } from '../../shared/errors.js';
import { verifyAccessToken } from '../jwks/keys.js';
import { publicUser } from '../login/session.js';
import { getSessionStore } from '../session/store.js';
import { deliverDirectoryNow } from '../directory/routes.js';

// PUT /me/availability (T027, stories A4 and F1). An agent sets only their own availability:
// the target is always the token's user, never an id from the request. Away keeps existing
// clients and takes no new ones; Available re-runs assignment (done by the accounts store
// update, in the same transaction, together with the directory event).
const Body = z.object({ availability: z.enum(['Available', 'Away']) }).strict();

const routes: FastifyPluginAsync = async (app) => {
  // A change here (new account, client limit, availability) reaches core-api's copy before the
  // reply, so the screen that reloads right after shows it. With the 1 s poll, the manager's
  // reports showed the old limit after Save.
  app.addHook('onSend', async (req, reply, payload) => {
    if (req.method !== 'GET' && reply.statusCode < 300) await deliverDirectoryNow();
    return payload;
  });
  app.put('/me/availability', async (req) => {
    const m = /^Bearer (.+)$/.exec(req.headers.authorization ?? '');
    const claims = m ? verifyAccessToken(m[1]!) : null;
    if (!claims) throw new AppError('UNAUTHORIZED', 'Sign in again');
    const active = await (await getSessionStore()).findActiveSession(claims.sid);
    if (!active || active.user.id !== claims.sub) throw new AppError('UNAUTHORIZED', 'Sign in again');
    const me = active.user;
    if (me.role !== 'Agent') throw new AppError('FORBIDDEN', 'Only agents have availability');
    if (me.mustChangePassword) {
      throw new AppError('FORBIDDEN', 'Change your password before continuing', { mustChangePassword: 'Change your password first' });
    }
    const { availability } = Body.parse(req.body);
    const updated = await (await getAccountsStore()).update(me.id, { availability }, new Date());
    if (!updated) throw new AppError('UNAUTHORIZED', 'Sign in again');
    return publicUser(updated);
  });
};

export default routes;
