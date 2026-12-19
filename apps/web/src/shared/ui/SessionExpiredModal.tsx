import { useEffect, useRef } from 'react';

// Session expired (spec 06 section 2, A3): shown after one failed refresh.
export function SessionExpiredModal({ onSignIn }: { onSignIn: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => button.current?.focus(), []);
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-surface-dark/60 p-page-margin">
      <div role="dialog" aria-modal="true" aria-labelledby="session-expired-title" className="w-full max-w-md rounded bg-surface-card p-gutter-lg">
        <h2 id="session-expired-title" className="font-headline text-headline-md text-on-surface-strong">
          Your session expired
        </h2>
        <p className="mt-gutter-sm font-body text-body-md text-on-surface-muted">For your security, sign in again to continue.</p>
        <button
          ref={button}
          type="button"
          onClick={onSignIn}
          className="mt-gutter-lg min-h-[44px] w-full rounded-full bg-primary px-gutter-lg font-label text-label-lg text-on-primary hover:bg-primary-hover"
        >
          Sign in again
        </button>
      </div>
    </div>
  );
}
