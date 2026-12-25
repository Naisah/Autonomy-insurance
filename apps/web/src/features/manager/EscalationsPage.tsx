import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../../shared/api/client';
import { useSession } from '../../shared/session/SessionContext';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { useToast } from '../../shared/ui/Toast';
import { ChatView } from '../chat-core/ChatView';

// web/manager-escalations (stories B4, F2): the escalation queue, the escalated chat only, reassign
// inside the team with a confirm step, and resolve. A manager never sees non-escalated chats.

export interface Escalation {
  id: string;
  conversationId: string;
  client: { id: string; fullName: string };
  escalatedBy: { id: string; fullName: string };
  reason: string;
  status: 'Open' | 'Resolved';
  createdAt: string;
  resolvedAt?: string | null;
}

export interface TeamAgent {
  id: string;
  fullName: string;
  availability: string;
  maxClients: number;
  clientCount: number;
}

const when = (iso: string) => new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export function EscalationsView() {
  const { state } = useSession();
  const toast = useToast();
  const [status, setStatus] = useState<'Open' | 'Resolved'>('Open');
  const [items, setItems] = useState<Escalation[] | null>(null);
  const [team, setTeam] = useState<TeamAgent[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [target, setTarget] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [e, t] = await Promise.all([
        api('get', `/escalations?status=${status}`) as Promise<{ items: Escalation[] }>,
        api('get', '/manager/team') as Promise<{ agents: TeamAgent[] }>,
      ]);
      setItems(e.items);
      setTeam(t.agents);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong');
    }
  }, [status]);

  useEffect(() => {
    setItems(null);
    setSelected(null);
    void load();
  }, [load]);

  const current = items?.find((e) => e.id === selected) ?? null;
  // The client's current agent is the one who escalated; reassign offers the rest of the team.
  const others = current ? team.filter((a) => a.id !== current.escalatedBy.id) : [];
  const chosen = others.find((a) => a.id === target) ?? others[0];

  const pick = (id: string) => {
    setSelected(id);
    setConfirming(false);
    setTarget('');
  };

  const act = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      toast(done, 'success');
      setConfirming(false);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };

  const me = state.status === 'signed-in' ? { id: state.user.id, fullName: state.user.fullName, role: 'Manager' as const } : null;

  return (
    <div className="space-y-gutter-lg py-gutter-lg">
      <div>
        <h1 className="font-headline text-headline-md text-on-surface-strong">Escalated chats</h1>
        <p className="font-body text-body-sm text-on-surface-muted">
          Review conversations your agents escalated and reassign clients within your team when needed.
        </p>
      </div>
      <p className="rounded-sm bg-secondary-container px-gutter-md py-gutter-sm font-body text-body-sm text-on-secondary-container">
        You only see chats that an agent escalated to you. Other client-agent conversations stay private.
      </p>
      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      <div className="grid gap-gutter-lg lg:grid-cols-[minmax(300px,1fr)_2fr]">
        <section className="rounded bg-surface-card p-gutter-md shadow-sm">
          {/* flex-wrap: at 320 px the heading and the two filters did not fit on one line. */}
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <h2 className="font-title text-title-lg text-on-surface-strong">Escalation queue</h2>
            <div role="radiogroup" aria-label="Status" className="flex gap-gutter-xs">
              {(['Open', 'Resolved'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={status === s}
                  onClick={() => setStatus(s)}
                  className={`min-h-[44px] rounded-full px-gutter-md font-label text-label-lg ${status === s ? 'bg-primary text-on-primary' : 'border border-outline'}`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
          {!items ? (
            <Skeleton lines={3} />
          ) : items.length === 0 ? (
            <p className="py-gutter-md font-body text-body-sm text-on-surface-muted">{status === 'Open' ? 'No open escalations.' : 'No resolved escalations yet.'}</p>
          ) : (
            <ul className="mt-gutter-sm divide-y divide-outline" aria-label="Escalations">
              {items.map((e) => (
                <li key={e.id}>
                  <button
                    type="button"
                    onClick={() => pick(e.id)}
                    aria-current={e.id === selected}
                    className={`w-full px-gutter-sm py-gutter-sm text-left ${e.id === selected ? 'bg-primary-container' : 'hover:bg-surface'}`}
                  >
                    <span className="flex justify-between gap-gutter-sm">
                      <span className="font-title text-title-md text-on-surface-strong">{e.client.fullName}</span>
                      <span className="font-label text-label-sm text-on-surface-muted">{when(e.createdAt)}</span>
                    </span>
                    <span className="block font-body text-body-sm text-on-surface-muted">Escalated by {e.escalatedBy.fullName}</span>
                    <span className="block truncate font-body text-body-sm">{e.reason}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-gutter-md">
          {!current ? (
            <p className="rounded bg-surface-card p-gutter-lg font-body text-body-md text-on-surface-muted">Select an escalation to review it.</p>
          ) : (
            <>
              <div className="space-y-gutter-sm rounded bg-surface-card p-gutter-md">
                <p className="font-title text-title-md text-on-surface-strong">
                  {current.client.fullName} · {current.status}
                </p>
                <p className="font-body text-body-sm text-on-surface-muted">
                  Escalated by {current.escalatedBy.fullName} on {when(current.createdAt)}: {current.reason}
                </p>
                {current.status === 'Open' && (
                  <div className="flex flex-wrap items-center gap-gutter-sm pt-gutter-xs">
                    {others.length > 0 ? (
                      <>
                        <label htmlFor="reassign-to" className="sr-only">
                          Reassign {current.client.fullName} to
                        </label>
                        <select
                          id="reassign-to"
                          value={chosen?.id ?? ''}
                          onChange={(ev) => {
                            setTarget(ev.target.value);
                            setConfirming(false);
                          }}
                          className="min-h-[44px] rounded-sm border border-outline bg-surface px-gutter-sm"
                        >
                          {others.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.fullName} ({a.clientCount} of {a.maxClients} clients)
                            </option>
                          ))}
                        </select>
                        <button type="button" disabled={busy} onClick={() => setConfirming(true)} className="min-h-[44px] rounded-full border border-outline px-gutter-md font-label text-label-lg">
                          Reassign client
                        </button>
                      </>
                    ) : (
                      <span className="font-body text-body-sm text-on-surface-muted">No other agent in your team to reassign to.</span>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void act(() => api('post', `/escalations/${current.id}/resolve`, { body: {} }), 'Escalation resolved')}
                      className="min-h-[44px] rounded-full bg-primary px-gutter-md font-label text-label-lg text-on-primary"
                    >
                      Resolve
                    </button>
                  </div>
                )}
                {confirming && chosen && (
                  <div role="alertdialog" aria-label="Confirm reassignment" className="space-y-gutter-sm rounded border border-outline p-gutter-md">
                    <p className="font-body text-body-md">
                      Reassign {current.client.fullName} from {current.escalatedBy.fullName} to {chosen.fullName}?
                    </p>
                    <div className="flex gap-gutter-sm">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void act(() => api('post', `/clients/${current.client.id}/reassign`, { body: { agentId: chosen.id } }), 'Client reassigned')}
                        className="min-h-[44px] rounded-full bg-primary px-gutter-md font-label text-label-lg text-on-primary"
                      >
                        Confirm reassignment
                      </button>
                      <button type="button" onClick={() => setConfirming(false)} className="min-h-[44px] rounded-full border border-outline px-gutter-md font-label text-label-lg">
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
              {current.status === 'Open' && me ? (
                <div className="h-[60vh]">
                  <ChatView key={current.conversationId} conversationId={current.conversationId} me={me} title={`${current.client.fullName} (escalated chat)`} />
                </div>
              ) : (
                <p className="font-body text-body-sm text-on-surface-muted">The chat closes to you once the escalation is resolved.</p>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}

export default function EscalationsPage() {
  return <EscalationsView />;
}
