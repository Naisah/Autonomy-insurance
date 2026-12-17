import { createElement, useEffect } from 'react';
import { navigate, usePathname } from '../shared/navigation';
import { useSession } from '../shared/session/SessionContext';
import { ForbiddenPage } from '../shared/ui/ForbiddenPage';
import { Skeleton } from '../shared/ui/Skeleton';
import { decide } from './guard';
import type { FeatureRoute } from './routes';

export function RouteView({ routes }: { routes?: FeatureRoute[] }) {
  const path = usePathname();
  const { state } = useSession();
  const outcome = decide(path, state, routes);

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
