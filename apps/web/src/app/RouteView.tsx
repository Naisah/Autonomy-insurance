import { createElement, useEffect, useRef } from 'react';
import { navigate, usePathname } from '../shared/navigation';
import { useSession } from '../shared/session/SessionContext';
import { NAV } from '../shared/session/roles';
import { ForbiddenPage } from '../shared/ui/ForbiddenPage';
import { Skeleton } from '../shared/ui/Skeleton';
import { decide } from './guard';
import type { FeatureRoute } from './routes';

const APP = 'Autonomy Insurance';
const TITLES: Record<string, string> = {
  '/login': 'Sign in',
  '/register': 'Create account',
  '/change-password': 'Change password',
  '/client/assistant': 'AI assistant',
};

/** The page name for the browser tab and screen readers: the nav label, a known title, or null. */
export function pageTitle(path: string): string | null {
  for (const items of Object.values(NAV)) {
    const hit = items.find((i) => i.path === path);
    if (hit) return hit.label;
  }
  return TITLES[path] ?? null;
}

// Every page had the tab title "Autonomy Insurance" and, after a click in the nav, focus stayed on
// the link, so a screen reader announced nothing when the page changed. Each page now gets its
// own title, and after a navigation focus moves to the page heading.
function useRouteAnnounce(path: string) {
  // The last path focus was handled for. A ref, not a "first run" flag: React's dev StrictMode
  // runs effects twice on mount, which would otherwise move focus on the first load.
  const handled = useRef(path);
  useEffect(() => {
    const name = pageTitle(path);
    document.title = name ? `${name} · ${APP}` : APP;
    if (handled.current === path) return;
    handled.current = path;
    let tries = 0;
    let frame = 0;
    const focusHeading = () => {
      const h1 = document.querySelector<HTMLElement>('main h1') ?? document.querySelector<HTMLElement>('h1');
      if (h1) {
        if (!name) document.title = `${h1.textContent?.trim() || APP} · ${APP}`;
        if (!h1.hasAttribute('tabindex')) h1.setAttribute('tabindex', '-1');
        h1.focus({ preventScroll: true });
      } else if (tries++ < 60) {
        frame = requestAnimationFrame(focusHeading);
      }
    };
    frame = requestAnimationFrame(focusHeading);
    return () => cancelAnimationFrame(frame);
  }, [path]);
}

export function RouteView({ routes }: { routes?: FeatureRoute[] }) {
  const path = usePathname();
  const { state } = useSession();
  const outcome = decide(path, state, routes);
  useRouteAnnounce(path);

  useEffect(() => {
    if (outcome.kind === 'redirect') navigate(outcome.to, { replace: true });
  }, [outcome]);

  switch (outcome.kind) {
    case 'render':
      return createElement(outcome.route.component);
    case 'loading':
    case 'redirect':
      return <Skeleton lines={4} />;
    case 'forbidden':
      return <ForbiddenPage homePath={outcome.home ?? undefined} />;
    case 'coming-soon':
      return (
        <section className="py-section">
          <h1 className="font-headline text-headline-md text-on-surface-strong">This page is coming soon</h1>
          <p className="mt-gutter-sm font-body text-body-md text-on-surface-muted">It is built in a later phase.</p>
        </section>
      );
    default:
      return (
        <section className="py-section">
          <h1 className="font-headline text-headline-md text-on-surface-strong">Page not found</h1>
        </section>
      );
  }
}
