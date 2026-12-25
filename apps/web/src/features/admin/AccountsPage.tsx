import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../../shared/api/client';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { useToast } from '../../shared/ui/Toast';

// web/admin-accounts (story A4, design admin-accounts): every account with role, reporting line
// and status; deactivate or reactivate staff, move an agent to another manager, and set an agent's
// client limit, and move a client to another agent in any team (spec 02 A4, BUG-2026-12-25-1).
// Admin accounts never see chat content, so nothing here reads it.

type Role = 'Admin' | 'Manager' | 'Agent' | 'Client';
type Status = 'Active' | 'Deactivated';

export interface Account {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  status: Status;
  reportsTo?: { id: string; fullName: string } | null;
  availability?: string;
  maxClients?: number;
  clientCount?: number;
}

const FILTERS: Array<Role | 'All'> = ['All', 'Admin', 'Manager', 'Agent', 'Client'];

function usersPath(role: Role | 'All', q: string, cursor?: string | null): string {
  const p = new URLSearchParams({ limit: '100' });
  if (role !== 'All') p.set('role', role);
  if (q.trim()) p.set('q', q.trim());
  if (cursor) p.set('cursor', cursor);
  return `/users?${p.toString()}`;
}

function StatusBadge({ status }: { status: Status }) {
  return status === 'Active' ? (
    <span className="rounded-full bg-success px-gutter-sm py-0.5 font-label text-label-sm text-on-success">Active</span>
  ) : (
    <span className="rounded-full bg-outline px-gutter-sm py-0.5 font-label text-label-sm text-on-surface-strong">Deactivated</span>
  );
}

function AssignPanel({ agents, managers, onSaved }: { agents: Account[]; managers: Account[]; onSaved: () => void }) {
  const toast = useToast();
  const [agentId, setAgentId] = useState('');
  const [managerId, setManagerId] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setAgentId((cur) => (agents.some((a) => a.id === cur) ? cur : agents[0]?.id ?? ''));
  }, [agents]);
  useEffect(() => {
    setManagerId((cur) => (managers.some((m) => m.id === cur) ? cur : managers[0]?.id ?? ''));
  }, [managers]);

  const agent = agents.find((a) => a.id === agentId);
  const unchanged = agent?.reportsTo?.id === managerId;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api('patch', `/users/${agentId}`, { body: { reportsTo: managerId } });
      const m = managers.find((x) => x.id === managerId);
      toast(`${agent?.fullName ?? 'Agent'} now reports to ${m?.fullName ?? 'the manager'}`, 'success');
      onSaved();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Could not save the assignment', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="rounded bg-surface-card p-gutter-md shadow-sm" aria-labelledby="assign-heading">
      <h2 id="assign-heading" className="font-title text-title-lg text-on-surface-strong">Assign agent to manager</h2>
      <p className="font-body text-body-sm text-on-surface-muted">Update which manager oversees an agent.</p>
      <label htmlFor="assign-agent" className="mt-gutter-sm block font-label text-label-lg">
        Agent
      </label>
      <select id="assign-agent" value={agentId} onChange={(e) => setAgentId(e.target.value)} className="mt-1 block w-full rounded border border-outline p-gutter-xs">
          {agents.map((a) => (
            <option key={a.id} value={a.id}>{a.fullName}</option>
          ))}
        </select>
      <label htmlFor="assign-manager" className="mt-gutter-sm block font-label text-label-lg">
        Manager
      </label>
      <select id="assign-manager" value={managerId} onChange={(e) => setManagerId(e.target.value)} className="mt-1 block w-full rounded border border-outline p-gutter-xs">
          {managers.map((m) => (
            <option key={m.id} value={m.id}>{m.fullName}</option>
          ))}
        </select>
      <button
        type="submit"
        disabled={saving || !agentId || !managerId || unchanged}
        className="mt-gutter-md rounded bg-primary px-gutter-md py-gutter-xs font-label text-label-lg text-on-primary disabled:opacity-50"
      >
        {saving ? 'Saving…' : 'Save assignment'}
      </button>
      {unchanged && agent && <p className="mt-gutter-xs font-body text-body-sm text-on-surface-muted">{agent.fullName} already reports to this manager.</p>}
    </form>
  );
}

