import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, SLOW_MS } from '../api/client';
import { SlowServerNotice } from './SlowServerNotice';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('slow server notice', () => {
  it('appears while a request waits past a few seconds, and goes when it answers', async () => {
    vi.useFakeTimers();
    let answer: (r: Response) => void = () => {};
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((resolve) => (answer = resolve))));
    render(<SlowServerNotice />);
    const call = api('get', '/claims');

    await act(async () => vi.advanceTimersByTime(SLOW_MS - 100));
    expect(screen.queryByRole('status')).toBeNull();
    await act(async () => vi.advanceTimersByTime(200));
    expect(screen.getByRole('status').textContent).toMatch(/up to a minute/);

    await act(async () => {
      answer(new Response(JSON.stringify({ items: [] }), { status: 200, headers: { 'content-type': 'application/json' } }));
      await call;
    });
    expect(screen.queryByRole('status')).toBeNull();
  });
});
