import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../../shared/api/client';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';

// web/admin (T073, stories A4, F3): staff account creation (temp password shown once),
// policy settings (estimate rate, processing days, assignment limit), notifications, demo close period.
// Never reads or renders any chat content.

// The auth API takes the temporary password from the Admin (contract createUser), so the console
// makes one: 12 characters with at least one letter and one number, shown once after creation.
export function makeTemporaryPassword(rand: (n: number) => Uint32Array = (n) => crypto.getRandomValues(new Uint32Array(n))): string {
  const letters = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const all = letters + digits;
  const r = rand(12);
  const chars = Array.from(r, (v, i) => (i === 0 ? letters : i === 1 ? digits : all)[v % (i === 0 ? letters.length : i === 1 ? digits.length : all.length)]!);
  return chars.join('');
}

type Manager = { id: string; fullName: string };

export function AdminView() {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'Agent' | 'Manager'>('Agent');
  const [managers, setManagers] = useState<Manager[]>([]);
  // Without the list, Create account stayed greyed out for an Agent with nothing saying why.
  const [managersFailed, setManagersFailed] = useState(false);
  const [managerId, setManagerId] = useState('');
  const [tempPassword, setTempPassword] = useState<string | null>(null);
  const [standardDays, setStandardDays] = useState('7');
  const [maxClients, setMaxClients] = useState('10');
  const [unreadCount, setUnreadCount] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Save stays off until the real values load, so the placeholders never overwrite them.
  const [settingsLoaded, setSettingsLoaded] = useState(false);

  const loadSettings = () => {
    setError(null);
    Promise.all([
      api('get', '/settings/claims-processing') as Promise<{ standardProcessingDays: number }>,
      api('get', '/settings/assignment') as Promise<{ defaultMaxClients: number }>,
      api('get', '/notifications') as Promise<{ unreadCount: number }>,
    ])
      .then(([c, a, n]) => {
        setStandardDays(String(c.standardProcessingDays));
        setMaxClients(String(a.defaultMaxClients));
        setUnreadCount(n.unreadCount);
        setSettingsLoaded(true);
      })
      .catch((err: unknown) => {
        setError(`Could not load the current settings. ${err instanceof ApiError ? err.message : ''}`.trim());
      });
  };

  // An Agent must report to an active Manager (auth checkParent).
  const loadManagers = () => {
    setManagersFailed(false);
    (api('get', '/users?role=Manager&status=Active') as Promise<{ items: Manager[] }>)
      .then((r) => {
        setManagers(r.items);
        setManagerId((cur) => cur || r.items[0]?.id || '');
      })
      .catch(() => {
        setManagers([]);
        setManagersFailed(true);
      });
  };

  useEffect(() => {
    loadSettings();
    loadManagers();
  }, []);

  const createAccount = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setTempPassword(null);
    try {
      const temporaryPassword = makeTemporaryPassword();
      await api('post', '/users', {
        body: { fullName: fullName.trim(), email: email.trim(), role, temporaryPassword, ...(role === 'Agent' ? { reportsTo: managerId } : {}) },
      });
      setTempPassword(temporaryPassword);
      setFullName('');
      setEmail('');
    } catch (err: unknown) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong');
    }
  };

  const saveSettings = async () => {
    setError(null);
    setNotice(null);
    try {
      await Promise.all([
        api('put', '/settings/claims-processing', { body: { standardProcessingDays: Number(standardDays) } }),
        api('put', '/settings/assignment', { body: { defaultMaxClients: Number(maxClients) } }),
      ]);
      setNotice('Settings saved');
    } catch (err: unknown) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong');
    }
  };

  const [closing, setClosing] = useState(false);
  const closePeriod = async () => {
    if (closing) return;
    setClosing(true);
    setError(null);
    setNotice(null);
    try {
      await api('post', '/admin/rewards/close-period');
      setNotice('Demo period closed and queued for delivery');
    } catch (err: unknown) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong');
    } finally {
      setClosing(false);
    }
  };

  return (
    <div className="space-y-gutter-lg py-gutter-lg">
      <div className="flex items-center justify-between">
        <h1 className="font-headline text-headline-md text-on-surface-strong">Admin console</h1>
        <span className="rounded-full bg-secondary-container px-gutter-md py-gutter-xs font-label text-label-lg text-on-secondary-container">
          Notifications ({unreadCount})
        </span>
      </div>
      {error && <ErrorBanner message={error} onRetry={settingsLoaded ? undefined : loadSettings} />}
      {notice && (
        <p role="status" className="rounded-sm bg-secondary-container px-gutter-md py-gutter-sm font-body text-body-sm text-on-secondary-container">
          {notice}
        </p>
      )}

      <form onSubmit={(e) => void createAccount(e)} className="space-y-gutter-md rounded bg-surface-card p-gutter-lg">
        <h2 className="font-title text-title-md text-on-surface-strong">Create staff account</h2>
        <div className="grid gap-gutter-md sm:grid-cols-3">
          <input aria-label="Full name" placeholder="Full name" value={fullName} onChange={(e) => setFullName(e.target.value)} className="rounded-sm border border-outline bg-surface px-gutter-sm py-gutter-xs" />
          <input aria-label="Email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-sm border border-outline bg-surface px-gutter-sm py-gutter-xs" />
          <select aria-label="Role" value={role} onChange={(e) => setRole(e.target.value as 'Agent' | 'Manager')} className="rounded-sm border border-outline bg-surface px-gutter-sm py-gutter-xs">
            <option value="Agent">Agent</option>
            <option value="Manager">Manager</option>
          </select>
          {role === 'Agent' && managersFailed && (
            <div className="sm:col-span-3">
              <ErrorBanner message="Couldn't load the list of managers, so a new agent can't be given one yet." onRetry={loadManagers} />
            </div>
          )}
          {role === 'Agent' && (
            <select aria-label="Manager" value={managerId} onChange={(e) => setManagerId(e.target.value)} className="rounded-sm border border-outline bg-surface px-gutter-sm py-gutter-xs">
              {managers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fullName}
                </option>
              ))}
            </select>
          )}
        </div>
        <button type="submit" disabled={!fullName.trim() || !email.trim() || (role === 'Agent' && !managerId)} className="min-h-[44px] rounded-full bg-primary px-gutter-lg font-label text-label-lg text-on-primary disabled:opacity-50">
          Create account
        </button>
        {tempPassword && (
          <p role="status" className="rounded-sm bg-primary-container px-gutter-md py-gutter-sm font-body text-body-sm text-on-primary-container">
            Temporary password (shown once): <strong>{tempPassword}</strong>
          </p>
        )}
      </form>

      <section className="space-y-gutter-md rounded bg-surface-card p-gutter-lg">
        <h2 className="font-title text-title-md text-on-surface-strong">System settings</h2>
        <div className="grid gap-gutter-md sm:grid-cols-2">
          <label className="block font-body text-body-sm">
            Standard claim processing days
            <input aria-label="Standard claim processing days" type="number" value={standardDays} onChange={(e) => setStandardDays(e.target.value)} className="mt-gutter-xs w-full rounded-sm border border-outline bg-surface px-gutter-sm py-gutter-xs" />
          </label>
          <label className="block font-body text-body-sm">
            Default max clients per agent
            <input aria-label="Default max clients" type="number" value={maxClients} onChange={(e) => setMaxClients(e.target.value)} className="mt-gutter-xs w-full rounded-sm border border-outline bg-surface px-gutter-sm py-gutter-xs" />
          </label>
        </div>
        <div className="flex flex-wrap gap-gutter-sm">
          <button
            type="button"
            onClick={() => void saveSettings()}
            disabled={!settingsLoaded}
            className="min-h-[44px] rounded-full bg-primary px-gutter-lg font-label text-label-lg text-on-primary disabled:opacity-50"
          >
            Save settings
          </button>
          <button type="button" onClick={() => void closePeriod()} disabled={closing} className="min-h-[44px] rounded-full border border-outline px-gutter-lg font-label text-label-lg">
            Close period now (Demo)
          </button>
        </div>
      </section>
    </div>
  );
}

export default function AdminPage() {
  return <AdminView />;
}
