import type { SessionState } from '../shared/session/SessionContext';
import { NAV, ROLE_HOME, roleForPath, type Role } from '../shared/session/roles';
import { findRoute, type FeatureRoute } from './routes';

// What the shell shows for a path (spec 06 section 2, "Auth guard" and "403").
export type Outcome =
  | { kind: 'loading' }
  | { kind: 'render'; route: FeatureRoute }
  | { kind: 'coming-soon'; role: Role }
  | { kind: 'redirect'; to: string }
  | { kind: 'forbidden'; home: string | null }
  | { kind: 'not-found' };

export const LOGIN_PATH = '/login';

export function decide(path: string, session: SessionState, list?: FeatureRoute[]): Outcome {
  const route = findRoute(path, list);
  const owner = roleForPath(path);
  const roles: Role[] | 'public' = route ? route.roles : owner ? [owner] : 'public';

  if (roles === 'public') {
    // A signed-in user on the login or register page goes to their home page.
    if (session.status === 'signed-in' && (path === LOGIN_PATH || path === '/register')) {
      return { kind: 'redirect', to: ROLE_HOME[session.user.role] };
    }
    return route ? { kind: 'render', route } : { kind: 'not-found' };
  }

  if (session.status === 'loading') return { kind: 'loading' };
  // Expired keeps the page under the modal; signed-out goes to login.
  if (session.status === 'signed-out') return { kind: 'redirect', to: `${LOGIN_PATH}?next=${encodeURIComponent(path)}` };
  if (session.status === 'expired') return route ? { kind: 'render', route } : { kind: 'loading' };

  const me = session.user.role;
  if (session.user.mustChangePassword && path !== '/change-password') {
    return { kind: 'redirect', to: '/change-password' };
  }
  if (!roles.includes(me)) return { kind: 'forbidden', home: ROLE_HOME[me] };
  if (route) return { kind: 'render', route };
  // A nav page whose feature is not built yet.
  if (NAV[me].some((n) => n.path === path)) return { kind: 'coming-soon', role: me };
  return { kind: 'not-found' };
}
