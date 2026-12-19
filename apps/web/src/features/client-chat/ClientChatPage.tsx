import { useEffect, useState } from 'react';
import type { components } from '../../../../../packages/contracts/generated/ts/api';
import { api, ApiError } from '../../shared/api/client';
import { useSession } from '../../shared/session/SessionContext';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { ChatView } from '../chat-core/ChatView';

// web/client-chat, agent tab (T063, stories B1 and B3). The AI tab arrives with T064; until
// then it shows as a disabled tab so the layout matches the Stitch screen.

type Conversation = components['schemas']['ConversationSummary'];
export const WAITING = "You're waiting for an agent";

export default function ClientChatPage() {
  const { state } = useSession();
  const [conv, setConv] = useState<Conversation | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api('get', '/conversations')
      .then((r) => setConv((r as { items: Conversation[] }).items[0] ?? null))
      .catch((e: unknown) => setError(e instanceof ApiError ? e.message : 'Something went wrong'));
  }, []);

  if (state.status !== 'signed-in') return <Skeleton lines={4} />;
  const me = { id: state.user.id, fullName: state.user.fullName, role: 'Client' as const };
  const waiting = conv ? !conv.agent : state.user.agentStatus === 'Waiting';

  return (
    <div className="space-y-gutter-md py-gutter-lg">
      <h1 className="font-headline text-headline-md text-on-surface-strong">Chat</h1>
      <div role="tablist" aria-label="Chat with" className="flex gap-gutter-sm">
        <button role="tab" aria-selected="true" className="min-h-[44px] rounded-full bg-surface-dark px-gutter-md font-label text-label-lg text-on-surface-dark">
          {conv?.agent ? conv.agent.fullName : 'Your agent'}
        </button>
        <button role="tab" aria-selected="false" disabled title="Coming soon" className="min-h-[44px] rounded-full px-gutter-md font-label text-label-lg text-on-surface-muted opacity-60">
          AI assistant
        </button>
      </div>
      {error && <ErrorBanner message={error} />}
      {!conv && !error && <Skeleton lines={4} />}
      {conv && (
        <div className="h-[70vh]">
          <ChatView
            conversationId={conv.id}
            me={me}
            title={conv.agent ? `${conv.agent.fullName}, your assigned agent` : 'Your agent'}
            disabledReason={waiting ? WAITING : null}
          />
        </div>
      )}
    </div>
  );
}
