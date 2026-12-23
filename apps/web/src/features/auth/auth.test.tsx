// T061 login and register screens: generic wrong-credentials message, lockout countdown,
// weak-password hint, duplicate email, loading and error states. fetch is mocked.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAccessToken } from '../../shared/api/client';
import { resetSessionRestore, SessionProvider } from '../../shared/session/SessionContext';
import { ToastProvider } from '../../shared/ui/Toast';
import LoginPage from './LoginPage';
import { formatCountdown, nextPath } from './password';
import RegisterPage from './RegisterPage';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const err = (status: number, code: string, extra: object = {}) => json(status, { error: { code, message: code, requestId: 'r', ...extra } });

let handler: (url: string, init: RequestInit) => Response | Promise<Response>;
beforeEach(() => {
  resetSessionRestore();
  handler = (url) => (url.endsWith('/auth/refresh') ? err(401, 'UNAUTHORIZED') : err(404, 'NOT_FOUND'));
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => handler(url, init)));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  setAccessToken(null);
});

const mount = (page: ReactElement) =>
  render(
    <SessionProvider>
      <ToastProvider>{page}</ToastProvider>
    </SessionProvider>,
  );

function fill(label: string | RegExp, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe('login', () => {
  it('an empty form or a mistyped email is caught before the server', async () => {
    const calls: string[] = [];
    handler = (url) => {
      calls.push(url);
      return err(401, 'UNAUTHORIZED');
    };
    mount(<LoginPage />);
    const before = calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter your email and password');
    fill('Email', 'ana@example');
    fill('Password', 'x');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter a valid email address');
    expect(calls.slice(before).some((u) => u.endsWith('/auth/login'))).toBe(false);
  });

  it('wrong credentials show the generic message', async () => {
    handler = (url) => (url.endsWith('/auth/login') ? err(401, 'UNAUTHORIZED') : err(401, 'UNAUTHORIZED'));
    mount(<LoginPage />);
    fill('Email', 'ana@example.com');
    fill('Password', 'wrong');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect');
  });

  it('a blocked account shows a countdown from retryAfterSeconds', async () => {
    handler = (url) => (url.endsWith('/auth/login') ? err(429, 'ACCOUNT_BLOCKED', { retryAfterSeconds: 125 }) : err(401, 'UNAUTHORIZED'));
    mount(<LoginPage />);
    fill('Email', 'ana@example.com');
    fill('Password', 'wrong');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Try again in 2:05');
    expect(screen.getByRole('button', { name: /Try again in 2:0[45]/ })).toBeInTheDocument();
  });

  it('a server failure shows an error state, and the button shows loading while waiting', async () => {
    let release!: () => void;
    handler = (url) =>
      url.endsWith('/auth/login') ? new Promise<Response>((r) => (release = () => r(err(500, 'INTERNAL')))) : err(401, 'UNAUTHORIZED');
    mount(<LoginPage />);
    fill('Email', 'ana@example.com');
    fill('Password', 'x');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('button', { name: 'Please wait…' })).toBeDisabled();
    await act(async () => release());
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
  });

  it('a successful sign-in opens the role home, or change-password for a temporary password', async () => {
    handler = (url) =>
      url.endsWith('/auth/login')
        ? json(200, { accessToken: 't', expiresInSeconds: 900, user: { id: 'u', email: 'a@x.co', fullName: 'A', role: 'Agent', status: 'Active', mustChangePassword: true } })
        : err(401, 'UNAUTHORIZED');
    window.history.replaceState({}, '', '/login');
    mount(<LoginPage />);
    fill('Email', 'a@x.co');
    fill('Password', 'Temp0rary');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(window.location.pathname).toBe('/change-password'));
  });
});

describe('register', () => {
  it('a weak password shows the hint as an error and sends nothing', async () => {
    mount(<RegisterPage />);
    fill('Full name', 'Ana Reyes');
    fill('Email', 'ana@example.com');
    fill('Create password', 'short');
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Create my account' }));
    expect(await screen.findByText('Use at least 8 characters with a letter and a number')).toHaveClass('text-error');
    expect((fetch as unknown as { mock: { calls: [string][] } }).mock.calls.some(([u]) => u.endsWith('/auth/register'))).toBe(false);
  });

  it('a taken email shows an inline message (409)', async () => {
    handler = (url) => (url.endsWith('/auth/register') ? err(409, 'CONFLICT') : err(401, 'UNAUTHORIZED'));
    mount(<RegisterPage />);
    fill('Full name', 'Ana Reyes');
    fill('Email', 'ana@example.com');
    fill('Create password', 'Passw0rdOk');
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Create my account' }));
    expect(await screen.findByText('An account with this email already exists')).toBeInTheDocument();
  });

  it('requires the terms', async () => {
    mount(<RegisterPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Create my account' }));
    expect(await screen.findByText('You must agree to the terms')).toBeInTheDocument();
  });

  it('success signs in and opens the client dashboard', async () => {
    handler = (url) =>
      url.endsWith('/auth/register')
        ? json(201, { accessToken: 't', expiresInSeconds: 900, user: { id: 'u', email: 'ana@example.com', fullName: 'Ana', role: 'Client', status: 'Active', agentStatus: 'Waiting' } })
        : err(401, 'UNAUTHORIZED');
    mount(<RegisterPage />);
    fill('Full name', 'Ana Reyes');
    fill('Email', 'ana@example.com');
    fill('Create password', 'Passw0rdOk');
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Create my account' }));
    await waitFor(() => expect(window.location.pathname).toBe('/client'));
    expect(await screen.findByText("Account created. You're waiting for an agent.")).toBeInTheDocument();
  });
});

describe('helpers', () => {
  it('formats the countdown and only follows local next paths', () => {
    expect(formatCountdown(300)).toBe('5:00');
    expect(formatCountdown(9)).toBe('0:09');
    expect(nextPath('?next=%2Fclient%2Fchat', '/client')).toBe('/client/chat');
    expect(nextPath('?next=https%3A%2F%2Fevil.example', '/client')).toBe('/client');
    expect(nextPath('?next=%2F%2Fevil.example', '/client')).toBe('/client');
  });
});
