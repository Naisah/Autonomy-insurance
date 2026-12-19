// T062 client dashboard: agent card, waiting state, empty states and lists. fetch is mocked.
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ClientDashboardPage, { type ClientDashboard } from './ClientDashboardPage';

const base: ClientDashboard = {
  role: 'Client',
  agentStatus: 'Assigned',
  agent: { id: 'a1', fullName: 'Maya Santos', availability: 'Available' },
  unreadMessages: 2,
  policies: [],
  nextPayment: null,
  draftEstimates: [],
  openClaims: [],
  rewardStatus: null as never,
  rewardNote: null,
};

let body: unknown;
let status = 200;
beforeEach(() => {
  status = 200;
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('client dashboard', () => {
  it('shows the agent with a Chat action and the unread count', async () => {
    body = base;
    render(<ClientDashboardPage />);
    expect(await screen.findByText('Maya Santos')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Chat' })).toHaveAttribute('href', '/client/chat');
    expect(screen.getByTestId('unread')).toHaveTextContent('2 unread messages');
  });

  it('a waiting client sees the waiting state and no Chat action', async () => {
    body = { ...base, agentStatus: 'Waiting', agent: null, unreadMessages: 0 };
    render(<ClientDashboardPage />);
    expect(await screen.findByText("You're waiting for an agent")).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Chat' })).toBeNull();
  });

  it('empty states point to Estimate when there is no policy and no estimates', async () => {
    body = base;
    render(<ClientDashboardPage />);
    expect(await screen.findByText("You don't have a policy yet.")).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Get an estimate' })).toHaveAttribute('href', '/client/estimate');
    expect(screen.getByText('No estimates yet.')).toBeInTheDocument();
    expect(screen.getByText('No open claims.')).toBeInTheDocument();
  });

  it('lists the active policy and estimates with status chips', async () => {
    body = {
      ...base,
      policies: [{ id: 'p1', policyNumber: 'INS-4829', productName: '20-Year Term Life', coverageAmount: '1000000.00', termYears: 20, monthlyPremium: '1818.88', startDate: '2026-12-01', status: 'Active', agent: null }],
      draftEstimates: [{ id: 'e1', age: 30, coverageAmount: 500000, termYears: 10, monthlyPremium: '900.00', breakdown: {}, formulaVersion: 'v1', status: 'ChangesRequested', createdAt: '', updatedAt: '' }],
    };
    render(<ClientDashboardPage />);
    expect(await screen.findByText('INS-4829')).toBeInTheDocument();
    expect(screen.getByText('20-Year Term Life')).toBeInTheDocument();
    expect(screen.getByText('Changes requested')).toBeInTheDocument();
  });

  it('a failure shows the error banner with Retry', async () => {
    status = 500;
    body = { error: { code: 'INTERNAL', message: 'Something went wrong', requestId: 'r' } };
    render(<ClientDashboardPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });
});
