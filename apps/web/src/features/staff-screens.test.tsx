import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionProvider } from '../shared/session/SessionContext';
import { ToastProvider } from '../shared/ui/Toast';
import { AccountsView } from './admin/AccountsPage';
import { checkRate, checkRules, SettingsView } from './admin/SettingsPage';
import { labelOf, SystemReportsView } from './admin/SystemReportsPage';
import { EscalateForm } from './agent-chats/AgentChatsPage';
import { EscalationsView } from './manager/EscalationsPage';
import { ManagerReportsView } from './manager/ReportsPage';

// The escalation view embeds the live chat; its socket is not under test here.
vi.mock('./chat-core/ChatView', () => ({ ChatView: () => <div>chat</div> }));

type Call = { method: string; url: string; body: unknown };
let calls: Call[] = [];
let responder: (method: string, url: string, body: unknown) => { status: number; body: unknown } = () => ({ status: 200, body: {} });

beforeEach(() => {
  calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const u = new URL(url);
      const path = u.pathname + u.search;
      const method = init.method ?? 'GET';
      const body = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
      calls.push({ method, url: path, body });
      const r = responder(method, path, body);
      return new Response(r.status === 204 ? null : JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const wrap = (ui: React.ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);

const marco = { id: 'm1', email: 'marco@example.com', fullName: 'Marco Villanueva', role: 'Manager', status: 'Active', reportsTo: { id: 'a0', fullName: 'Ada Ramos' } };
const liza = { id: 'm2', email: 'liza@example.com', fullName: 'Liza Cruz', role: 'Manager', status: 'Active', reportsTo: { id: 'a0', fullName: 'Ada Ramos' } };
const maya = { id: 'g1', email: 'maya@example.com', fullName: 'Maya Santos', role: 'Agent', status: 'Active', reportsTo: { id: 'm1', fullName: 'Marco Villanueva' }, availability: 'Available', maxClients: 10, clientCount: 3 };
const jun = { id: 'g2', email: 'jun@example.com', fullName: 'Jun Navarro', role: 'Agent', status: 'Deactivated', reportsTo: { id: 'm1', fullName: 'Marco Villanueva' }, availability: 'Away', maxClients: 10, clientCount: 0 };
const ada = { id: 'a0', email: 'admin@example.com', fullName: 'Ada Ramos', role: 'Admin', status: 'Active', reportsTo: null };

describe('Admin accounts (Roles tab)', () => {
  beforeEach(() => {
    responder = (m, u) => {
      if (m === 'GET' && u === '/users?role=Agent&status=Active&limit=100') return { status: 200, body: { items: [maya] } };
      if (m === 'GET' && u === '/users?role=Manager&status=Active&limit=100') return { status: 200, body: { items: [marco, liza] } };
      if (m === 'GET' && u.startsWith('/users?limit=100&role=Agent')) return { status: 200, body: { items: [maya, jun], nextCursor: null } };
      if (m === 'GET' && u.startsWith('/users?limit=100')) return { status: 200, body: { items: [ada, marco, liza, maya, jun], nextCursor: null } };
      if (m === 'PATCH') return { status: 200, body: maya };
      return { status: 404, body: { code: 'NOT_FOUND', message: 'no' } };
    };
  });

  it('lists every account with role, manager and status, and filters by role', async () => {
    wrap(<AccountsView />);
    expect(await screen.findByText('5 users')).toBeInTheDocument();
    const row = screen.getByText('maya@example.com').closest('tr')!;
    expect(within(row).getByText('Marco Villanueva')).toBeInTheDocument();
    expect(within(row).getByLabelText('Client limit for Maya Santos')).toHaveValue(10);
    // Admin and Client rows have no deactivate button.
    expect(screen.queryByRole('button', { name: 'Deactivate Ada Ramos' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Agent' }));
    expect(await screen.findByText('2 users')).toBeInTheDocument();
    expect(calls.some((c) => c.url === '/users?limit=100&role=Agent')).toBe(true);
  });

  it('deactivates and reactivates staff through PATCH /users/{id}', async () => {
    wrap(<AccountsView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Deactivate Maya Santos' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')).toEqual({ method: 'PATCH', url: '/users/g1', body: { status: 'Deactivated' } }));
    fireEvent.click(screen.getByRole('button', { name: 'Reactivate Jun Navarro' }));
    await waitFor(() => expect(calls.filter((c) => c.method === 'PATCH')[1]).toEqual({ method: 'PATCH', url: '/users/g2', body: { status: 'Active' } }));
  });

  it('moves an agent to another manager', async () => {
    wrap(<AccountsView />);
    const save = await screen.findByRole('button', { name: 'Save assignment' });
    await waitFor(() => expect(screen.getByLabelText('Manager')).toHaveValue('m1'));
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Manager'), { target: { value: 'm2' } });
    fireEvent.click(save);
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')).toEqual({ method: 'PATCH', url: '/users/g1', body: { reportsTo: 'm2' } }));
    expect(await screen.findByText('Maya Santos now reports to Liza Cruz')).toBeInTheDocument();
  });

  // BUG-2026-12-25-1: the Admin can move a client to an agent in any team, after confirming.
  it('moves a client to another agent after confirming', async () => {
    const leo = { ...maya, id: 'g3', email: 'leo@example.com', fullName: 'Leo Bautista', reportsTo: { id: 'm2', fullName: 'Liza Cruz' } };
    const elena = { id: 'c1', email: 'elena@example.com', fullName: 'Elena Rostova', role: 'Client', status: 'Active', reportsTo: { id: 'g1', fullName: 'Maya Santos' } };
    const base = responder;
    responder = (m, u, b) => {
      if (m === 'GET' && u === '/users?role=Agent&status=Active&limit=100') return { status: 200, body: { items: [maya, leo] } };
      if (m === 'GET' && u === '/users?role=Client&status=Active&limit=100') return { status: 200, body: { items: [elena] } };
      if (m === 'POST' && u === '/clients/c1/reassign') return { status: 204, body: null };
      return base(m, u, b);
    };
    wrap(<AccountsView />);
    const move = await screen.findByRole('button', { name: 'Move client' });
    await waitFor(() => expect(screen.getByLabelText('Client')).toHaveValue('c1'));
    // Elena already has Maya.
    expect(move).toBeDisabled();
    fireEvent.change(screen.getByLabelText('New agent'), { target: { value: 'g3' } });
    fireEvent.click(move);
    expect(screen.getByRole('alertdialog', { name: 'Confirm move' })).toHaveTextContent('Move Elena Rostova from Maya Santos to Leo Bautista?');
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm move' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')).toEqual({ method: 'POST', url: '/clients/c1/reassign', body: { agentId: 'g3' } }));
    expect(await screen.findByText('Elena Rostova now has Leo Bautista as their agent')).toBeInTheDocument();
  });

  it('saves an agent client limit', async () => {
    wrap(<AccountsView />);
    const input = await screen.findByLabelText('Client limit for Maya Santos');
    fireEvent.change(input, { target: { value: '12' } });
    fireEvent.click(within(input.closest('td')!).getByRole('button', { name: /^Save limit for / }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ maxClients: 12 }));
  });
});

