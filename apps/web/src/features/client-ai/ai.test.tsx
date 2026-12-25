// T064 web AI tab: load conversation, send question, 429/503 errors, handoff (Assigned & Waiting),
// refused styling, and clear chat. fetch is mocked; the server side is tested in core-api.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiChat, RATE_LIMIT_TEXT, UNAVAILABLE_TEXT, WAITING_HANDOFF_TEXT } from './AiChat';

type Msg = { id: string; role: 'User' | 'Assistant'; body: string; refused?: boolean; createdAt: string };

const msg = (over: Partial<Msg> = {}): Msg => ({
  id: 'm1',
  role: 'User',
  body: 'What is a beneficiary?',
  refused: false,
  createdAt: '2026-12-20T00:00:00.000Z',
  ...over,
});

let initialMessages: Msg[] = [];
let calls: { method: string; url: string; body?: unknown }[] = [];
let reply: (method: string, url: string) => { status: number; body: unknown } = () => ({ status: 200, body: {} });

beforeEach(() => {
  initialMessages = [];
  calls = [];
  reply = () => ({ status: 200, body: {} });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const path = new URL(url).pathname + new URL(url).search;
      const method = init.method ?? 'GET';
      calls.push({ method, url: path, body: init.body ? JSON.parse(String(init.body)) : undefined });
      if (method === 'GET' && path === '/ai/conversation') {
        return new Response(JSON.stringify({ id: 'c1', messages: initialMessages }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      const r = reply(method, path);
      return new Response(r.status === 204 ? null : JSON.stringify(r.body), {
        status: r.status,
        headers: { 'content-type': 'application/json' },
      });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('AiChat', () => {
  it('loads messages and shows the AI assistant label and disclaimer', async () => {
    initialMessages = [
      msg({ id: 'm1', role: 'User', body: 'Hello' }),
      msg({ id: 'm2', role: 'Assistant', body: 'I cannot advise on your claim.', refused: true }),
    ];
    render(<AiChat />);
    expect(screen.getByRole('heading', { name: 'AI assistant' })).toBeInTheDocument();
    expect(screen.getByText(/General questions only/)).toBeInTheDocument();
    expect(await screen.findByText('Hello')).toBeInTheDocument();
    const refusedText = screen.getByText('I cannot advise on your claim.');
    expect(refusedText.closest('[data-testid="ai-message"]')).toHaveAttribute('data-refused', 'true');
  });

  it('sends a question, appends both messages, and highlights handoff when suggested', async () => {
    reply = (m, url) => {
      if (m === 'POST' && url === '/ai/conversation/messages') {
        return {
          status: 200,
          body: {
            userMessage: msg({ id: 'u1', role: 'User', body: 'What is a beneficiary?' }),
            reply: msg({ id: 'a1', role: 'Assistant', body: 'The person who receives the benefit.' }),
            handoffSuggested: true,
            source: 'fallback',
          },
        };
      }
      return { status: 404, body: {} };
    };

    render(<AiChat />);
    await screen.findByText(/Ask a general question/);
    const sendBtn = screen.getByRole('button', { name: 'Send' });
    expect(sendBtn).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Ask the AI assistant'), { target: { value: 'What is a beneficiary?' } });
    expect(sendBtn).toBeEnabled();
    fireEvent.click(sendBtn);

    expect(screen.getByText('The assistant is thinking…')).toBeInTheDocument();
    expect(await screen.findByText('What is a beneficiary?')).toBeInTheDocument();
    expect(screen.getByText('The person who receives the benefit.')).toBeInTheDocument();
    expect(screen.queryByText('The assistant is thinking…')).toBeNull();
    expect(screen.getByRole('button', { name: 'Talk to my agent' })).toHaveAttribute('data-highlighted', 'true');
  });

  it('shows the rate limit message on 429', async () => {
    reply = () => ({ status: 429, body: { error: { code: 'RATE_LIMITED', message: 'Too many requests' } } });
    render(<AiChat />);
    await screen.findByText(/Ask a general question/);

    fireEvent.change(screen.getByLabelText('Ask the AI assistant'), { target: { value: 'Hello?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(await screen.findByText(RATE_LIMIT_TEXT)).toBeInTheDocument();
  });

  it('shows friendly text on 503 and keeps Talk to my agent working', async () => {
    reply = (m, url) => {
      if (m === 'POST' && url === '/ai/conversation/messages') {
        return { status: 503, body: { error: { code: 'AI_UNAVAILABLE', message: 'Provider down' } } };
      }
      if (m === 'POST' && url === '/ai/conversation/handoff') {
        return { status: 201, body: { message: { id: 'h1' }, agentStatus: 'Assigned' } };
      }
      return { status: 404, body: {} };
    };

    render(<AiChat />);
    await screen.findByText(/Ask a general question/);

    fireEvent.change(screen.getByLabelText('Ask the AI assistant'), { target: { value: 'Hello?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText(UNAVAILABLE_TEXT)).toBeInTheDocument();

    const agentBtn = screen.getByRole('button', { name: 'Talk to my agent' });
    expect(agentBtn).toBeEnabled();
    fireEvent.click(agentBtn);

    expect(await screen.findByText('Sent to your agent')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open agent chat' })).toHaveAttribute('href', '/client/chat');
  });

  it('shows waiting text when handoff returns agentStatus Waiting', async () => {
    reply = (m, url) => {
      if (m === 'POST' && url === '/ai/conversation/handoff') {
        return { status: 201, body: { message: { id: 'h1' }, agentStatus: 'Waiting' } };
      }
      return { status: 404, body: {} };
    };

    render(<AiChat />);
    await screen.findByText(/Ask a general question/);
    fireEvent.click(screen.getByRole('button', { name: 'Talk to my agent' }));
    expect(await screen.findByText(WAITING_HANDOFF_TEXT)).toBeInTheDocument();
  });

  it('clears the conversation after confirm', async () => {
    initialMessages = [msg({ id: 'm1', role: 'User', body: 'Old question' })];
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    reply = (m, url) => (m === 'DELETE' && url === '/ai/conversation/messages' ? { status: 204, body: {} } : { status: 404, body: {} });

    render(<AiChat />);
    expect(await screen.findByText('Old question')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Clear my AI chat' }));
    await waitFor(() => expect(screen.queryByText('Old question')).toBeNull());
    expect(calls.some((c) => c.method === 'DELETE' && c.url === '/ai/conversation/messages')).toBe(true);
  });
});
