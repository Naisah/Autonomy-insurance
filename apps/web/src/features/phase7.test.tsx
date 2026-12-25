import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionProvider } from '../shared/session/SessionContext';
import { AdminView, makeTemporaryPassword } from './admin/AdminPage';
import { AgentClaimsView } from './agent-claims/AgentClaimsPage';
import { ClientClaimsView } from './client-claims/ClaimsPage';
import { ProfileView } from './client-profile/ProfilePage';
import { ManagerView } from './manager/ManagerPage';

let responder: (method: string, url: string) => { status: number; body: unknown } = () => ({ status: 200, body: {} });

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const path = new URL(url).pathname + new URL(url).search;
      const method = init.method ?? 'GET';
      const r = responder(method, path);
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

describe('Phase 7 web features (T067, T070-T073)', () => {
  it('T067: loads preferences and shows toast on save', async () => {
    responder = (m, u) => {
      if (m === 'GET' && u === '/me/preferences') {
        return { status: 200, body: { notifications: { chatMessages: true, estimateUpdates: true, claimUpdates: false } } };
      }
      if (m === 'PUT' && u === '/me/preferences') {
        return { status: 200, body: { notifications: { chatMessages: true, estimateUpdates: true, claimUpdates: true } } };
      }
      return { status: 200, body: {} };
    };
    render(
      <SessionProvider>
        <ProfileView />
      </SessionProvider>,
    );
    const btn = await screen.findByRole('button', { name: 'Save preferences' });
    fireEvent.click(btn);
    expect(await screen.findByText('Preferences saved')).toBeInTheDocument();
  });

  it('T070: client claims lists claims and shows payout due date when present', async () => {
    responder = (m, u) => {
      if (m === 'GET' && u === '/claims') {
        return {
          status: 200,
          body: {
            items: [
              {
                id: 'c1',
                claimNumber: 'CLM-1001',
                policyId: 'p1',
                policyNumber: 'POL-1001',
                claimType: 'CriticalIllness',
                eventDate: '2026-12-01',
                amountRequested: '10000.00',
                amountApproved: '10000.00',
                description: 'Hospitalization',
                status: 'Approved',
                documents: [{ id: 'd1', fileName: 'bill.pdf', fileSizeBytes: 120_000, mimeType: 'application/pdf' }],
                timeline: [
                  { id: 't0', fromStatus: 'UnderReview', toStatus: 'NeedsInfo', note: 'Please add the hospital bill', actor: { id: 'a1', fullName: 'Maya Santos' }, createdAt: '2026-12-01T01:05:00Z' },
                  { id: 't1', fromStatus: null, toStatus: 'Approved', note: null, createdAt: '2026-12-02T00:00:00Z' },
                ],
                payoutDueDate: '2026-12-15',
                payoutDelayDays: 7,
                reasonLabel: 'Based on your Rewards activity',
              },
            ],
          },
        };
      }
      if (m === 'GET' && u === '/policies') return { status: 200, body: { items: [{ id: 'p1', policyNumber: 'POL-1001' }] } };
      return { status: 200, body: {} };
    };
    render(<ClientClaimsView />);
    expect(await screen.findByText(/CLM-1001/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Details for / }));
    expect(screen.getByText(/Payout due date: Dec 15, 2026/)).toBeInTheDocument();
    expect(screen.getByText('Simulated for this course demo. No money moves.')).toBeInTheDocument();
    expect(screen.getByText('Documents: bill.pdf (117 KB)')).toBeInTheDocument();
    // Spec 02 D3: who, when (Manila time) and note for each change.
    expect(screen.getByText(/by Maya Santos · Dec 1, 2026, 9:05/)).toBeInTheDocument();
    expect(screen.getByText('Please add the hospital bill')).toBeInTheDocument();
    expect(screen.getByText('Needs info')).toBeInTheDocument();
    expect(screen.getByText('Describe what happened to submit the claim.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Hospital stay' } });
    // The server takes 2,000 characters and would answer only "Invalid request" past that.
    expect(screen.getByLabelText('Description')).toHaveAttribute('maxLength', '2000');
    expect(screen.queryByText('Describe what happened to submit the claim.')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Amount requested'), { target: { value: '-50' } });
    fireEvent.click(screen.getByRole('button', { name: 'Review claim' }));
    expect(await screen.findByText('Enter an amount above ₱0.')).toBeInTheDocument();
    // Retry would only reload the list, so a refused claim offers none.
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
  });

  it('a client with no policy is told how to get one instead of seeing a claim form', async () => {
    responder = (m, u) => (m === 'GET' && (u === '/claims' || u === '/policies') ? { status: 200, body: { items: [] } } : { status: 200, body: {} });
    render(<ClientClaimsView />);
    expect(await screen.findByText(/You need a policy before you can file a claim/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Get an estimate' })).toHaveAttribute('href', '/client/estimate');
    expect(screen.queryByRole('button', { name: 'Review claim' })).not.toBeInTheDocument();
  });

  it('T071: agent claims requires note on Request info and Reject', async () => {
    responder = (m, u) => {
      if (m === 'GET' && u === '/agent/claims') {
        return {
          status: 200,
          body: {
            items: [
              {
                id: 'c1',
                claimNumber: 'CLM-1001',
                client: { id: 'u1', fullName: 'Elena Rostova' },
                policyNumber: 'POL-1001',
                claimType: 'CriticalIllness',
                eventDate: '2026-12-01',
                amountRequested: '10000.00',
                amountApproved: null,
                description: 'Hospitalization',
                status: 'Submitted',
              },
            ],
          },
        };
      }
      return { status: 200, body: {} };
    };
    render(<AgentClaimsView />);
    fireEvent.click(await screen.findByRole('button', { name: /^Review \S/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    expect(await screen.findByText(/note is required/i)).toBeInTheDocument();
  });

  // Guards the open claim staying as it was after a refused decision: the agent kept seeing the old
  // status and buttons for a claim someone else had already decided.
  it('a refused decision shows the reason and where the claim is now', async () => {
    let status = 'UnderReview';
    const claim = () => ({
      id: 'c1',
      claimNumber: 'CLM-1001',
      client: { id: 'u1', fullName: 'Elena Rostova' },
      policyNumber: 'POL-1001',
      claimType: 'Disability',
      eventDate: '2026-12-01',
      amountRequested: '10000.00',
      amountApproved: null,
      description: 'Hospitalization',
      status,
      documents: [],
      timeline: [],
    });
    responder = (m, u) => {
      if (m === 'GET' && u === '/agent/claims') return { status: 200, body: { items: [claim()] } };
      if (m === 'POST' && u === '/agent/claims/c1/decision') {
        status = 'Rejected';
        return { status: 409, body: { error: { code: 'INVALID_STATE', message: 'This claim changed while you were working on it. Reload to see where it is now.' } } };
      }
      return { status: 200, body: {} };
    };
    render(<AgentClaimsView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Review CLM-1001' }));
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(await screen.findByText(/This claim changed while you were working on it/)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull());
  });

  it('an approved claim shows the agent the approved amount, approval date and status, and no payout date', async () => {
    responder = (m, u) =>
      m === 'GET' && u === '/agent/claims'
        ? {
            status: 200,
            body: {
              items: [
                {
                  id: 'c1',
                  claimNumber: 'CLM-1001',
                  client: { id: 'u1', fullName: 'Elena Rostova' },
                  policyNumber: 'POL-1001',
                  claimType: 'Disability',
                  eventDate: '2026-12-01',
                  amountRequested: '10000.00',
                  amountApproved: '8000.00',
                  description: 'Hospitalization',
                  status: 'Approved',
                  decidedAt: '2026-12-03T02:00:00Z',
                },
              ],
            },
          }
        : { status: 200, body: {} };
    render(<AgentClaimsView />);
    fireEvent.click(await screen.findByRole('button', { name: /^Review \S/ }));
    expect(screen.getByText(/Approved ₱8,000\.00 on Dec 3, 2026/)).toBeInTheDocument();
    expect(screen.getByText('Simulated: no money moves.')).toBeInTheDocument();
    expect(screen.queryByText(/payout/i)).not.toBeInTheDocument();
  });

  it('T072 & T073: manager escalations and admin account creation render cleanly', async () => {
    responder = (m, u) => {
      if (m === 'GET' && u === '/manager/team') return { status: 200, body: { agents: [{ id: 'a1', fullName: 'Maya Santos', availability: 'Available', maxClients: 10, clientCount: 2 }] } };
      if (m === 'GET' && u === '/escalations?status=Open') return { status: 200, body: { items: [{ id: 'e1', conversationId: 'cv1', client: { id: 'c1', fullName: 'Elena' }, escalatedBy: { id: 'a1', fullName: 'Maya' }, reason: 'Needs help', status: 'Open' }] } };
      if (m === 'GET' && u === '/notifications') return { status: 200, body: { items: [], unreadCount: 1 } };
      if (m === 'GET' && u === '/settings/claims-processing') return { status: 200, body: { standardProcessingDays: 7 } };
      if (m === 'GET' && u === '/settings/assignment') return { status: 200, body: { defaultMaxClients: 10 } };
      if (m === 'GET' && u === '/users?role=Manager&status=Active') return { status: 200, body: { items: [{ id: 'm1', fullName: 'Marco Villanueva' }], nextCursor: null } };
      // The real API returns the new StaffDirectoryEntry, with no password in it.
      if (m === 'POST' && u === '/users') return { status: 201, body: { id: 'n1', fullName: 'New Agent', role: 'Agent' } };
      return { status: 200, body: {} };
    };

    render(<ManagerView />);
    expect(await screen.findByText(/Maya Santos \(Available\)/)).toBeInTheDocument();
    expect(screen.getByText(/Notifications \(1\)/)).toBeInTheDocument();
    expect(await screen.findByText('1 open escalation needs your review.')).toBeInTheDocument();

    cleanup();
    render(<AdminView />);
    expect(await screen.findByRole('option', { name: 'Marco Villanueva' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'New Agent' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'new@test.local' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    const shown = await screen.findByText(/^[A-Za-z0-9]{12}$/);

    const post = vi.mocked(fetch).mock.calls.find(([, init]) => (init as RequestInit | undefined)?.method === 'POST');
    const sent = JSON.parse(String((post![1] as RequestInit).body)) as Record<string, string>;
    expect(sent).toMatchObject({ fullName: 'New Agent', email: 'new@test.local', role: 'Agent', reportsTo: 'm1' });
    expect(sent.temporaryPassword).toBe(shown.textContent);
  });

  it('T073: temporary passwords meet the auth rule (a letter and a number, 8+ characters)', () => {
    for (let i = 0; i < 50; i++) {
      const pw = makeTemporaryPassword();
      expect(pw).toMatch(/^[A-Za-z0-9]{12}$/);
      expect(pw).toMatch(/[A-Za-z]/);
      expect(pw).toMatch(/[0-9]/);
    }
  });
});
