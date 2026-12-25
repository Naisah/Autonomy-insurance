import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import type { components } from '../../../../../packages/contracts/generated/ts/api';
import { api, ApiError } from '../../shared/api/client';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Link } from '../../shared/ui/Link';
import { Skeleton } from '../../shared/ui/Skeleton';

// web/client-ai (T064, stories E1 and E2): general-knowledge AI assistant and handoff to agent.

type AiMessage = components['schemas']['AiMessage'];
type AiConversation = components['schemas']['AiConversation'];
type AiReply = components['schemas']['AiReply'];
type AgentStatus = components['schemas']['AgentStatus'];

export const BODY_MAX = 1000;
export const RATE_LIMIT_TEXT = 'You can send 20 messages an hour to the assistant. Try again later.';
export const UNAVAILABLE_TEXT = 'The AI assistant is temporarily unavailable. You can still talk to your agent.';
export const WAITING_HANDOFF_TEXT = "You're waiting for an agent. Your message will be delivered once one is assigned.";

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

function Bubble({ m }: { m: AiMessage }) {
  const mine = m.role === 'User';
  const bubbleStyle = mine
    ? 'bg-primary text-on-primary'
    : m.refused
      ? 'border border-outline bg-surface text-on-surface-muted opacity-80'
      : 'bg-surface-card text-on-surface-strong';

  return (
    <li className={`flex ${mine ? 'justify-end' : 'justify-start'}`} data-testid="ai-message" data-refused={m.refused ? 'true' : undefined}>
      <div className={`max-w-[75%] rounded px-gutter-md py-gutter-sm ${bubbleStyle}`}>
        {!mine && <p className="font-label text-label-sm opacity-80">AI assistant</p>}
        <p className="whitespace-pre-wrap break-words font-body text-body-md">{m.body}</p>
        <p className="mt-gutter-xs text-right font-label text-label-sm opacity-80">{time(m.createdAt)}</p>
      </div>
    </li>
  );
}

