import type { ReactNode } from 'react';
import { usePathname } from '../shared/navigation';
import { useSession } from '../shared/session/SessionContext';
import { NAV } from '../shared/session/roles';
import { Link } from '../shared/ui/Link';

// Signed-in frame: brand, the role's navigation (spec 06 section 2) and sign out.
export function AppShell({ children }: { children: ReactNode }) {
  const { state, signOut } = useSession();
  const path = usePathname();
  if (state.status !== 'signed-in' || state.user.mustChangePassword || path === '/change-password') return <>{children}</>;
  const { user } = state;
  return (
    <div className="min-h-screen bg-surface font-body text-on-surface">
      <header className="border-b border-outline bg-surface-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-gutter-sm px-page-margin py-gutter-sm">
          <span className="font-headline text-title-lg text-primary">Autonomy</span>
          <div className="flex items-center gap-gutter-sm md:order-3">
            <span className="font-body text-body-sm text-on-surface-muted">{user.fullName}</span>
            <button
              type="button"
              onClick={() => void signOut()}
              className="min-h-[44px] rounded-full border border-outline px-gutter-md font-label text-label-lg text-on-surface-strong hover:bg-surface"
            >
              Sign out
            </button>
          </div>
          <nav aria-label={`${user.role} navigation`} className="order-3 flex w-full flex-wrap gap-gutter-xs md:order-2 md:w-auto md:flex-1">
            {NAV[user.role].map((item) => {
              const active = path === item.path;
              return (
                <Link
                  key={item.path}
                  href={item.path}
                  aria-current={active ? 'page' : undefined}
                  className={`inline-flex min-h-[44px] items-center rounded-full px-gutter-md font-label text-label-lg transition-colors duration-state-change ${
                    active ? 'bg-primary-container text-on-primary-container' : 'text-on-surface hover:bg-surface'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>
        {user.role === 'Client' && user.agentStatus === 'Waiting' && (
          <p role="status" className="bg-secondary-container px-page-margin py-gutter-sm text-center font-body text-body-sm text-on-secondary-container">
            You're waiting for an agent. The AI assistant, estimates and browsing still work.
          </p>
        )}
      </header>
      <main className="mx-auto max-w-6xl px-page-margin py-gutter-xl">{children}</main>
    </div>
  );
}
