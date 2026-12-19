import { useEffect, useState } from 'react';
import { api, ApiError } from '../../shared/api/client';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';

// web/manager (T072, stories F2, B4): team overview, notifications, escalations, client reassignment.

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
  const [escalations, setEscalations] = useState<EscalationItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [reassignAgent, setReassignAgent] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      const [tRes, eRes, nRes] = await Promise.all([
        api('get', '/manager/team') as unknown as Promise<{ agents: TeamAgent[] }>,
        api('get', '/escalations') as unknown as Promise<{ items: EscalationItem[] }>,
        api('get', '/notifications') as unknown as Promise<{ items: NotificationItem[]; unreadCount: number }>,
      ]);
      setTeam(tRes.agents);
      setEscalations(eRes.items);
      setNotifications(nRes.items);
      setUnreadCount(nRes.unreadCount);
    } catch (e: unknown) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const resolve = async (id: string) => {
    try {
      await api('post', `/escalations/${id}/resolve`, { body: {} });
      await load();
    } catch (e: unknown) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong');
    }
  };

  const reassign = async (clientId: string) => {
    const agentId = reassignAgent[clientId] || team?.[0]?.id;
    if (!agentId) return;
    try {
      await api('post', `/clients/${clientId}/reassign`, { body: { agentId } });
      await load();
    } catch (e: unknown) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong');
    }
  };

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
      {error && <ErrorBanner message={error} />}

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
          <Skeleton lines={3} />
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

      <section className="space-y-gutter-sm rounded bg-surface-card p-gutter-lg">
        <h2 className="font-title text-title-md text-on-surface-strong">Escalations</h2>
        {escalations.length === 0 ? (
          <p className="font-body text-body-sm text-on-surface-muted">No escalations.</p>
        ) : (
          <ul className="space-y-gutter-sm">
            {escalations.map((e) => (
              <li key={e.id} className="space-y-gutter-xs rounded border border-outline p-gutter-md">
                <p className="font-title text-title-md">
                  {e.client.fullName} · {e.status}
                </p>
                <p className="font-body text-body-sm text-on-surface-muted">
                  Escalated by {e.escalatedBy.fullName}: {e.reason}
                </p>
                {e.status === 'Open' && (
                  <div className="flex flex-wrap items-center gap-gutter-sm pt-gutter-xs">
                    <select
                      aria-label={`Reassign ${e.client.fullName}`}
                      value={reassignAgent[e.client.id] ?? team?.[0]?.id ?? ''}
                      onChange={(ev) => setReassignAgent({ ...reassignAgent, [e.client.id]: ev.target.value })}
                      className="rounded-sm border border-outline bg-surface px-gutter-sm py-gutter-xs"
                    >
                      {(team ?? []).map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.fullName}
                        </option>
                      ))}
                    </select>
                    <button type="button" onClick={() => void reassign(e.client.id)} className="min-h-[44px] rounded-full border border-outline px-gutter-md font-label text-label-lg">
                      Reassign client
                    </button>
                    <button type="button" onClick={() => void resolve(e.id)} className="min-h-[44px] rounded-full bg-primary px-gutter-md font-label text-label-lg text-on-primary">
                      Resolve
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export default function ManagerPage() {
  return <ManagerView />;
}
