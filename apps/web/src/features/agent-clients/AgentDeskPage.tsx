import { useCallback, useEffect, useMemo, useState } from 'react';
import type { components } from '../../../../../packages/contracts/generated/ts/api';
import { api, ApiError } from '../../shared/api/client';
import { useSession } from '../../shared/session/SessionContext';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { useToast } from '../../shared/ui/Toast';
import { ChatView } from '../chat-core/ChatView';
import { acquireSocket, releaseSocket } from '../chat-core/socket';

// web/agent-dashboard, part 1 (T068, stories B2, F1, A4): counts, assigned clients with last
// message and unread badge, search and unread filter, the chat panel, and the Available/Away
// toggle. No reward element anywhere on this page (X9).

export type AgentDashboard = components['schemas']['AgentDashboardStaff'];
export type Conversation = components['schemas']['ConversationSummary'];

const when = (iso: string) => {
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
};

function Stat({ label, value, note }: { label: string; value: number; note: string }) {
  return (
    <section className="rounded bg-surface-card p-gutter-lg shadow-sm">
      <p className="font-label text-label-sm uppercase text-on-surface-muted">{label}</p>
      <p className="font-display text-display-md-mobile text-on-surface-strong" data-testid={`stat-${label}`}>
        {value}
      </p>
      <p className="font-body text-body-sm text-on-surface-muted">{note}</p>
    </section>
  );
}

export default function AgentDeskPage() {
  const { state } = useSession();
  const toast = useToast();
  const [dash, setDash] = useState<AgentDashboard | null>(null);
  const [convs, setConvs] = useState<Conversation[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [d, c] = await Promise.all([api('get', '/dashboard'), api('get', '/conversations?limit=100')]);
      setDash(d as AgentDashboard);
      setConvs((c as { items: Conversation[] }).items);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Live unread counts and last messages for the list.
  useEffect(() => {
    const s = acquireSocket();
    const onUnread = (e: { conversationId: string; unreadCount: number }) =>
      setConvs((cur) => cur?.map((c) => (c.id === e.conversationId ? { ...c, unreadCount: e.conversationId === selected ? 0 : e.unreadCount } : c)) ?? cur);
    const onNew = (m: NonNullable<Conversation['lastMessage']>) =>
      setConvs((cur) => cur?.map((c) => (c.id === m.conversationId ? { ...c, lastMessage: m } : c)) ?? cur);
    s.on('conversation:unread', onUnread);
    s.on('message:new', onNew);
    return () => {
      s.off('conversation:unread', onUnread);
      s.off('message:new', onNew);
      releaseSocket();
    };
  }, [selected]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (convs ?? []).filter((c) => (!needle || c.client.fullName.toLowerCase().includes(needle)) && (!unreadOnly || c.unreadCount > 0));
  }, [convs, q, unreadOnly]);

  const unreadChats = (convs ?? []).filter((c) => c.unreadCount > 0).length;
  const current = convs?.find((c) => c.id === selected) ?? null;

  const open = (id: string) => {
    setSelected(id);
    setConvs((cur) => cur?.map((c) => (c.id === id ? { ...c, unreadCount: 0 } : c)) ?? cur);
  };

  const toggle = async () => {
    if (!dash) return;
    const next = dash.availability === 'Available' ? 'Away' : 'Available';
    setSaving(true);
    try {
      await api('put', '/me/availability', { body: { availability: next } });
      setDash({ ...dash, availability: next });
      toast(next === 'Available' ? "You're available for new clients" : "You're away. You keep your clients but get no new ones", 'success');
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Could not change your availability', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (state.status !== 'signed-in') return <Skeleton lines={4} />;
  const me = { id: state.user.id, fullName: state.user.fullName, role: 'Agent' as const };

  return (
    <div className="space-y-gutter-lg py-gutter-lg">
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <h1 className="font-headline text-headline-md text-on-surface-strong">Agent desk</h1>
        {dash && (
          <button
            type="button"
            role="switch"
            aria-checked={dash.availability === 'Available'}
            aria-label="Available for new clients"
            disabled={saving}
            onClick={() => void toggle()}
            className={`min-h-[44px] rounded-full px-gutter-md font-label text-label-lg ${dash.availability === 'Available' ? 'bg-success text-on-success' : 'bg-surface-dark text-on-surface-dark'}`}
          >
            {dash.availability === 'Available' ? 'Available' : 'Away'}
          </button>
        )}
      </div>
      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {!dash && !error && <Skeleton lines={4} />}
      {dash && (
        <div className="grid gap-gutter-lg md:grid-cols-3">
          <Stat label="Assigned clients" value={dash.clientCount} note={`Limit ${dash.maxClients}`} />
          <Stat label="Open chats" value={unreadChats} note="Conversations with unread messages" />
          <Stat label="Pending estimates" value={dash.pendingEstimates} note="Waiting for your review" />
        </div>
      )}
      {convs && (
        <div className="grid grid-cols-1 gap-gutter-lg lg:grid-cols-[minmax(280px,1fr)_2fr]">
          <section className="rounded bg-surface-card p-gutter-md shadow-sm">
            <h2 className="font-title text-title-lg text-on-surface-strong">Assigned clients</h2>
            <label htmlFor="client-search" className="sr-only">
              Search clients
            </label>
            <input
              id="client-search"
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search by name"
              className="mt-gutter-sm w-full rounded-sm border border-outline px-gutter-sm py-gutter-xs font-body text-body-md"
            />
            <label className="mt-gutter-sm flex min-h-[44px] items-center gap-gutter-sm font-body text-body-sm">
              <input type="checkbox" checked={unreadOnly} onChange={(e) => setUnreadOnly(e.target.checked)} />
              Unread only
            </label>
            {shown.length === 0 ? (
              <p className="py-gutter-md font-body text-body-sm text-on-surface-muted">{convs.length ? 'No clients match.' : 'No clients are assigned to you yet.'}</p>
            ) : (
              <ul className="divide-y divide-outline" aria-label="Clients">
                {shown.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => open(c.id)}
                      aria-current={c.id === selected}
                      className={`flex w-full items-start justify-between gap-gutter-md px-gutter-sm py-gutter-sm text-left ${c.id === selected ? 'bg-primary-container' : 'hover:bg-surface'}`}
                    >
                      <span className="min-w-0">
                        <span className="block font-title text-title-md text-on-surface-strong">{c.client.fullName}</span>
                        <span className="block truncate font-body text-body-sm text-on-surface-muted">{c.lastMessage?.body ?? 'No messages yet'}</span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-gutter-xs">
                        {c.lastMessage && <span className="font-label text-label-sm text-on-surface-muted">{when(c.lastMessage.createdAt)}</span>}
                        {c.unreadCount > 0 && (
                          <span aria-label={`${c.unreadCount} unread`} className="rounded-full bg-primary px-gutter-sm font-label text-label-sm text-on-primary">
                            {c.unreadCount}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="h-[70vh]">
            {current ? (
              <ChatView key={current.id} conversationId={current.id} me={me} title={current.client.fullName} attachments />
            ) : (
              <p className="rounded bg-surface-card p-gutter-lg font-body text-body-md text-on-surface-muted">Select a client to open the conversation.</p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