export function AiChat() {
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [handoffSuggested, setHandoffSuggested] = useState(false);
  const [handoffStatus, setHandoffStatus] = useState<AgentStatus | null>(null);
  const [handingOff, setHandingOff] = useState(false);
  const [clearing, setClearing] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    let active = true;
    api('get', '/ai/conversation')
      .then((res) => {
        if (!active) return;
        setMessages((res as AiConversation).messages);
      })
      .catch((e: unknown) => {
        if (active) setError(e instanceof ApiError ? e.message : 'Something went wrong');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const trimmed = draft.trim();
  const tooLong = draft.length > BODY_MAX;
  const canSend = !sending && trimmed.length > 0 && !tooLong;

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!canSend) return;
    setSending(true);
    setError(null);
    try {
      const res = (await api('post', '/ai/conversation/messages', { body: { body: trimmed } })) as AiReply;
      setMessages((prev) => [...prev, res.userMessage, res.reply]);
      setHandoffSuggested(res.handoffSuggested);
      setDraft('');
    } catch (e: unknown) {
      if (e instanceof ApiError) {
        if (e.code === 'RATE_LIMITED' || e.status === 429) setError(RATE_LIMIT_TEXT);
        else if (e.code === 'AI_UNAVAILABLE' || e.status === 503) setError(UNAVAILABLE_TEXT);
        else setError(e.message);
      } else {
        setError('Something went wrong');
      }
    } finally {
      setSending(false);
    }
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void submit();
    }
  };

  const onHandoff = async () => {
    setHandingOff(true);
    setError(null);
    try {
      const res = (await api('post', '/ai/conversation/handoff')) as { agentStatus: AgentStatus };
      setHandoffStatus(res.agentStatus);
      setHandoffSuggested(false);
    } catch (e: unknown) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong');
    } finally {
      setHandingOff(false);
    }
  };

  const onClear = async () => {
    if (!window.confirm('Clear your AI chat? This deletes your AI conversation history.')) return;
    setClearing(true);
    setError(null);
    try {
      await api('delete', '/ai/conversation/messages');
      setMessages([]);
      setHandoffSuggested(false);
      setHandoffStatus(null);
    } catch (e: unknown) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong');
    } finally {
      setClearing(false);
    }
  };

  return (
    <div className="space-y-gutter-md py-gutter-lg">
      <div className="flex flex-wrap items-start justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-md text-on-surface-strong">AI assistant</h1>
          <p className="font-body text-body-sm text-on-surface-muted">
            General questions only. For your own policy, premium or claim, talk to your agent.
          </p>
        </div>
        <div className="flex flex-wrap gap-gutter-sm">
          <button
            type="button"
            onClick={() => void onHandoff()}
            disabled={handingOff}
            data-highlighted={handoffSuggested ? 'true' : 'false'}
            className={`min-h-[44px] rounded-full px-gutter-md font-label text-label-lg transition-colors duration-state-change disabled:opacity-50 ${
              handoffSuggested
                ? 'bg-primary text-on-primary ring-2 ring-primary ring-offset-2'
                : 'border border-outline bg-surface-card text-on-surface-strong hover:bg-surface'
            }`}
          >
            Talk to my agent
          </button>
          <button
            type="button"
            onClick={() => void onClear()}
            disabled={clearing || messages.length === 0}
            className="min-h-[44px] rounded-full border border-outline px-gutter-md font-label text-label-lg text-on-surface-strong hover:bg-surface disabled:opacity-50"
          >
            Clear my AI chat
          </button>
        </div>
      </div>

      {handoffStatus === 'Assigned' && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-gutter-sm rounded-sm bg-secondary-container px-gutter-md py-gutter-sm font-body text-body-sm text-on-secondary-container">
          <span>Sent to your agent</span>
          <Link href="/client/chat" className="font-label text-label-lg text-primary underline">
            Open agent chat
          </Link>
        </div>
      )}
      {handoffStatus === 'Waiting' && (
        <p role="status" className="rounded-sm bg-secondary-container px-gutter-md py-gutter-sm font-body text-body-sm text-on-secondary-container">
          {WAITING_HANDOFF_TEXT}
        </p>
      )}
      {error && <ErrorBanner message={error} />}

      <div className="flex h-[65vh] min-h-[420px] flex-col rounded bg-surface">
        <ul ref={listRef} className="flex-1 space-y-gutter-sm overflow-y-auto p-gutter-md" aria-label="AI messages" aria-live="polite">
          {loading && <Skeleton lines={4} />}
          {!loading && messages.length === 0 && (
            <li className="text-center font-body text-body-sm text-on-surface-muted">
              Ask a general question about term life insurance, premiums or claims.
            </li>
          )}
          {messages.map((m) => (
            <Bubble key={m.id} m={m} />
          ))}
          {/* A slow provider can take up to 10 seconds; say something is happening. */}
          {sending && <li className="font-body text-body-sm text-on-surface-muted">The assistant is thinking…</li>}
        </ul>

        <form onSubmit={(e) => void submit(e)} className="border-t border-outline p-gutter-sm">
          <div className="flex items-end gap-gutter-sm">
            <label htmlFor="ai-input" className="sr-only">
              Ask the AI assistant
            </label>
            <textarea
              id="ai-input"
              rows={2}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={onKey}
              placeholder="Ask a general question..."
              className="flex-1 resize-none rounded-sm border border-outline bg-surface-card px-gutter-sm py-gutter-xs font-body text-body-md"
            />
            <button
              type="submit"
              disabled={!canSend}
              className="min-h-[44px] rounded-full bg-primary px-gutter-md font-label text-label-lg text-on-primary disabled:opacity-50"
            >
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
    </div>
  );
}

export default function ClientAiPage() {
  return <AiChat />;
}