function MoveClientPanel({ clients, agents, onSaved }: { clients: Account[]; agents: Account[]; onSaved: () => void }) {
  const toast = useToast();
  const [clientId, setClientId] = useState('');
  const [agentId, setAgentId] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setClientId((cur) => (clients.some((c) => c.id === cur) ? cur : clients[0]?.id ?? ''));
  }, [clients]);
  useEffect(() => {
    setAgentId((cur) => (agents.some((a) => a.id === cur) ? cur : agents[0]?.id ?? ''));
  }, [agents]);

  const client = clients.find((c) => c.id === clientId);
  const agent = agents.find((a) => a.id === agentId);
  const unchanged = client?.reportsTo?.id === agentId;

  const save = async () => {
    setSaving(true);
    try {
      await api('post', `/clients/${clientId}/reassign`, { body: { agentId } });
      toast(`${client?.fullName ?? 'Client'} now has ${agent?.fullName ?? 'the new agent'} as their agent`, 'success');
      setConfirming(false);
      onSaved();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Could not move the client', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setConfirming(true);
      }}
      className="rounded bg-surface-card p-gutter-md shadow-sm"
      aria-labelledby="move-client-heading"
    >
      <h2 id="move-client-heading" className="font-title text-title-lg text-on-surface-strong">Move client to another agent</h2>
      <p className="font-body text-body-sm text-on-surface-muted">The new agent sees the full chat history. The old agent loses access at once.</p>
      <label htmlFor="move-client" className="mt-gutter-sm block font-label text-label-lg">
        Client
      </label>
      <select id="move-client" value={clientId} onChange={(e) => { setClientId(e.target.value); setConfirming(false); }} className="mt-1 block w-full rounded border border-outline p-gutter-xs">
        {clients.map((c) => (
          <option key={c.id} value={c.id}>
            {c.fullName}
            {c.reportsTo ? ` (${c.reportsTo.fullName})` : ' (waiting)'}
          </option>
        ))}
      </select>
      <label htmlFor="move-agent" className="mt-gutter-sm block font-label text-label-lg">
        New agent
      </label>
      <select id="move-agent" value={agentId} onChange={(e) => { setAgentId(e.target.value); setConfirming(false); }} className="mt-1 block w-full rounded border border-outline p-gutter-xs">
        {agents.map((a) => (
          <option key={a.id} value={a.id}>{a.fullName}</option>
        ))}
      </select>
      {!confirming ? (
        <button
          type="submit"
          disabled={!clientId || !agentId || unchanged}
          className="mt-gutter-md rounded bg-primary px-gutter-md py-gutter-xs font-label text-label-lg text-on-primary disabled:opacity-50"
        >
          Move client
        </button>
      ) : (
        <div role="alertdialog" aria-label="Confirm move" className="mt-gutter-md space-y-gutter-sm rounded border border-outline p-gutter-sm">
          <p className="font-body text-body-sm">
            Move {client?.fullName} {client?.reportsTo ? `from ${client.reportsTo.fullName} ` : ''}to {agent?.fullName}?
          </p>
          <div className="flex gap-gutter-sm">
            <button type="button" disabled={saving} onClick={() => void save()} className="rounded bg-primary px-gutter-md py-gutter-xs font-label text-label-lg text-on-primary disabled:opacity-50">
              {saving ? 'Moving…' : 'Confirm move'}
            </button>
            <button type="button" onClick={() => setConfirming(false)} className="rounded border border-outline px-gutter-md py-gutter-xs font-label text-label-lg">
              Cancel
            </button>
          </div>
        </div>
      )}
      {unchanged && client && agent && <p className="mt-gutter-xs font-body text-body-sm text-on-surface-muted">{agent.fullName} is already {client.fullName}’s agent.</p>}
    </form>
  );
}

