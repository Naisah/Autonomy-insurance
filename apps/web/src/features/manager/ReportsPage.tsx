import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../../shared/api/client';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { useToast } from '../../shared/ui/Toast';

// web/manager-reports (story F2): own-team workload from GET /dashboard, and each agent's client
// limit (editable for the manager's own team through auth PATCH /users/{id}). Counts only: no chat
// content and no reward data.

export interface TeamRow {
  id: string;
  fullName: string;
  availability: string;
  clientCount: number;
  maxClients: number;
  openConversations: number;
  pendingEstimates: number;
  openClaims: number;
}

export interface ManagerDashboard {
  agents: TeamRow[];
  openEscalations: number;
  waitingClients: number;
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded bg-surface-card p-gutter-md shadow-sm">
      <p className="font-label text-label-lg uppercase text-on-surface-muted">{label}</p>
      <p className="font-headline text-headline-md text-on-surface-strong">{value}</p>
    </div>
  );
}

function LimitEditor({ row, onSaved }: { row: TeamRow; onSaved: () => void }) {
  const toast = useToast();
  const [value, setValue] = useState(String(row.maxClients));
  const [saving, setSaving] = useState(false);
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
    <span className="flex items-center gap-gutter-xs">
      <input
        aria-label={`Client limit for ${row.fullName}`}
        type="number"
        min={1}
        max={100}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="w-20 rounded-sm border border-outline bg-surface px-gutter-sm py-gutter-xs"
      />
      <button
        type="button"
        disabled={!valid || saving || n === row.maxClients}
        onClick={() => void save()}
        aria-label={`Save limit for ${row.fullName}`}
        className="min-h-[44px] rounded-full border border-outline px-gutter-sm font-label text-label-sm disabled:opacity-50"
      >
        Save
      </button>
    </span>
  );
}

export function ManagerReportsView() {
  const [data, setData] = useState<ManagerDashboard | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setData((await api('get', '/dashboard')) as ManagerDashboard);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const agents = data?.agents ?? [];
  const sum = (k: keyof Pick<TeamRow, 'clientCount' | 'maxClients' | 'openConversations' | 'pendingEstimates' | 'openClaims'>) => agents.reduce((n, a) => n + a[k], 0);

  return (
    <div className="space-y-gutter-lg py-gutter-lg">
      <div>
        <h1 className="font-headline text-headline-md text-on-surface-strong">Team reports</h1>
        <p className="font-body text-body-sm text-on-surface-muted">Workload for the agents who report to you. Counts only.</p>
      </div>
      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {!data && !error && <Skeleton lines={5} />}
      {data && (
        <>
          <div className="grid gap-gutter-md sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Assigned clients" value={sum('clientCount')} />
            <Stat label="Open chats" value={sum('openConversations')} />
            <Stat label="Open escalations" value={data.openEscalations} />
            <Stat label="Clients waiting" value={data.waitingClients} />
          </div>
          <section className="overflow-x-auto rounded bg-surface-card p-gutter-md shadow-sm">
            <h2 className="font-title text-title-lg text-on-surface-strong">By agent</h2>
            {agents.length === 0 ? (
              <p className="py-gutter-md font-body text-body-sm text-on-surface-muted">No agents report to you.</p>
            ) : (
              <table className="mt-gutter-sm w-full font-body text-body-sm">
                <thead>
                  <tr className="text-left text-on-surface-muted">
                    <th className="py-gutter-xs">Agent</th>
                    <th>Availability</th>
                    <th className="text-right">Clients</th>
                    <th className="text-right">Open chats</th>
                    <th className="text-right">Pending estimates</th>
                    <th className="text-right">Open claims</th>
                    <th className="pl-gutter-md">Client limit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline">
                  {agents.map((a) => (
                    <tr key={a.id}>
                      <td className="py-gutter-sm font-title text-title-md text-on-surface-strong">{a.fullName}</td>
                      <td>{a.availability}</td>
                      <td className="text-right">
                        {a.clientCount} of {a.maxClients}
                      </td>
                      <td className="text-right">{a.openConversations}</td>
                      <td className="text-right">{a.pendingEstimates}</td>
                      <td className="text-right">{a.openClaims}</td>
                      <td className="pl-gutter-md">
                        <LimitEditor key={`${a.id}-${a.maxClients}`} row={a} onSaved={() => void load()} />
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="font-label text-label-lg">
                    <td className="py-gutter-sm">Team</td>
                    <td />
                    <td className="text-right">
                      {sum('clientCount')} of {sum('maxClients')}
                    </td>
                    <td className="text-right">{sum('openConversations')}</td>
                    <td className="text-right">{sum('pendingEstimates')}</td>
                    <td className="text-right">{sum('openClaims')}</td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            )}
          </section>
        </>
      )}
    </div>
  );
}

export default function ManagerReportsPage() {
  return <ManagerReportsView />;
}
