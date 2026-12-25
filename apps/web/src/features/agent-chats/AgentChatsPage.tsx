import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { components } from '../../../../../packages/contracts/generated/ts/api';
import { api, ApiError } from '../../shared/api/client';
import { useSession } from '../../shared/session/SessionContext';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { useToast } from '../../shared/ui/Toast';
import { ChatView } from '../chat-core/ChatView';
import { acquireSocket, releaseSocket } from '../chat-core/socket';

// web/agent-chats (stories B1, B4): every conversation newest first, with escalation to the agent's
// manager. The Clients tab is the client list; this tab is the inbox.

type Conversation = components['schemas']['ConversationSummary'];

const when = (iso: string) => {
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
};

const latest = (c: Conversation) => (c.lastMessage ? Date.parse(c.lastMessage.createdAt) : 0);

export function EscalateForm({ conversationId, onDone }: { conversationId: string; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSending(true);
    setError(null);
    try {
      await api('post', `/conversations/${conversationId}/escalate`, { body: { reason: reason.trim() } });
      toast('Sent to your manager', 'success');
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong');
    } finally {
      setSending(false);
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-gutter-sm rounded bg-surface-card p-gutter-md">
      <label htmlFor="escalate-reason" className="block font-label text-label-lg text-on-surface-strong">
        Why does your manager need to see this chat?
      </label>
      <textarea
        id="escalate-reason"
        value={reason}
        maxLength={300}
        rows={2}
        onChange={(e) => setReason(e.target.value)}
        className="w-full rounded-sm border border-outline bg-surface px-gutter-sm py-gutter-xs font-body text-body-md"
      />
      {error && <p className="font-body text-body-sm text-error">{error}</p>}
      <div className="flex gap-gutter-sm">
        <button type="submit" disabled={sending || !reason.trim()} className="min-h-[44px] rounded-full bg-primary px-gutter-md font-label text-label-lg text-on-primary disabled:opacity-50">
          Escalate
        </button>
        <button type="button" onClick={onDone} className="min-h-[44px] rounded-full border border-outline px-gutter-md font-label text-label-lg">
          Cancel
        </button>
      </div>
    </form>
  );
}

export default function AgentChatsPage() {
  const { state } = useSession();
  const [convs, setConvs] = useState<Conversation[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'unread' | 'escalated'>('all');
  const [selected, setSelected] = useState<string | null>(null);
  const [escalating, setEscalating] = useState(false);
  const toast = useToast();
  const lostIds = useRef(new Set<string>());
  const convsRef = useRef(convs);
  convsRef.current = convs;

  const load = useCallback(async () => {
    setError(null);
    try {
      setConvs(((await api('get', '/conversations?limit=100')) as { items: Conversation[] }).items);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong');
    }
  }, []);

  // A chat this agent lost (the client moved to another agent): close it, say why and reload the
  // list. Before, the client stayed listed and opening them showed "Not found" over "Say hello".
  const lost = useCallback(
    (id: string) => {
      if (lostIds.current.has(id)) return;
      lostIds.current.add(id);
      const name = convsRef.current?.find((c) => c.id === id)?.client.fullName ?? 'This client';
      setSelected((s) => (s === id ? null : s));
      toast(`${name} is no longer assigned to you, so their chat was closed.`, 'info');
      void load();
    },
    [load, toast],
  );

  useEffect(() => {
    void load();
  }, [load]);

  // Live unread counts and newest message, so the list re-sorts as messages arrive.
  useEffect(() => {
    const s = acquireSocket();
    const onUnread = (e: { conversationId: string; unreadCount: number }) =>
      setConvs((cur) => cur?.map((c) => (c.id === e.conversationId ? { ...c, unreadCount: e.conversationId === selected ? 0 : e.unreadCount } : c)) ?? cur);
    const onNew = (m: NonNullable<Conversation['lastMessage']>) =>
      setConvs((cur) => cur?.map((c) => (c.id === m.conversationId ? { ...c, lastMessage: m } : c)) ?? cur);
    const onRevoked = (e: { conversationId: string }) => lost(e.conversationId);
    s.on('conversation:unread', onUnread);
    s.on('message:new', onNew);
    s.on('access_revoked', onRevoked);
    return () => {
      s.off('conversation:unread', onUnread);
      s.off('message:new', onNew);
      s.off('access_revoked', onRevoked);
      releaseSocket();
    };
  }, [selected, lost]);

  const shown = useMemo(
    () =>
      [...(convs ?? [])]
        .filter((c) => (filter === 'unread' ? c.unreadCount > 0 : filter === 'escalated' ? !!c.openEscalation : true))
        .sort((a, b) => latest(b) - latest(a)),
    [convs, filter],
  );

  const current = convs?.find((c) => c.id === selected) ?? null;

  const open = (id: string) => {
    setSelected(id);
    setEscalating(false);
    setConvs((cur) => cur?.map((c) => (c.id === id ? { ...c, unreadCount: 0 } : c)) ?? cur);
  };

  if (state.status !== 'signed-in') return <Skeleton lines={4} />;
  const me = { id: state.user.id, fullName: state.user.fullName, role: 'Agent' as const };
  const unread = (convs ?? []).reduce((n, c) => n + c.unreadCount, 0);

  return (
    <div className="space-y-gutter-lg py-gutter-lg">
      <div>
        <h1 className="font-headline text-headline-md text-on-surface-strong">Chats</h1>
        <p className="font-body text-body-sm text-on-surface-muted">{convs ? `${convs.length} ${convs.length === 1 ? 'conversation' : 'conversations'}, ${unread} unread ${unread === 1 ? 'message' : 'messages'}` : ' '}</p>
      </div>
      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {!convs && !error && <Skeleton lines={4} />}
      {convs && (
        <div className="grid grid-cols-1 gap-gutter-lg lg:grid-cols-[minmax(280px,1fr)_2fr]">
          <section className="rounded bg-surface-card p-gutter-md shadow-sm">
            <div role="radiogroup" aria-label="Show" className="flex flex-wrap gap-gutter-xs">
              {(['all', 'unread', 'escalated'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  role="radio"
                  aria-checked={filter === f}
                  onClick={() => setFilter(f)}
                  className={`min-h-[44px] rounded-full px-gutter-md font-label text-label-lg ${filter === f ? 'bg-primary text-on-primary' : 'border border-outline'}`}
                >
                  {f === 'all' ? 'All' : f === 'unread' ? 'Unread' : 'Escalated'}
                </button>
              ))}
            </div>
            {shown.length === 0 ? (
              <p className="py-gutter-md font-body text-body-sm text-on-surface-muted">{convs.length ? 'No chats match.' : 'No chats yet.'}</p>
            ) : (
              <ul className="mt-gutter-sm divide-y divide-outline" aria-label="Conversations">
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
                        <span className="block truncate font-body text-body-sm text-on-surface-muted">{!c.lastMessage ? 'No messages yet' : c.lastMessage.body.trim() || (c.lastMessage.attachment ? `File: ${c.lastMessage.attachment.fileName}` : '')}</span>
                        {c.openEscalation && <span className="mt-gutter-xs inline-block rounded-full bg-warning px-gutter-sm font-label text-label-sm text-on-warning">Escalated</span>}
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
          <section className="flex h-[70vh] flex-col gap-gutter-sm">
            {current ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                  {current.openEscalation ? (
                    <p className="font-body text-body-sm text-on-surface-muted">Escalated to your manager: {current.openEscalation.reason}</p>
                  ) : (
                    <span />
                  )}
                  {!current.openEscalation && !escalating && (
                    <button type="button" onClick={() => setEscalating(true)} className="min-h-[44px] rounded-full border border-outline px-gutter-md font-label text-label-lg">
                      Escalate to manager
                    </button>
                  )}
                </div>
                {escalating && (
                  <EscalateForm
                    conversationId={current.id}
                    onDone={() => {
                      setEscalating(false);
                      void load();
                    }}
                  />
                )}
                <div className="min-h-0 flex-1">
                  <ChatView key={current.id} conversationId={current.id} me={me} title={current.client.fullName} attachments onRevoked={() => lost(current.id)} />
                </div>
              </>
            ) : (
              <p className="rounded bg-surface-card p-gutter-lg font-body text-body-md text-on-surface-muted">Select a chat to open it.</p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