function LimitCell({ row, onSaved }: { row: Account; onSaved: () => void }) {
  const toast = useToast();
  const [value, setValue] = useState(String(row.maxClients ?? 10));
  const [saving, setSaving] = useState(false);
  useEffect(() => setValue(String(row.maxClients ?? 10)), [row.maxClients]);
  const n = Number(value);
  const valid = Number.isInteger(n) && n >= 1 && n <= 100;
  const save = async () => {
    setSaving(true);
    try {
      await api('patch', `/users/${row.id}`, { body: { maxClients: n } });
      toast(`${row.fullName} can now take ${n} clients`, 'success');
      onSaved();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Could not save the limit', 'error');
    } finally {
      setSaving(false);
    }
  };
  return (
    <span className="inline-flex items-center gap-gutter-xs">
      <input
        type="number"
        min={1}
        max={100}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        aria-label={`Client limit for ${row.fullName}`}
        className="w-16 rounded border border-outline p-1"
      />
      <button
        type="button"
        onClick={() => void save()}
        disabled={!valid || saving || n === row.maxClients}
        aria-label={`Save limit for ${row.fullName}`}
        className="rounded border border-outline px-gutter-xs font-label text-label-sm disabled:opacity-50"
      >
        Save
      </button>
    </span>
  );
}

