import type { ComponentType } from 'react';
import { roleForPath, type Role } from '../shared/session/roles';

// Feature routes are discovered from src/features/*/route.ts (decision K2), so a feature never
// edits a shared file. A route module exports:
//   path       the URL, e.g. '/client/chat'
//   default    the page component
//   roles?     who may open it; defaults to the role that owns the first path segment
//              (/client, /agent, /manager, /admin), and to public for any other path
//   routes?    extra { path, component, roles? } entries when a feature has several pages
export type FeatureRoute = {
  path: string;
  component: ComponentType;
  roles: Role[] | 'public';
};

type RouteEntry = { path: string; component: ComponentType; roles?: Role[] | 'public' };
type RouteModule = { path?: string; default?: ComponentType; roles?: Role[] | 'public'; routes?: RouteEntry[] };

const featureModules = import.meta.glob<RouteModule>('../features/*/route.ts', { eager: true });

export function defaultRoles(path: string): Role[] | 'public' {
  const r = roleForPath(path);
  return r ? [r] : 'public';
}

export function collectRoutes(modules: Record<string, RouteModule>): FeatureRoute[] {
  const out: FeatureRoute[] = [];
  for (const m of Object.values(modules)) {
    if (m.path && m.default) out.push({ path: m.path, component: m.default, roles: m.roles ?? defaultRoles(m.path) });
    for (const r of m.routes ?? []) out.push({ path: r.path, component: r.component, roles: r.roles ?? defaultRoles(r.path) });
  }
  return out;
}

export const routes: FeatureRoute[] = collectRoutes(featureModules);

export function findRoute(path: string, list: FeatureRoute[] = routes): FeatureRoute | undefined {
  const clean = path.length > 1 ? path.replace(/\/+$/, '') : path;
  return list.find((r) => r.path === clean);
}
