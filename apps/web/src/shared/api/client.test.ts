import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, getAccessToken, onSessionExpired, serviceFor, readable, setAccessToken } from './client';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

afterEach(() => {
  vi.unstubAllGlobals();
  setAccessToken(null);
});

describe('api client', () => {
  it('routes auth paths to auth and the rest to core-api', () => {
    expect(serviceFor('/auth/login')).toBe('auth');
    expect(serviceFor('/users/123')).toBe('auth');
    expect(serviceFor('/me/availability')).toBe('auth');
    expect(serviceFor('/dashboard')).toBe('core');
    expect(serviceFor('/me/preferences')).toBe('core');
  });

  it('on a 401 refreshes once, retries once with the new token', async () => {
    setAccessToken('old');
    const calls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        const auth = (init.headers as Record<string, string>).authorization;
        calls.push(`${init.method} ${new URL(url).pathname} ${auth ?? ''}`);
        if (url.endsWith('/auth/refresh')) return json(200, { accessToken: 'new' });
        return auth === 'Bearer new' ? json(200, { ok: true }) : json(401, { error: { code: 'UNAUTHORIZED' } });
      }),
    );
    await expect(api('get', '/dashboard')).resolves.toEqual({ ok: true });
    expect(calls).toEqual(['GET /dashboard Bearer old', 'POST /auth/refresh ', 'GET /dashboard Bearer new']);
  });

  it('when the refresh fails, reports the session as expired exactly once', async () => {
    setAccessToken('old');
    const expired = vi.fn();
    const off = onSessionExpired(expired);
    const fetchMock = vi.fn(async () => json(401, { error: { code: 'UNAUTHORIZED', message: 'Sign in again' } }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(api('get', '/dashboard')).rejects.toBeInstanceOf(ApiError);
    expect(fetchMock).toHaveBeenCalledTimes(2); // the call and one refresh, no second retry
    expect(expired).toHaveBeenCalledTimes(1);
    expect(getAccessToken()).toBeNull();
    off();
  });

  it('turns the error model into an ApiError with fields and retryAfterSeconds', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json(429, { error: { code: 'ACCOUNT_BLOCKED', message: 'Blocked', retryAfterSeconds: 300, requestId: 'r1' } })),
    );
    const err = (await api('post', '/auth/login', { body: {}, skipRefresh: true }).catch((e) => e)) as ApiError;
    expect(err).toMatchObject({ status: 429, code: 'ACCOUNT_BLOCKED', retryAfterSeconds: 300, requestId: 'r1' });
  });
});

// Pages show only the message, so "Invalid request" left people guessing which field was wrong.
describe('readable validation messages', () => {
  it('names the first field when the message is generic', () => {
    expect(readable('Invalid request', { standardProcessingDays: 'Enter 1 or more' })).toBe('Standard processing days: Enter 1 or more');
    expect(readable('Invalid input', { 'body.email': 'Enter a valid email address' })).toBe('Email: Enter a valid email address');
  });
  it('keeps a specific message, and a generic one without fields', () => {
    expect(readable('Event date cannot be in the future', { eventDate: 'x' })).toBe('Event date cannot be in the future');
    expect(readable('Invalid request', {})).toBe('Invalid request');
  });
});