export function AccountsView() {
  const toast = useToast();
  const [filter, setFilter] = useState<Role | 'All'>('All');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<Account[] | null>(null);
  const [staff, setStaff] = useState<{ agents: Account[]; managers: Account[]; clients: Account[] }>({ agents: [], managers: [], clients: [] });
  // A failed load left both panels with empty lists and nothing saying why.
  const [staffFailed, setStaffFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const items: Account[] = [];
      let cursor: string | null | undefined;
      // Small directory: page through it so the count is the real count.
      for (let i = 0; i < 20; i++) {
        const page = (await api('get', usersPath(filter, search, cursor))) as { items: Account[]; nextCursor?: string | null };
        items.push(...page.items);
        cursor = page.nextCursor;
        if (!cursor) break;
      }
      setRows(items);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load accounts');
    }
  }, [filter, search]);

  const loadStaff = useCallback(async () => {
    try {
      const [a, m, c] = (await Promise.all([
        api('get', '/users?role=Agent&status=Active&limit=100'),
        api('get', '/users?role=Manager&status=Active&limit=100'),
        // The client list only feeds the move panel; the rest of the page works without it.
        (api('get', '/users?role=Client&status=Active&limit=100') as Promise<{ items: Account[] }>).catch(() => ({ items: [] })),
      ])) as Array<{ items: Account[] }>;
      setStaff({ agents: a!.items, managers: m!.items, clients: c!.items });
      setStaffFailed(false);
    } catch {
      setStaff({ agents: [], managers: [], clients: [] });
      setStaffFailed(true);
    }
  }, []);

  useEffect(() => void load(), [load]);
  useEffect(() => void loadStaff(), [loadStaff]);

  const refresh = () => {
    void load();
    void loadStaff();
  };

  const setStatus = async (row: Account, status: Status) => {
    setBusy(row.id);
    try {
      await api('patch', `/users/${row.id}`, { body: { status } });
      toast(`${row.fullName} is now ${status === 'Active' ? 'active' : 'deactivated'}`, 'success');
      refresh();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Could not update the account', 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="py-gutter-lg">
      <h1 className="font-headline text-headline-md text-on-surface-strong">Accounts</h1>
      <p className="font-body text-body-sm text-on-surface-muted">
        Manage user accounts, roles and manager reporting lines.
      </p>

      <div className="mt-gutter-lg grid grid-cols-1 gap-gutter-lg lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="rounded bg-surface-card p-gutter-md shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <h2 className="font-title text-title-lg text-on-surface-strong">
              All accounts{rows && <span className="ml-gutter-xs font-body text-body-sm text-on-surface-muted">{rows.length} users</span>}
            </h2>
            <form
              role="search"
              onSubmit={(e) => {
                e.preventDefault();
                setSearch(q);
              }}
            >
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                maxLength={100}
                placeholder="Search name or email"
                aria-label="Search accounts"
                className="rounded border border-outline p-gutter-xs"
              />
            </form>
          </div>
          <div role="group" aria-label="Filter by role" className="mt-gutter-sm flex flex-wrap gap-gutter-xs">
            {FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
                className={`rounded-full px-gutter-sm py-0.5 font-label text-label-lg ${
                  filter === f ? 'bg-primary text-on-primary' : 'border border-outline text-on-surface-strong'
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          {error && <ErrorBanner message={error} onRetry={() => void load()} />}
          {!rows && !error && <Skeleton lines={6} />}
          {rows && rows.length === 0 && <p className="mt-gutter-md font-body text-body-sm text-on-surface-muted">No accounts match.</p>}
          {rows && rows.length > 0 && (
            <div className="relative mt-gutter-sm overflow-x-auto">
              <table className="w-full min-w-[46rem] font-body text-body-sm [&_td]:px-gutter-xs [&_th]:px-gutter-xs">
                <thead>
                  <tr className="border-b border-outline text-left font-label text-label-lg text-on-surface-muted">
                    <th className="py-gutter-xs">Name</th>
                    <th>Role</th>
                    <th>Reports to</th>
                    <th>Status</th>
                    <th>Client limit</th>
                    <th className="sr-only">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-b border-outline/40 align-middle">
                      <td className="py-gutter-sm">
                        <span className="block font-title text-title-md text-on-surface-strong">{r.fullName}</span>
                        <span className="block text-on-surface-muted">{r.email}</span>
                      </td>
                      <td>
                        {r.role}
                        {r.role === 'Agent' && r.availability && <span className="block text-on-surface-muted">{r.availability}</span>}
                      </td>
                      <td>{r.reportsTo?.fullName ?? '—'}</td>
                      <td>
                        <StatusBadge status={r.status} />
                      </td>
                      <td>{r.role === 'Agent' ? <LimitCell row={r} onSaved={refresh} /> : '—'}</td>
                      <td className="text-right">
                        {(r.role === 'Agent' || r.role === 'Manager') &&
                          (r.status === 'Active' ? (
                            <button
                              type="button"
                              disabled={busy === r.id}
                              onClick={() => void setStatus(r, 'Deactivated')}
                              aria-label={`Deactivate ${r.fullName}`}
                              className="rounded border border-error px-gutter-sm py-0.5 font-label text-label-sm text-error disabled:opacity-50"
                            >
                              Deactivate
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busy === r.id}
                              onClick={() => void setStatus(r, 'Active')}
                              aria-label={`Reactivate ${r.fullName}`}
                              className="rounded border border-outline px-gutter-sm py-0.5 font-label text-label-sm disabled:opacity-50"
                            >
                              Reactivate
                            </button>
                          ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <aside className="flex flex-col gap-gutter-md">
          {staffFailed && <ErrorBanner message="Couldn't load the agent and manager lists." onRetry={() => void loadStaff()} />}
          <AssignPanel agents={staff.agents} managers={staff.managers} onSaved={refresh} />
          <MoveClientPanel clients={staff.clients} agents={staff.agents} onSaved={refresh} />
          <p className="rounded bg-secondary-container p-gutter-md font-body text-body-sm text-on-secondary-container">
            Admin accounts manage roles and reporting lines only and never have access to client and agent chat content.
          </p>
        </aside>
      </div>
    </section>
  );
}

export default function AccountsPage() {
  return <AccountsView />;
}
