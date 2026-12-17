import { Link } from './Link';

// 403 state (spec 06 section 2, web/states): never an empty screen.
export function ForbiddenPage({ homePath }: { homePath?: string }) {
  return (
    <section className="mx-auto max-w-xl py-section text-center">
      <p className="font-mono text-mono-md text-on-surface-muted">403</p>
      <h1 className="mt-gutter-sm font-headline text-headline-md text-on-surface-strong">You don't have access to this page</h1>
      <p className="mt-gutter-sm font-body text-body-md text-on-surface-muted">This page belongs to another role. Your own pages are in the menu.</p>
      {homePath && (
        <Link href={homePath} className="mt-gutter-lg inline-flex min-h-[44px] items-center rounded-full bg-primary px-gutter-lg font-label text-label-lg text-on-primary hover:bg-primary-hover">
          Go to my home page
        </Link>
      )}
    </section>
  );
}
