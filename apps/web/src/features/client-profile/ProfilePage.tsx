import { useEffect, useState } from 'react';
import { api, ApiError } from '../../shared/api/client';
import { useSession } from '../../shared/session/SessionContext';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Link } from '../../shared/ui/Link';
import { Skeleton } from '../../shared/ui/Skeleton';

// web/client-profile (T067, story A3): notification preferences and sign out of all devices.

interface Prefs {
  notifications: {
    chatMessages: boolean;
    estimateUpdates: boolean;
    claimUpdates: boolean;
  };
}

export function ProfileView() {
  const { state, signOut } = useSession();
  const [prefs, setPrefs] = useState<Prefs['notifications'] | null>(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setError(null);
    api('get', '/me/preferences')
      .then((r) => setPrefs((r as Prefs).notifications))
      .catch((e: unknown) => setError(e instanceof ApiError ? e.message : 'Something went wrong'));
  };
  useEffect(load, []);

  const save = async () => {
    if (!prefs || saving) return;
    setSaving(true);
    setToast(null);
    setError(null);
    try {
      const res = (await api('put', '/me/preferences', { body: { notifications: prefs } })) as Prefs;
      setPrefs(res.notifications);
      setToast('Preferences saved');
    } catch (e: unknown) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong');
    } finally {
      setSaving(false);
    }
  };

  const logoutAll = async () => {
    try {
      await api('post', '/auth/logout-all');
      await signOut();
    } catch (e: unknown) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong');
    }
  };

  return (
    <div className="space-y-gutter-lg py-gutter-lg">
      <div>
        <h1 className="font-headline text-headline-md text-on-surface-strong">Profile and security</h1>
        {state.status === 'signed-in' && (
          <p className="font-body text-body-md text-on-surface-muted">{state.user.fullName} ({state.user.email})</p>
        )}
      </div>

      {error && <ErrorBanner message={error} onRetry={load} />}
      {toast && (
        <p role="status" className="rounded-sm bg-secondary-container px-gutter-md py-gutter-sm font-body text-body-sm text-on-secondary-container">
          {toast}
        </p>
      )}

      {!prefs ? (
        error ? null : <Skeleton lines={3} />
      ) : (
        <section className="space-y-gutter-md rounded bg-surface-card p-gutter-lg">
          <h2 className="font-title text-title-md text-on-surface-strong">Notification preferences</h2>
          {(
            [
              ['chatMessages', 'Chat messages'],
              ['estimateUpdates', 'Estimate updates'],
              ['claimUpdates', 'Claim updates'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex items-center gap-gutter-sm font-body text-body-md">
              <input
                type="checkbox"
                checked={prefs[key]}
                onChange={(e) => setPrefs({ ...prefs, [key]: e.target.checked })}
              />
              {label}
            </label>
          ))}
          <button
            type="button"
            disabled={saving}
            onClick={() => void save()}
            className="min-h-[44px] rounded-full bg-primary px-gutter-lg font-label text-label-lg text-on-primary disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save preferences'}
          </button>
        </section>
      )}

      <section className="space-y-gutter-sm rounded bg-surface-card p-gutter-lg">
        <h2 className="font-title text-title-md text-on-surface-strong">Security</h2>
        <p className="font-body text-body-sm text-on-surface-muted">Sign out of all devices, including Rewards sessions.</p>
        <button
          type="button"
          onClick={() => void logoutAll()}
          className="min-h-[44px] rounded-full border border-outline px-gutter-lg font-label text-label-lg text-on-surface-strong hover:bg-surface"
        >
          Sign out of all devices
        </button>
        <p>
          <Link href="/change-password" className="inline-flex min-h-[44px] items-center font-label text-label-lg text-primary hover:underline">
            Change password
          </Link>
        </p>
      </section>
    </div>
  );
}

export default function ClientProfilePage() {
  return <ProfileView />;
}
