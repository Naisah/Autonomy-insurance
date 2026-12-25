import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { AttachButton } from '../chat-attachments/AttachButton';
import { AttachmentChip } from '../chat-attachments/AttachmentChip';
import { BODY_MAX, useChat, type ChatItem, type ChatOptions } from './useChat';

// Message list and composer for one conversation (T063; reused by the agent desk T068).

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

function Bubble({ m, mine }: { m: ChatItem; mine: boolean }) {
  if (m.kind === 'System') {
    return <li className="text-center font-body text-body-sm text-on-surface-muted">{m.body}</li>;
  }
  return (
    <li className={`flex ${mine ? 'justify-end' : 'justify-start'}`} data-testid="message">
      <div className={`max-w-[75%] rounded px-gutter-md py-gutter-sm ${mine ? 'bg-primary text-on-primary' : 'bg-surface-card text-on-surface-strong'}`}>
        {!mine && m.sender && <p className="font-label text-label-sm opacity-80">{m.sender.fullName}</p>}
        {m.body && <p className="whitespace-pre-wrap break-words font-body text-body-md">{m.body}</p>}
        {m.attachment && <AttachmentChip attachment={m.attachment} mine={mine} />}
        <p className="mt-gutter-xs text-right font-label text-label-sm opacity-80">
          {m.failed ? m.failed : m.pending ? 'Sending…' : time(m.createdAt)}
        </p>
      </div>
    </li>
  );
}

export interface ChatViewProps extends ChatOptions {
  /** When set, the composer is disabled and shows this text (for example the waiting state). */
  disabledReason?: string | null;
  title?: string;
  /** Shows the Attach button (client and assigned agent only, story B5). */
  attachments?: boolean;
  /** Called once when the person loses access to this chat. */
  onRevoked?: () => void;
}

export function ChatView({ conversationId, me, disabledReason, title, attachments, onRevoked }: ChatViewProps) {
  const chat = useChat({ conversationId, me });
  const [draft, setDraft] = useState('');
  const listRef = useRef<HTMLUListElement>(null);
  const stick = useRef(true);
  const blocked = disabledReason ?? (chat.revoked ? 'This conversation is no longer available to you' : null);

  useEffect(() => {
    if (chat.revoked) onRevoked?.();
  }, [chat.revoked]);

  // Keep the newest message in view unless the user scrolled up to read history.
  useEffect(() => {
    const el = listRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [chat.items]);

  const onScroll = () => {
    const el = listRef.current;
    if (!el) return;
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
    if (el.scrollTop < 40 && chat.hasMore) {
      const before = el.scrollHeight;
      void chat.loadOlder().then(() => {
        if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight - before;
      });
    }
  };

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (blocked) return;
    if (chat.send(draft)) setDraft('');
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  const tooLong = draft.length > BODY_MAX;
  const canSend = !blocked && draft.trim().length > 0 && !tooLong;

  return (
    <div className="flex h-full min-h-[420px] flex-col rounded bg-surface">
      {title && <h2 className="border-b border-outline px-gutter-md py-gutter-sm font-title text-title-md text-on-surface-strong">{title}</h2>}
      {chat.connection === 'reconnecting' && (
        <p role="status" className="bg-secondary-container px-gutter-md py-gutter-xs text-center font-body text-body-sm text-on-secondary-container">
          Reconnecting… messages will send when you're back online.
        </p>
      )}
      {chat.error && <ErrorBanner message={chat.error} />}
      <ul ref={listRef} onScroll={onScroll} className="flex-1 space-y-gutter-sm overflow-y-auto p-gutter-md" aria-label="Messages" aria-live="polite">
        {chat.hasMore && (
          <li className="text-center">
            <button type="button" onClick={() => void chat.loadOlder()} className="min-h-[44px] font-label text-label-lg text-primary hover:underline">
              Load older messages
            </button>
          </li>
        )}
        {chat.loading && <Skeleton lines={4} />}
        {!chat.loading && !chat.revoked && chat.items.length === 0 && (
          // "Say hello" only when they can: a waiting client's composer is off.
          <li className="text-center font-body text-body-sm text-on-surface-muted">{blocked ? 'No messages yet.' : 'No messages yet. Say hello.'}</li>
        )}
        {chat.items.map((m) => (
          <Bubble key={m.clientMessageId ? `${m.sender?.id}:${m.clientMessageId}` : m.id} m={m} mine={m.sender?.id === me.id} />
        ))}
      </ul>
      <form onSubmit={submit} className="border-t border-outline p-gutter-sm">
        {blocked && <p className="px-gutter-sm pb-gutter-xs font-body text-body-sm text-on-surface-muted">{blocked}</p>}
        <div className="flex flex-wrap items-end gap-gutter-sm">
          <label htmlFor="chat-input" className="sr-only">
            Message
          </label>
          <textarea
            id="chat-input"
            rows={2}
            value={draft}
            disabled={!!blocked}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKey}
            placeholder={blocked ? '' : 'Write a message'}
            className="flex-1 resize-none rounded-sm border border-outline bg-surface-card px-gutter-sm py-gutter-xs font-body text-body-md disabled:opacity-60"
          />
          {attachments && conversationId && (
            <AttachButton
              conversationId={conversationId}
              disabled={!!blocked}
              caption={() => draft}
              onSent={(m) => {
                chat.add(m);
                setDraft('');
              }}
            />
          )}
          <button type="submit" disabled={!canSend} className="min-h-[44px] rounded-full bg-primary px-gutter-md font-label text-label-lg text-on-primary disabled:opacity-50">
            Send
          </button>
        </div>
        {draft.length > BODY_MAX - 200 && (
          <p className={`px-gutter-sm pt-gutter-xs font-label text-label-sm ${tooLong ? 'text-error' : 'text-on-surface-muted'}`}>
            {draft.length} / {BODY_MAX}
          </p>
        )}
      </form>
    </div>
  );
}
