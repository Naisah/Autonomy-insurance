import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../../shared/api/client';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';

// web/admin-reports (stories A4, F3): system counts from GET /dashboard (Admin shape). Counts only:
// never chat content and never reward data.

export interface AdminDashboard {
  usersByRole: Record<string, number>;
  waitingClients: number;
  conversations: number;
  messagesLast7Days: number;
  estimatesByStatus: Record<string, number>;
  claimsByStatus: Record<string, number>;
  unreadNotifications: number;
}

const ROLE_ORDER = ['Admin', 'Manager', 'Agent', 'Client'];
const ESTIMATE_ORDER = ['Draft', 'Sent', 'ChangesRequested', 'Approved', 'Expired'];
const CLAIM_ORDER = ['Draft', 'Submitted', 'UnderReview', 'NeedsInfo', 'Approved', 'Rejected', 'Paid'];

// "ChangesRequested" reads as "Changes requested".
export function labelOf(key: string): string {
  const s = key.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function ordered(counts: Record<string, number>, order: string[]): Array<[string, number]> {
  const known = order.filter((k) => k in counts).map((k) => [k, counts[k]!] as [string, number]);
  const rest = Object.entries(counts).filter(([k]) => !order.includes(k));
  return [...known, ...rest];
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded bg-surface-card p-gutter-md shadow-sm">
      <p className="font-label text-label-lg uppercase text-on-surface-muted">{label}</p>
      <p className="font-headline text-headline-md text-on-surface-strong">{value}</p>
    </div>
  );
}

function Breakdown({ title, counts, order }: { title: string; counts: Record<string, number>; order: string[] }) {
  const rows = ordered(counts, order);
  const total = rows.reduce((s, [, n]) => s + n, 0);
  const max = Math.max(1, ...rows.map(([, n]) => n));
  return (
    <section className="rounded bg-surface-card p-gutter-md shadow-sm" aria-label={title}>
      <h2 className="font-title text-title-lg text-on-surface-strong">
        {title} <span className="font-body text-body-sm text-on-surface-muted">{total} total</span>
      </h2>
      {rows.length === 0 ? (
        <p className="mt-gutter-sm font-body text-body-sm text-on-surface-muted">None yet.</p>
      ) : (
        <ul className="mt-gutter-sm flex flex-col gap-gutter-xs">
          {rows.map(([k, n]) => (
            <li key={k} className="grid grid-cols-[9rem_1fr_2.5rem] items-center gap-gutter-sm font-body text-body-sm">
              <span className="text-on-surface-strong">{labelOf(k)}</span>
              <span className="h-2 rounded-full bg-outline/30" aria-hidden="true">
                <span className="block h-2 rounded-full bg-primary" style={{ width: `${(n / max) * 100}%` }} />
              </span>
              <span className="text-right font-label text-label-lg text-on-surface-strong">{n}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function SystemReportsView() {
  const [data, setData] = useState<AdminDashboard | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setData((await api('get', '/dashboard')) as AdminDashboard);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load reports');
    }
  }, []);

  useEffect(() => void load(), [load]);

  const users = data ? Object.values(data.usersByRole).reduce((s, n) => s + n, 0) : 0;

  return (
    <section className="py-gutter-lg">
      <h1 className="font-headline text-headline-md text-on-surface-strong">System reports</h1>
      <p className="font-body text-body-sm text-on-surface-muted">
        Counts across Autonomy Insurance. Reports never include chat content.
      </p>
      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {!data && !error && <Skeleton lines={6} />}
      {data && (
        <>
          <div className="mt-gutter-lg grid grid-cols-2 gap-gutter-md md:grid-cols-5">
            <Stat label="Accounts" value={users} />
            <Stat label="Clients waiting" value={data.waitingClients} />
            <Stat label="Conversations" value={data.conversations} />
            <Stat label="Messages, last 7 days" value={data.messagesLast7Days} />
            <Stat label="Unread notifications" value={data.unreadNotifications} />
          </div>
          <div className="mt-gutter-lg grid gap-gutter-md lg:grid-cols-3">
            <Breakdown title="Accounts by role" counts={data.usersByRole} order={ROLE_ORDER} />
            <Breakdown title="Estimates by status" counts={data.estimatesByStatus} order={ESTIMATE_ORDER} />
            <Breakdown title="Claims by status" counts={data.claimsByStatus} order={CLAIM_ORDER} />
          </div>
        </>
      )}
    </section>
  );
}

export default function SystemReportsPage() {
  return <SystemReportsView />;
}
