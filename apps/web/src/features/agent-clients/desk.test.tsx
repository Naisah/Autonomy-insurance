// T068 agent desk: counts match the list, search and unread filter, opening a chat clears its
// badge, the Available/Away toggle calls the route, and no reward element. fetch is mocked and
// the socket is a stub.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAccessToken } from '../../shared/api/client';
import { resetSessionRestore, SessionProvider } from '../../shared/session/SessionContext';
import { ToastProvider } from '../../shared/ui/Toast';
import { setSocketFactory, type ChatSocket } from '../chat-core/socket';
import AgentDeskPage, { type AgentDashboard, type Conversation } from './AgentDeskPage';

type Handler = (...args: unknown[]) => void;
const handlers = new Map<string, Set<Handler>>();
const stub = {
  connected: false,
  on: (e: string, h: Handler) => (handlers.get(e) ?? handlers.set(e, new Set()).get(e)!).add(h),
  off: (e: string, h: Handler) => handlers.get(e)?.delete(h),
  emit: () => undefined,
  connect: () => undefined,
  disconnect: () => undefined,
  timeout: () => ({ emitWithAck: async () => ({ ok: true }) }),
};
const fire = (e: string, v: unknown) => handlers.get(e)?.forEach((h) => h(v));

const agent = { id: 'maya', email: 'maya@example.com', fullName: 'Maya Santos', role: 'Agent', status: 'Active', availability: 'Available' };
const dash: AgentDashboard = { role: 'Agent', availability: 'Available', clientCount: 3, maxClients: 10, unreadConversations: 1, pendingEstimates: 2, openClaims: 0 };
const conv = (id: string, name: string, unread: number, body: string | null): Conversation => ({
  id,
  client: { id: `${id}-client`, fullName: name },
  agent: { id: 'maya', fullName: 'Maya Santos' },
  unreadCount: unread,
  openEscalation: null,
  lastMessage: body
    ? { id: `${id}-m`, conversationId: id, sender: { id: `${id}-client`, fullName: name }, senderRole: 'Client', kind: 'Text', body, clientMessageId: 'x', createdAt: new Date().toISOString(), attachment: null }
    : null,
});
const convs = [conv('c1', 'Elena Rostova', 2, 'Can we add my daughter?'), conv('c2', 'Leo Mendoza', 0, 'Thanks Maya!'), conv('c3', 'Jordan Reyes', 0, null)];

const requests: { url: string; method: string; body?: string }[] = [];
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

beforeEach(() => {
  handlers.clear();
  requests.length = 0;
  resetSessionRestore();
  setSocketFactory(() => stub as unknown as ChatSocket);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      requests.push({ url, method: init.method ?? 'GET', body: init.body as string | undefined });
      if (url.endsWith('/auth/refresh')) return json(200, { accessToken: 't', expiresInSeconds: 900 });
      if (url.endsWith('/auth/me')) return json(200, agent);
      if (url.endsWith('/dashboard')) return json(200, dash);
      if (url.includes('/conversations?')) return json(200, { items: convs, nextCursor: null });
      if (url.endsWith('/me/availability')) return json(200, { ...agent, availability: 'Away' });
      if (url.includes('/messages')) return json(200, { items: [], hasMore: false });
      return new Response(null, { status: 204 });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setAccessToken(null);
});

const mount = () =>
  render(
    <SessionProvider>
      <ToastProvider>
        <AgentDeskPage />
      </ToastProvider>
    </SessionProvider>,
  );

const clientNames = () => within(screen.getByRole('list', { name: 'Clients' })).getAllByRole('button').map((b) => b.querySelector('span span')!.textContent);

describe('agent desk', () => {
  it('counts match the list', async () => {
    mount();
    await screen.findByText('Elena Rostova');
    expect(screen.getByTestId('stat-Assigned clients')).toHaveTextContent('3');
    expect(clientNames()).toHaveLength(dash.clientCount);
    expect(screen.getByTestId('stat-Open chats')).toHaveTextContent(String(dash.unreadConversations));
    expect(screen.getByTestId('stat-Pending estimates')).toHaveTextContent('2');
    expect(screen.getByLabelText('2 unread')).toBeInTheDocument();
  });

  it('search and the unread filter narrow the list', async () => {
    mount();
    await screen.findByText('Elena Rostova');
    fireEvent.change(screen.getByLabelText('Search clients'), { target: { value: 'leo' } });
    expect(clientNames()).toEqual(['Leo Mendoza']);
    fireEvent.change(screen.getByLabelText('Search clients'), { target: { value: '' } });
    fireEvent.click(screen.getByLabelText('Unread only'));
    expect(clientNames()).toEqual(['Elena Rostova']);
  });

  it('opening a client shows the chat and clears the unread badge', async () => {
    mount();
    fireEvent.click(await screen.findByText('Elena Rostova'));
    expect(screen.queryByLabelText('2 unread')).toBeNull();
    expect(await screen.findByRole('heading', { name: 'Elena Rostova' })).toBeInTheDocument();
    expect(screen.getByLabelText('Message')).toBeEnabled();
  });

  it('live unread updates reach the list', async () => {
    mount();
    await screen.findByText('Leo Mendoza');
    act(() => fire('conversation:unread', { conversationId: 'c2', unreadCount: 4 }));
    expect(await screen.findByLabelText('4 unread')).toBeInTheDocument();
  });

  it('the Available/Away toggle calls PUT /me/availability and shows a toast', async () => {
    mount();
    const sw = await screen.findByRole('switch', { name: 'Available for new clients' });
    expect(sw).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(sw);
    await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'false'));
    const put = requests.find((r) => r.url.endsWith('/me/availability'))!;
    expect(put.method).toBe('PUT');
    expect(JSON.parse(put.body!)).toEqual({ availability: 'Away' });
    expect(await screen.findByText(/You're away/)).toBeInTheDocument();
  });

  it('shows no reward element', async () => {
    mount();
    await screen.findByText('Elena Rostova');
    expect(document.body.textContent).not.toMatch(/reward|Bronze|Silver|Gold|Platinum|payout/i);
  });
});