describe('Admin system reports', () => {
  it('shows counts by role and status, and never asks for chat content', async () => {
    responder = (m, u) =>
      m === 'GET' && u === '/dashboard'
        ? {
            status: 200,
            body: {
              role: 'Admin',
              usersByRole: { Admin: 1, Manager: 2, Agent: 3, Client: 6 },
              waitingClients: 1,
              conversations: 6,
              messagesLast7Days: 4,
              estimatesByStatus: { Approved: 3, ChangesRequested: 1 },
              claimsByStatus: { UnderReview: 2 },
              unreadNotifications: 0,
            },
          }
        : { status: 404, body: {} };
    wrap(<SystemReportsView />);
    expect(await screen.findByText('12')).toBeInTheDocument();
    expect(screen.getByText('Changes requested')).toBeInTheDocument();
    expect(screen.getByText('Under review')).toBeInTheDocument();
    expect(calls.every((c) => !c.url.includes('/messages') && !c.url.includes('/conversations'))).toBe(true);
  });

  it('labels camel-case statuses as words', () => {
    expect(labelOf('ChangesRequested')).toBe('Changes requested');
    expect(labelOf('Paid')).toBe('Paid');
  });
});

describe('Admin settings', () => {
  const rules = {
    dailyPoints: [
      { minSteps: 0, points: 0 },
      { minSteps: 5000, points: 10 },
    ],
    tiers: [
      { status: 'Bronze', minPoints: 0, extensionDays: 0, payoutDelayDays: 0 },
      { status: 'Silver', minPoints: 200, extensionDays: 7, payoutDelayDays: 3 },
      { status: 'Gold', minPoints: 400, extensionDays: 14, payoutDelayDays: 5 },
      { status: 'Platinum', minPoints: 600, extensionDays: 21, payoutDelayDays: 7 },
    ],
    applyEffects: true,
  };
  const rate = { baseRate: 0.7, ageFactorPerYear: 0.032, ageFreeUntil: 25, termFactorPerYear: 0.012 };

  beforeEach(() => {
    responder = (m, u, body) => {
      if (u === '/settings/estimate-rate') return { status: 200, body: m === 'PUT' ? { ...(body as object), formulaVersion: 'v2' } : { ...rate, formulaVersion: 'v1' } };
      if (u === '/settings/reward-rules') return { status: 200, body: m === 'PUT' ? body : rules };
      if (u === '/settings/claims-processing') return { status: 200, body: m === 'PUT' ? body : { standardProcessingDays: 7 } };
      if (u === '/settings/assignment') return { status: 200, body: m === 'PUT' ? body : { defaultMaxClients: 10 } };
      if (u === '/admin/rewards/close-period') return { status: 200, body: { period: '2026-12', clientsClosed: 6 } };
      return { status: 404, body: {} };
    };
  });

  it('saves the estimate rate with the contract body', async () => {
    wrap(<SettingsView />);
    const base = await screen.findByLabelText('Base rate');
    fireEvent.change(base, { target: { value: '0.75' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save estimate rate' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PUT')).toEqual({ method: 'PUT', url: '/settings/estimate-rate', body: { ...rate, baseRate: 0.75 } }));
    expect(await screen.findByText(/formula v2/)).toBeInTheDocument();
  });

  it('edits reward levels and the apply-effects toggle', async () => {
    wrap(<SettingsView />);
    fireEvent.change(await screen.findByLabelText('Gold extension days'), { target: { value: '15' } });
    fireEvent.click(screen.getByLabelText('Apply reward effects'));
    fireEvent.click(screen.getByRole('button', { name: 'Save reward rules' }));
    await waitFor(() => expect(calls.find((c) => c.url === '/settings/reward-rules' && c.method === 'PUT')).toBeTruthy());
    const sent = calls.find((c) => c.url === '/settings/reward-rules' && c.method === 'PUT')!.body as typeof rules;
    expect(sent.tiers[2]).toEqual({ status: 'Gold', minPoints: 400, extensionDays: 15, payoutDelayDays: 5 });
    expect(sent.applyEffects).toBe(false);
  });

  it('blocks reward rules whose levels are out of order', async () => {
    wrap(<SettingsView />);
    fireEvent.change(await screen.findByLabelText('Silver from points'), { target: { value: '500' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save reward rules' }));
    expect(await screen.findByText('Each level needs more points than the level below it.')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
  });

  it('saves processing days and the default client limit, and closes the demo period', async () => {
    wrap(<SettingsView />);
    fireEvent.change(await screen.findByLabelText('Standard processing days'), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    await waitFor(() => expect(calls.filter((c) => c.method === 'PUT').map((c) => [c.url, c.body])).toEqual([
      ['/settings/claims-processing', { standardProcessingDays: 5 }],
      ['/settings/assignment', { defaultMaxClients: 10 }],
    ]));
    fireEvent.click(screen.getByRole('button', { name: 'Close period now (Demo)' }));
    expect(await screen.findByText('Demo period 2026-12 closed for 6 clients')).toBeInTheDocument();
  });

  it('checks rates and rules against the contract limits', () => {
    expect(checkRate(rate)).toBeNull();
    expect(checkRate({ ...rate, baseRate: 0 })).toMatch(/Base rate/);
    expect(checkRate({ ...rate, ageFreeUntil: 70 })).toMatch(/18 to 65/);
    expect(checkRules(rules)).toBeNull();
    expect(checkRules({ ...rules, dailyPoints: [] })).toMatch(/at least one/);
    expect(checkRules({ ...rules, dailyPoints: [{ minSteps: 0, points: 0 }, { minSteps: 0, points: 5 }] })).toMatch(/different step/);
    expect(checkRules({ ...rules, tiers: rules.tiers.map((t, i) => (i === 3 ? { ...t, extensionDays: 61 } : t)) })).toMatch(/0 to 60/);
  });
});

describe('Manager team reports', () => {
  it('shows each agent workload and saves a client limit', async () => {
    responder = (m, u) => {
      if (m === 'GET' && u === '/dashboard')
        return {
          status: 200,
          body: {
            role: 'Manager',
            agents: [{ id: 'g1', fullName: 'Maya Santos', availability: 'Available', clientCount: 3, maxClients: 10, openConversations: 2, pendingEstimates: 1, openClaims: 2 }],
            openEscalations: 1,
            waitingClients: 0,
          },
        };
      if (m === 'PATCH') return { status: 200, body: maya };
      return { status: 404, body: {} };
    };
    wrap(<ManagerReportsView />);
    expect(await screen.findByText('Team reports')).toBeInTheDocument();
    const input = await screen.findByLabelText('Client limit for Maya Santos');
    fireEvent.change(input, { target: { value: '8' } });
    fireEvent.click(within(input.closest('tr')!).getByRole('button', { name: /^Save limit for / }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')).toEqual({ method: 'PATCH', url: '/users/g1', body: { maxClients: 8 } }));
  });
});

describe('Manager escalations', () => {
  const esc = {
    id: 'e1',
    conversationId: 'c1',
    client: { id: 'cl1', fullName: 'Leo Mendoza' },
    escalatedBy: { id: 'g1', fullName: 'Maya Santos' },
    reason: 'Client disputes a rejected claim',
    status: 'Open',
    createdAt: '2026-12-10T05:21:00Z',
  };
  beforeEach(() => {
    responder = (m, u) => {
      if (m === 'GET' && u === '/escalations?status=Open') return { status: 200, body: { items: [esc] } };
      if (m === 'GET' && u === '/escalations?status=Resolved') return { status: 200, body: { items: [] } };
      if (m === 'GET' && u === '/manager/team')
        return {
          status: 200,
          body: {
            agents: [
              { id: 'g1', fullName: 'Maya Santos', availability: 'Available', maxClients: 10, clientCount: 3 },
              { id: 'g2', fullName: 'Jun Navarro', availability: 'Available', maxClients: 10, clientCount: 0 },
            ],
          },
        };
      if (m === 'POST') return { status: 200, body: {} };
      return { status: 401, body: { code: 'UNAUTHORIZED', message: 'no' } };
    };
  });

  const view = () =>
    wrap(
      <SessionProvider>
        <EscalationsView />
      </SessionProvider>,
    );

  it('reassigns the client to another agent after confirming', async () => {
    view();
    fireEvent.click(await screen.findByText('Leo Mendoza'));
    // The escalating agent is not offered as a target.
    const select = await screen.findByRole('combobox');
    expect(within(select).queryByText(/Maya Santos/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Reassign client' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm reassignment' }));
    await waitFor(() => expect(calls.find((c) => c.url.startsWith('/clients/'))).toEqual({ method: 'POST', url: '/clients/cl1/reassign', body: { agentId: 'g2' } }));
  });

  it('resolves an escalation', async () => {
    view();
    fireEvent.click(await screen.findByText('Leo Mendoza'));
    fireEvent.click(await screen.findByRole('button', { name: 'Resolve' }));
    await waitFor(() => expect(calls.find((c) => c.url.endsWith('/resolve'))?.url).toBe('/escalations/e1/resolve'));
  });
});

describe('Agent escalate form', () => {
  it('sends the trimmed reason and reports done', async () => {
    responder = () => ({ status: 201, body: {} });
    const done = vi.fn();
    wrap(<EscalateForm conversationId="c9" onDone={done} />);
    const box = screen.getByRole('textbox');
    fireEvent.change(box, { target: { value: '  Client wants a manager  ' } });
    fireEvent.submit(box.closest('form')!);
    await waitFor(() => expect(done).toHaveBeenCalled());
    expect(calls[0]).toEqual({ method: 'POST', url: '/conversations/c9/escalate', body: { reason: 'Client wants a manager' } });
  });
});
