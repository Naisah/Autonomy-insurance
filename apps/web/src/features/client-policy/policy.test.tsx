// T066 client policy: details, schedule chips, extension card only with a server reason, demo pay.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PolicyPage, { type Policy, type ScheduleItem } from './PolicyPage';

const item = (seq: number, over: Partial<ScheduleItem> = {}): ScheduleItem =>
  ({
    id: `i${seq}`,
    sequence: seq,
    dueDate: `2026-${String(10 + seq).padStart(2, '0')}-01`,
    effectiveDueDate: `2026-${String(10 + seq).padStart(2, '0')}-01`,
    amount: '1818.88',
    displayStatus: 'Upcoming',
    paidAt: null,
    reasonLabel: null,
    ...over,
  }) as ScheduleItem;

const policy = (over: Partial<Policy> = {}): Policy =>
  ({
    id: 'p1',
    policyNumber: 'INS-4829',
    productName: '20-Year Term Life',
    coverageAmount: '2000000.00',
    termYears: 20,
    monthlyPremium: '1818.88',
    startDate: '2026-11-01',
    status: 'Active',
    agent: { id: 'a', fullName: 'Maya Santos' },
    beneficiaries: [{ name: 'Ana Rostova', relationship: 'Daughter', sharePercent: 100 }],
    nextPayment: item(1),
    rewardStatus: 'Bronze',
    rewardNote: null,
    ...over,
  }) as Policy;

let policies: Policy[] = [];
let schedule: ScheduleItem[] = [];
let payStatus = 200;
const posts: string[] = [];

beforeEach(() => {
  posts.length = 0;
  payStatus = 200;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      const path = new URL(url).pathname;
      let status = 200;
      let body: unknown = {};
      if (init.method === 'POST') {
        posts.push(path);
        status = payStatus;
        body = payStatus === 200 ? { ...schedule[0], displayStatus: 'Paid' } : { error: { code: 'INVALID_STATE', message: 'This premium is already paid', requestId: 'r' } };
        if (payStatus === 200) schedule = schedule.map((s, n) => (n === 0 ? { ...s, displayStatus: 'Paid' } : s));
      } else if (path === '/policies') body = { items: policies };
      else if (path.endsWith('/schedule')) body = { items: schedule, total: 240 };
      return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('client policy page', () => {
  it('shows details and the schedule with chips, without an extension card when no reason is sent', async () => {
    policies = [policy()];
    schedule = [item(1, { displayStatus: 'Paid', paidAt: '2026-11-01T01:00:00Z' }), item(2)];
    render(<PolicyPage />);
    expect(await screen.findByText('INS-4829')).toBeInTheDocument();
    expect(screen.getByText('Maya Santos')).toBeInTheDocument();
    expect(screen.getByText('Ana Rostova (Daughter, 100%)')).toBeInTheDocument();
    const first = await screen.findByTestId('item-1');
    expect(within(first).getByText('Paid')).toBeInTheDocument();
    expect(within(first).queryByRole('button', { name: /^Mark as paid/ })).toBeNull();
    expect(within(screen.getByTestId('item-2')).getByText('Upcoming')).toBeInTheDocument();
    expect(screen.queryByTestId('extension')).toBeNull();
    expect(screen.getByText('2 of 240 shown')).toBeInTheDocument();
  });

  it('shows the extended date, the reason and Overdue as the server sends them', async () => {
    const extended = item(2, { effectiveDueDate: '2026-12-15', reasonLabel: 'Based on your Rewards activity' });
    policies = [policy({ nextPayment: extended, rewardStatus: 'Gold', rewardNote: 'Due date extended by 14 days. Based on your Rewards activity.' })];
    schedule = [item(1, { displayStatus: 'Overdue' }), extended];
    render(<PolicyPage />);
    expect(await screen.findByTestId('extension')).toHaveTextContent('Due date extended by 14 days. Based on your Rewards activity.');
    expect(within(await screen.findByTestId('item-1')).getByText('Overdue')).toBeInTheDocument();
    const row = screen.getByTestId('item-2');
    expect(row).toHaveTextContent('Due Dec 15, 2026');
    expect(row).toHaveTextContent('(was Dec 1, 2026)');
    expect(row).toHaveTextContent('Based on your Rewards activity');
  });

  it('Mark as paid is labeled demo and updates the chip', async () => {
    policies = [policy()];
    schedule = [item(1), item(2)];
    render(<PolicyPage />);
    const row = await screen.findByTestId('item-1');
    expect(screen.getByText('Demo only, simulated. No money moves.')).toBeInTheDocument();
    fireEvent.click(within(row).getByRole('button', { name: /^Mark as paid, payment due / }));
    expect(await within(screen.getByTestId('item-1')).findByText('Paid')).toBeInTheDocument();
    expect(posts).toEqual(['/policies/p1/schedule/i1/pay']);
  });

  it('empty state when there is no policy', async () => {
    policies = [];
    render(<PolicyPage />);
    expect(await screen.findByText(/You don't have a policy yet/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Get an estimate' })).toHaveAttribute('href', '/client/estimate');
  });
});
