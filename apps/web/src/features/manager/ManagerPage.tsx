import { useEffect, useState } from 'react';
import { api, ApiError } from '../../shared/api/client';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Link } from '../../shared/ui/Link';
import { Skeleton } from '../../shared/ui/Skeleton';

// web/manager (T072, stories F2, B4): team overview, notifications, and the open escalation count.
// Resolving and reassigning happen on the Escalations tab (EscalationsPage).

interface TeamAgent {
  id: string;
  fullName: string;
  availability: string;
  maxClients: number;
  clientCount: number;
}

interface EscalationItem {
  id: string;
  conversationId: string;
  client: { id: string; fullName: string };
  escalatedBy: { id: string; fullName: string };
  reason: string;
  status: 'Open' | 'Resolved';
}

interface NotificationItem {
  id: string;
  body: string;
  readAt: string | null;
}

export function ManagerView() {
  const [team, setTeam] = useState<TeamAgent[] | null>(null);
  const [openEscalations, setOpenEscalations] = useState<number | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      const [tRes, eRes, nRes] = await Promise.all([
        api('get', '/manager/team') as unknown as Promise<{ agents: TeamAgent[] }>,
        api('get', '/escalations?status=Open') as unknown as Promise<{ items: EscalationItem[] }>,
        api('get', '/notifications') as unknown as Promise<{ items: NotificationItem[]; unreadCount: number }>,
      ]);
      setTeam(tRes.agents);
      setOpenEscalations(eRes.items.length);
      setNotifications(nRes.items);
      setUnreadCount(nRes.unreadCount);
    } catch (e: unknown) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const markRead = async (id: string) => {
    try {
      await api('post', `/notifications/${id}/read`);
      await load();
    } catch (e: unknown) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong');
    }
  };

  return (
    <div className="space-y-gutter-lg py-gutter-lg">
      <div className="flex items-center justify-between">
        <h1 className="font-headline text-headline-md text-on-surface-strong">Manager desk</h1>
        <span className="rounded-full bg-secondary-container px-gutter-md py-gutter-xs font-label text-label-lg text-on-secondary-container">
          Notifications ({unreadCount})
        </span>
      </div>
      {error && (
        <ErrorBanner
          message={error}
          onRetry={() => {
            setError(null);
            void load();
          }}
        />
      )}

      {notifications.length > 0 && (
        <section className="space-y-gutter-xs rounded bg-surface-card p-gutter-md">
          <h2 className="font-title text-title-md text-on-surface-strong">Alerts</h2>
          {notifications.map((n) => (
            <div key={n.id} className="flex items-center justify-between gap-gutter-sm font-body text-body-sm">
              <span className={n.readAt ? 'text-on-surface-muted' : 'text-on-surface-strong'}>{n.body}</span>
              {!n.readAt && (
                <button type="button" onClick={() => void markRead(n.id)} className="font-label text-label-sm text-primary underline">
                  Mark read
                </button>
              )}
            </div>
          ))}
        </section>
      )}

      <section className="space-y-gutter-sm rounded bg-surface-card p-gutter-lg">
        <h2 className="font-title text-title-md text-on-surface-strong">Team</h2>
        {!team ? (
          error ? null : <Skeleton lines={3} />
        ) : team.length === 0 ? (
          <p className="font-body text-body-sm text-on-surface-muted">No agents in your team.</p>
        ) : (
          <ul className="space-y-gutter-xs">
            {team.map((a) => (
              <li key={a.id} className="flex justify-between font-body text-body-md">
                <span>{a.fullName} ({a.availability})</span>
                <span className="text-on-surface-muted">{a.clientCount} / {a.maxClients} clients</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-wrap items-center justify-between gap-gutter-sm rounded bg-surface-card p-gutter-lg">
        <div>
          <h2 className="font-title text-title-md text-on-surface-strong">Escalations</h2>
          <p className="font-body text-body-sm text-on-surface-muted">
            {openEscalations === null ? (error ? 'Not loaded.' : 'Loading…') : openEscalations === 0 ? 'No open escalations.' : `${openEscalations} open ${openEscalations === 1 ? 'escalation needs' : 'escalations need'} your review.`}
          </p>
        </div>
        <Link href="/manager/escalations" className="min-h-[44px] rounded-full bg-primary px-gutter-md py-gutter-sm font-label text-label-lg text-on-primary hover:bg-primary-hover">
          Review escalations
        </Link>
      </section>
    </div>
  );
}

export default function ManagerPage() {
  return <ManagerView />;
}
