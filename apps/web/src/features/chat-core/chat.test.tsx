// T063 chat core: live messages, optimistic send with ack, offline queue resent once with the
// same clientMessageId, waiting state, history paging. The socket is a fake; fetch is mocked.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatView } from './ChatView';
import { setSocketFactory, type ChatSocket } from './socket';
import { merge, type ChatItem } from './useChat';

type Handler = (...args: unknown[]) => void;

class FakeSocket {
  connected = true;
  handlers = new Map<string, Set<Handler>>();
  sent: { event: string; payload: Record<string, unknown> }[] = [];
  reply: (event: string, payload: Record<string, unknown>) => unknown = (event, p) =>
    event === 'message:send' ? { ok: true, id: `srv-${String(p.clientMessageId)}`, createdAt: '2026-12-19T10:00:00.000Z' } : { ok: true };
  on(e: string, h: Handler) {
    (this.handlers.get(e) ?? this.handlers.set(e, new Set()).get(e)!).add(h);
    return this;
  }
  off(e: string, h: Handler) {
    this.handlers.get(e)?.delete(h);
    return this;
  }
  fire(e: string, ...args: unknown[]) {
    for (const h of [...(this.handlers.get(e) ?? [])]) h(...args);
  }
  emit() {
    return this;
  }
  timeout() {
    return {
      emitWithAck: async (event: string, payload: unknown) => {
        if (!this.connected) throw new Error('timeout');
        this.sent.push({ event, payload: payload as Record<string, unknown> });
        return this.reply(event, payload as Record<string, unknown>);
      },
    };
  }
  connect() {
    this.connected = true;
    this.fire('connect');
    return this;
  }
  disconnect() {
    this.connected = false;
    this.fire('disconnect');
    return this;
  }
}

const me = { id: 'elena', fullName: 'Elena Rostova', role: 'Client' as const };
const msg = (n: number, from = 'maya'): ChatItem => ({
  id: `00000000-0000-7000-8000-${String(n).padStart(12, '0')}`,
  conversationId: 'c1',
  sender: { id: from, fullName: from === 'maya' ? 'Maya Santos' : 'Elena Rostova' },
  senderRole: from === 'maya' ? 'Agent' : 'Client',
  kind: 'Text',
  body: `m${n}`,
  clientMessageId: null,
  createdAt: new Date(Date.UTC(2026, 11, 19, 9, 0, n)).toISOString(),
  attachment: null,
});

let sock: FakeSocket;
let history: { items: ChatItem[]; hasMore: boolean }[];
const calls: string[] = [];

