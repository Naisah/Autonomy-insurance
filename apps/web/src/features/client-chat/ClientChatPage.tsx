import { useEffect, useState } from 'react';
import type { components } from '../../../../../packages/contracts/generated/ts/api';
import { api, ApiError } from '../../shared/api/client';
import { useSession } from '../../shared/session/SessionContext';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { ChatView } from '../chat-core/ChatView';
import { AiChat } from '../client-ai/AiChat';

// web/client-chat, agent and AI tabs (T063, T064; stories B1, B3, E1, E2).

type Conversation = components['schemas']['ConversationSummary'];
export const WAITING = "You're waiting for an agent";

export default function ClientChatPage() {
  const { state } = useSession();
  const [conv, setConv] = useState<Conversation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'agent' | 'ai'>('agent');

  const load = () => {
    setError(null);
    api('get', '/conversations')
      .then((r) => setConv((r as { items: Conversation[] }).items[0] ?? null))
      .catch((e: unknown) => setError(e instanceof ApiError ? e.message : 'Something went wrong'));
  };
  useEffect(load, []);

  if (state.status !== 'signed-in') return <Skeleton lines={4} />;
  const me = { id: state.user.id, fullName: state.user.fullName, role: 'Client' as const };
  const waiting = conv ? !conv.agent : state.user.agentStatus === 'Waiting';

  return (
    <div className="space-y-gutter-md py-gutter-lg">
      <h1 className="font-headline text-headline-md text-on-surface-strong">Chat</h1>
      <div role="tablist" aria-label="Chat with" className="flex gap-gutter-sm">
        <button
          role="tab"
          aria-selected={tab === 'agent'}
          type="button"
          onClick={() => setTab('agent')}
          className={`min-h-[44px] rounded-full px-gutter-md font-label text-label-lg ${
            tab === 'agent' ? 'bg-surface-dark text-on-surface-dark' : 'border border-outline text-on-surface-strong'
          }`}
        >
          {conv?.agent ? conv.agent.fullName : 'Your agent'}
        </button>
        <button
          role="tab"
          aria-selected={tab === 'ai'}
          type="button"
          onClick={() => setTab('ai')}
          className={`min-h-[44px] rounded-full px-gutter-md font-label text-label-lg ${
            tab === 'ai' ? 'bg-surface-dark text-on-surface-dark' : 'border border-outline text-on-surface-strong'
          }`}
        >
          AI assistant
        </button>
      </div>
      {tab === 'ai' ? (
        <AiChat />
      ) : (
        <>
          {error && <ErrorBanner message={error} onRetry={load} />}
          {!conv && !error && <Skeleton lines={4} />}
          {conv && (
            <div className="h-[70vh]">
              <ChatView
                conversationId={conv.id}
                me={me}
                title={conv.agent ? `${conv.agent.fullName}, your assigned agent` : 'Your agent'}
                disabledReason={waiting ? WAITING : null}
                attachments
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}
