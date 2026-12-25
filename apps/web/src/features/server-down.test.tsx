// With the server down (fetch rejects), pages say so, offer Retry, and show no false empty states.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, OFFLINE_MESSAGE } from '../shared/api/client';
import { AccountsView } from './admin/AccountsPage';
import { AdminView } from './admin/AdminPage';
import { AgentClaimsView } from './agent-claims/AgentClaimsPage';
import { ClientClaimsView } from './client-claims/ClaimsPage';
import { ManagerView } from './manager/ManagerPage';

let down = true;
beforeEach(() => {
  down = true;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (down) throw new TypeError('Failed to fetch');
      const path = new URL(url).pathname;
      const body = path === '/claims' || path === '/policies' || path === '/users' ? { items: [] } : {};
      return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('server down', () => {
  it('a failed fetch becomes an ApiError with the connection message', async () => {
    const e = await api('get', '/claims').catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect((e as ApiError).status).toBe(0);
    expect((e as ApiError).message).toBe(OFFLINE_MESSAGE);
  });

  it('a 503 without an error body says the server is not reachable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('Service Unavailable', { status: 503 })));
    const e = (await api('get', '/claims').catch((x: unknown) => x)) as ApiError;
    expect(e.message).toBe(OFFLINE_MESSAGE);
  });

  it('client claims: message and Retry, and Retry loads once the server is back', async () => {
    render(<ClientClaimsView />);
    expect(await screen.findByText(OFFLINE_MESSAGE)).toBeInTheDocument();
    down = false;
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText(/You need a policy before you can file a claim/)).toBeInTheDocument();
    expect(screen.queryByText(OFFLINE_MESSAGE)).not.toBeInTheDocument();
  });

  it('agent claims and manager desk offer Retry and do not claim there is nothing', async () => {
    render(<AgentClaimsView />);
    expect(await screen.findByText(OFFLINE_MESSAGE)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    cleanup();

    render(<ManagerView />);
    expect(await screen.findByText(OFFLINE_MESSAGE)).toBeInTheDocument();
    expect(screen.queryByText('No open escalations.')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('admin: the settings Save stays off when the real values did not load', async () => {
    render(<AdminView />);
    expect(await screen.findByText(/Could not load the current settings/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save settings' })).toBeDisabled());
  });

  it('admin: says the manager list did not load, instead of a greyed-out Create account', async () => {
    render(<AdminView />);
    expect(await screen.findByText(/Couldn't load the list of managers/)).toBeInTheDocument();
  });

  it('admin accounts: says the agent and manager lists did not load, and Retry loads them', async () => {
    render(<AccountsView />);
    expect(await screen.findByText(/Couldn't load the agent and manager lists/)).toBeInTheDocument();
    down = false;
    const retries = screen.getAllByRole('button', { name: /retry|try again/i });
    fireEvent.click(retries[retries.length - 1]!);
    await waitFor(() => expect(screen.queryByText(/Couldn't load the agent and manager lists/)).not.toBeInTheDocument());
  });
});