beforeEach(() => {
  sock = new FakeSocket();
  setSocketFactory(() => sock as unknown as ChatSocket);
  history = [{ items: [msg(2), msg(1)], hasMore: false }];
  calls.length = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      calls.push(url);
      if (url.includes('/messages')) return new Response(JSON.stringify(history.shift() ?? { items: [], hasMore: false }), { status: 200 });
      return new Response(null, { status: 204 });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const type = (text: string) => fireEvent.change(screen.getByLabelText('Message'), { target: { value: text } });
const send = () => fireEvent.click(screen.getByRole('button', { name: 'Send' }));

describe('chat view', () => {
  it('loads history oldest first and shows live messages', async () => {
    render(<ChatView conversationId="c1" me={me} />);
    await screen.findByText('m1');
    expect(screen.getAllByTestId('message').map((m) => m.textContent)).toEqual([expect.stringContaining('m1'), expect.stringContaining('m2')]);
    act(() => sock.fire('message:new', msg(3)));
    expect(await screen.findByText('m3')).toBeInTheDocument();
    // The same message twice is shown once.
    act(() => sock.fire('message:new', msg(3)));
    expect(screen.getAllByText('m3')).toHaveLength(1);
  });

  it('sends optimistically and replaces the pending copy on ack', async () => {
    render(<ChatView conversationId="c1" me={me} />);
    await screen.findByText('m1');
    type('Hello Maya');
    send();
    expect(screen.getByText('Hello Maya')).toBeInTheDocument();
    await waitFor(() => expect(sock.sent.filter((s) => s.event === 'message:send')).toHaveLength(1));
    await waitFor(() => expect(screen.queryByText('Sending…')).toBeNull());
    expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe('');
  });

  it('queues while offline, shows reconnecting, and resends once with the same clientMessageId', async () => {
    render(<ChatView conversationId="c1" me={me} />);
    await screen.findByText('m1');
    act(() => {
      sock.disconnect();
    });
    expect(screen.getByText(/Reconnecting/)).toBeInTheDocument();
    type('while offline');
    send();
    expect(screen.getByText('Sending…')).toBeInTheDocument();
    expect(sock.sent.filter((s) => s.event === 'message:send')).toHaveLength(0);
    act(() => {
      sock.connect();
    });
    await waitFor(() => expect(sock.sent.filter((s) => s.event === 'message:send')).toHaveLength(1));
    const first = sock.sent.find((s) => s.event === 'message:send')!.payload.clientMessageId;
    expect(first).toEqual(expect.any(String));
    // The server's message:new for it merges into the same bubble.
    act(() => sock.fire('message:new', { ...msg(9, 'elena'), body: 'while offline', clientMessageId: first }));
    await waitFor(() => expect(screen.getAllByText('while offline')).toHaveLength(1));
    expect(screen.queryByText(/Reconnecting/)).toBeNull();
  });

  it('a lost ack keeps the message queued and resends it with the same id', async () => {
    render(<ChatView conversationId="c1" me={me} />);
    await screen.findByText('m1');
    let drop = true;
    const base = sock.reply;
    sock.reply = (event, p) => {
      if (event === 'message:send' && drop) {
        drop = false;
        sock.connected = false;
        throw new Error('timeout');
      }
      return base(event, p);
    };
    type('retry me');
    send();
    await waitFor(() => expect(sock.sent.filter((s) => s.event === 'message:send')).toHaveLength(1));
    act(() => {
      sock.connect();
    });
    await waitFor(() => expect(sock.sent.filter((s) => s.event === 'message:send')).toHaveLength(2));
    const ids = sock.sent.filter((s) => s.event === 'message:send').map((s) => s.payload.clientMessageId);
    expect(ids[0]).toBe(ids[1]);
  });

  it('a waiting client cannot send and sees why', async () => {
    render(<ChatView conversationId="c1" me={me} disabledReason="You're waiting for an agent" />);
    await screen.findByText('m1');
    expect(screen.getByText("You're waiting for an agent")).toBeInTheDocument();
    expect(screen.getByLabelText('Message')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
  });

  it('empty and over-long messages cannot be sent', async () => {
    render(<ChatView conversationId="c1" me={me} />);
    await screen.findByText('m1');
    type('   ');
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    type('x'.repeat(2001));
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    expect(screen.getByText('2001 / 2000')).toBeInTheDocument();
  });

  it('loads older messages with the before cursor', async () => {
    history = [
      { items: [msg(32), msg(31)], hasMore: true },
      { items: [msg(30)], hasMore: false },
    ];
    render(<ChatView conversationId="c1" me={me} />);
    await screen.findByText('m31');
    fireEvent.click(screen.getByRole('button', { name: 'Load older messages' }));
    expect(await screen.findByText('m30')).toBeInTheDocument();
    expect(calls.some((u) => u.includes(`before=${msg(31).id}`))).toBe(true);
  });

  // Guards repeated requests for the same page while one is on its way (scroll events fire many
  // times near the top), and a failed page being an unhandled rejection with nothing on screen.
  it('asks for one older page at a time, and says when it fails', async () => {
    history = [{ items: [msg(32), msg(31)], hasMore: true }];
    render(<ChatView conversationId="c1" me={me} />);
    await screen.findByText('m31');
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockImplementation(async (url) => {
      calls.push(String(url));
      if (String(url).includes('before=')) throw new TypeError('Failed to fetch');
      return new Response(null, { status: 204 });
    });
    const older = screen.getByRole('button', { name: 'Load older messages' });
    fireEvent.click(older);
    fireEvent.click(older);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(calls.filter((u) => u.includes('before='))).toHaveLength(1);
    expect(screen.getByText('m31')).toBeInTheDocument();
  });

  it('marks the newest message from the other side as read', async () => {
    render(<ChatView conversationId="c1" me={me} />);
    await screen.findByText('m2');
    await waitFor(() => expect(calls.some((u) => u.endsWith('/conversations/c1/read'))).toBe(true));
  });

  it('access_revoked disables the composer', async () => {
    render(<ChatView conversationId="c1" me={me} />);
    await screen.findByText('m1');
    act(() => sock.fire('access_revoked', { conversationId: 'c1' }));
    expect(await screen.findByText('This conversation is no longer available to you')).toBeInTheDocument();
  });

  it('a chat that is gone (404) says so once, without "Not found" or "Say hello", and tells the page', async () => {
    vi.mocked(fetch).mockImplementation(async () =>
      new Response(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Not found' } }), { status: 404, headers: { 'content-type': 'application/json' } }),
    );
    const onRevoked = vi.fn();
    render(<ChatView conversationId="c1" me={me} onRevoked={onRevoked} />);
    expect(await screen.findByText('This conversation is no longer available to you')).toBeInTheDocument();
    expect(screen.queryByText('Not found')).toBeNull();
    expect(screen.queryByText('No messages yet. Say hello.')).toBeNull();
    expect(onRevoked).toHaveBeenCalledTimes(1);
  });
});

describe('merge', () => {
  it('replaces a pending copy by clientMessageId and sender, and keeps order', () => {
    const pending: ChatItem = { ...msg(5, 'elena'), id: 'local-x', clientMessageId: 'x', pending: true };
    const out = merge([msg(1), pending], [{ ...msg(5, 'elena'), clientMessageId: 'x' }]);
    expect(out.map((m) => m.id)).toEqual([msg(1).id, msg(5).id]);
    expect(out[1]!.pending).toBe(false);
  });
});
