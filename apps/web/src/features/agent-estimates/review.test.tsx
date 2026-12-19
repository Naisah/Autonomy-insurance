// T069 agent estimate review: list, breakdown, note required, approve shows the policy number
// and the button cannot fire twice. No reward element.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AgentEstimatesPage, { type EstimateStaff } from './AgentEstimatesPage';

const est: EstimateStaff = {
  id: 'e1',
  client: { id: 'c1', fullName: 'Elena Rostova' },
  age: 30,
  coverageAmount: 2_000_000,
  termYears: 20,
  monthlyPremium: '1818.88',
  breakdown: { base: '1400.00', ageAdjustment: '224.00', termAdjustment: '194.88', monthlyPremium: '1818.88', formulaVersion: 'v1' },
  formulaVersion: 'v1',
  status: 'Sent',
  sentAt: '2026-12-19T01:00:00Z',
  createdAt: '2026-12-19T00:00:00Z',
} as unknown as EstimateStaff;

let pending: EstimateStaff[] = [];
const posts: { url: string; body?: unknown }[] = [];
let resolveApprove: (() => void) | null = null;

beforeEach(() => {
  posts.length = 0;
  pending = [est];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      const path = new URL(url).pathname;
      const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
      if (init.method !== 'POST') return json({ items: pending, nextCursor: null });
      posts.push({ url: path, body: init.body ? JSON.parse(String(init.body)) : undefined });
      if (path.endsWith('/approve')) {
        await new Promise<void>((r) => (resolveApprove = r));
        pending = [];
        return json({ estimate: { ...est, status: 'Approved' }, policy: { id: 'p1', policyNumber: 'INS-4829', client: est.client, startDate: '2027-01-01' } });
      }
      pending = [];
      return json({ ...est, status: 'ChangesRequested' });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('agent estimates', () => {
  it('lists pending estimates and opens the breakdown, with no reward element', async () => {
    render(<AgentEstimatesPage />);
    fireEvent.click(await screen.findByRole('button', { name: /Elena Rostova/ }));
    expect(screen.getByText('Age adjustment')).toBeInTheDocument();
    expect(screen.getByTestId('total')).toHaveTextContent('₱1,818.88');
    expect(document.body.textContent).not.toMatch(/reward|points|bronze|silver|gold|platinum/i);
  });

  it('request changes is blocked without a note, then sends it', async () => {
    render(<AgentEstimatesPage />);
    fireEvent.click(await screen.findByRole('button', { name: /Elena Rostova/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Request changes' }));
    expect(screen.getByRole('button', { name: 'Send note' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Note for the client'), { target: { value: '   ' } });
    expect(screen.getByRole('button', { name: 'Send note' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Note for the client'), { target: { value: 'Please confirm your age.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send note' }));
    await screen.findByText('No estimates to review.');
    expect(posts).toEqual([{ url: '/agent/estimates/e1/request-changes', body: { note: 'Please confirm your age.' } }]);
  });

  it('approve shows the policy number and a second click does not send again', async () => {
    render(<AgentEstimatesPage />);
    fireEvent.click(await screen.findByRole('button', { name: /Elena Rostova/ }));
    const button = screen.getByRole('button', { name: 'Approve' });
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(resolveApprove).not.toBeNull());
    expect(button).toBeDisabled();
    resolveApprove!();
    expect(await screen.findByRole('status')).toHaveTextContent('Policy INS-4829 created for Elena Rostova');
    expect(posts.filter((p) => p.url.endsWith('/approve'))).toHaveLength(1);
  });
});
