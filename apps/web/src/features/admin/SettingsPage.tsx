import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { api, ApiError } from '../../shared/api/client';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { useToast } from '../../shared/ui/Toast';

// web/admin-settings (stories F3, G5): estimate rate, reward rules, claims processing days, the
// default client limit, and the demo "Close period now". Each section saves on its own.

export interface RateInput {
  baseRate: number;
  ageFactorPerYear: number;
  ageFreeUntil: number;
  termFactorPerYear: number;
}
type Tier = { status: string; minPoints: number; extensionDays: number; payoutDelayDays: number };
type Band = { minSteps: number; points: number };
export interface RewardRules {
  dailyPoints: Band[];
  tiers: Tier[];
  applyEffects: boolean;
}

const inputCls = 'mt-1 block w-full rounded border border-outline bg-surface p-gutter-xs';
const btnCls = 'rounded-full bg-primary px-gutter-lg py-gutter-xs font-label text-label-lg text-on-primary disabled:opacity-50';

function Card({ title, help, children }: { title: string; help: string; children: ReactNode }) {
  return (
    <section className="rounded bg-surface-card p-gutter-lg shadow-sm" aria-label={title}>
      <h2 className="font-title text-title-lg text-on-surface-strong">{title}</h2>
      <p className="font-body text-body-sm text-on-surface-muted">{help}</p>
      <div className="mt-gutter-md">{children}</div>
    </section>
  );
}

function NumberField({ label, value, onChange, step, min, max }: { label: string; value: string; onChange: (v: string) => void; step?: string; min?: number; max?: number }) {
  return (
    <label className="block font-label text-label-lg text-on-surface-strong">
      {label}
      <input type="number" inputMode="decimal" step={step ?? '1'} min={min} max={max} value={value} onChange={(e) => onChange(e.target.value)} className={inputCls} />
    </label>
  );
}

// Returns an error message, or null when the rate is valid (contract EstimateRateInput).
export function checkRate(r: RateInput): string | null {
  if (!(r.baseRate > 0 && r.baseRate <= 100)) return 'Base rate must be above 0 and at most 100.';
  if (!(r.ageFactorPerYear >= 0 && r.ageFactorPerYear <= 1)) return 'Age factor must be between 0 and 1.';
  if (!(Number.isInteger(r.ageFreeUntil) && r.ageFreeUntil >= 18 && r.ageFreeUntil <= 65)) return 'Age-free limit must be a whole number from 18 to 65.';
  if (!(r.termFactorPerYear >= 0 && r.termFactorPerYear <= 1)) return 'Term factor must be between 0 and 1.';
  return null;
}

// Returns an error message, or null when the rules are valid (contract RewardRules).
export function checkRules(r: RewardRules): string | null {
  if (r.dailyPoints.length === 0) return 'Add at least one step band.';
  for (const b of r.dailyPoints) {
    if (!Number.isInteger(b.minSteps) || b.minSteps < 0) return 'Steps must be whole numbers, 0 or more.';
    if (!Number.isInteger(b.points) || b.points < 0 || b.points > 1000) return 'Points must be whole numbers from 0 to 1000.';
  }
  const steps = r.dailyPoints.map((b) => b.minSteps);
  if (new Set(steps).size !== steps.length) return 'Each step band needs a different step count.';
  for (const t of r.tiers) {
    if (!Number.isInteger(t.minPoints) || t.minPoints < 0) return 'Level points must be whole numbers, 0 or more.';
    if (!Number.isInteger(t.extensionDays) || t.extensionDays < 0 || t.extensionDays > 60) return 'Extension days must be from 0 to 60.';
    if (!Number.isInteger(t.payoutDelayDays) || t.payoutDelayDays < 0 || t.payoutDelayDays > 60) return 'Payout delay days must be from 0 to 60.';
  }
  for (let i = 1; i < r.tiers.length; i++) {
    if (r.tiers[i]!.minPoints <= r.tiers[i - 1]!.minPoints) return 'Each level needs more points than the level below it.';
  }
  return null;
}

function RateSection() {
  const toast = useToast();
  const [form, setForm] = useState<Record<keyof RateInput, string> | null>(null);
  const [version, setVersion] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (api('get', '/settings/estimate-rate') as Promise<RateInput & { formulaVersion: string }>)
      .then((r) => {
        setForm({ baseRate: String(r.baseRate), ageFactorPerYear: String(r.ageFactorPerYear), ageFreeUntil: String(r.ageFreeUntil), termFactorPerYear: String(r.termFactorPerYear) });
        setVersion(r.formulaVersion);
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load the estimate rate'));
  }, []);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const body: RateInput = { baseRate: Number(form.baseRate), ageFactorPerYear: Number(form.ageFactorPerYear), ageFreeUntil: Number(form.ageFreeUntil), termFactorPerYear: Number(form.termFactorPerYear) };
    const bad = checkRate(body);
    if (bad) return setError(bad);
    setError(null);
    setSaving(true);
    try {
      const r = (await api('put', '/settings/estimate-rate', { body })) as { formulaVersion?: string };
      if (r?.formulaVersion) setVersion(r.formulaVersion);
      toast('Estimate rate saved. New estimates use it; old estimates keep theirs.', 'success');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save the estimate rate');
    } finally {
      setSaving(false);
    }
  };

  const set = (k: keyof RateInput) => (v: string) => setForm((f) => (f ? { ...f, [k]: v } : f));

  return (
    <Card title="Estimate rate" help={`Used for every new estimate${version ? ` (formula ${version})` : ''}. Saved estimates keep the rate they were made with.`}>
      {error && <ErrorBanner message={error} />}
      {!form && !error && <Skeleton lines={3} />}
      {form && (
        <form onSubmit={(e) => void save(e)} className="grid gap-gutter-md sm:grid-cols-2">
          <NumberField label="Base rate" value={form.baseRate} onChange={set('baseRate')} step="0.01" min={0} max={100} />
          <NumberField label="Age factor per year" value={form.ageFactorPerYear} onChange={set('ageFactorPerYear')} step="0.001" min={0} max={1} />
          <NumberField label="No age charge until age" value={form.ageFreeUntil} onChange={set('ageFreeUntil')} min={18} max={65} />
          <NumberField label="Term factor per year" value={form.termFactorPerYear} onChange={set('termFactorPerYear')} step="0.001" min={0} max={1} />
          <div className="sm:col-span-2">
            <button type="submit" disabled={saving} className={btnCls}>{saving ? 'Saving…' : 'Save estimate rate'}</button>
          </div>
        </form>
      )}
    </Card>
  );
}

function RewardSection() {
  const toast = useToast();
  const [rules, setRules] = useState<RewardRules | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (api('get', '/settings/reward-rules') as Promise<RewardRules>)
      .then((r) => setRules({ ...r, dailyPoints: [...r.dailyPoints].sort((a, b) => a.minSteps - b.minSteps) }))
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load the reward rules'));
  }, []);

  const save = async () => {
    if (!rules) return;
    const bad = checkRules(rules);
    if (bad) return setError(bad);
    setError(null);
    setSaving(true);
    try {
      await api('put', '/settings/reward-rules', { body: rules });
      toast('Reward rules saved', 'success');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save the reward rules');
    } finally {
      setSaving(false);
    }
  };

  const setBand = (i: number, k: keyof Band, v: string) =>
    setRules((r) => (r ? { ...r, dailyPoints: r.dailyPoints.map((b, j) => (j === i ? { ...b, [k]: Number(v) } : b)) } : r));
  const setTier = (i: number, k: keyof Omit<Tier, 'status'>, v: string) =>
    setRules((r) => (r ? { ...r, tiers: r.tiers.map((t, j) => (j === i ? { ...t, [k]: Number(v) } : t)) } : r));

  return (
    <Card title="Reward rules" help="Daily points for steps, the four levels, and what each level gives on payments and claims.">
      {error && <ErrorBanner message={error} />}
      {!rules && !error && <Skeleton lines={5} />}
      {rules && (
        <div className="space-y-gutter-lg">
          <div>
            <h3 className="font-title text-title-md text-on-surface-strong">Daily points</h3>
            <div className="relative mt-gutter-xs overflow-x-auto">
            <table className="font-body text-body-sm [&_td]:pr-gutter-md [&_th]:pr-gutter-md">
              <thead>
                <tr className="text-left font-label text-label-lg text-on-surface-muted">
                  <th className="py-gutter-xs">From steps</th>
                  <th>Points</th>
                  <th className="sr-only">Remove</th>
                </tr>
              </thead>
              <tbody>
                {rules.dailyPoints.map((b, i) => (
                  <tr key={i}>
                    <td className="pr-gutter-sm py-1">
                      <input type="number" min={0} aria-label={`Steps for band ${i + 1}`} value={b.minSteps} onChange={(e) => setBand(i, 'minSteps', e.target.value)} className="w-28 rounded border border-outline p-1" />
                    </td>
                    <td className="pr-gutter-sm">
                      <input type="number" min={0} max={1000} aria-label={`Points for band ${i + 1}`} value={b.points} onChange={(e) => setBand(i, 'points', e.target.value)} className="w-24 rounded border border-outline p-1" />
                    </td>
                    <td>
                      <button
                        type="button"
                        disabled={rules.dailyPoints.length <= 1}
                        onClick={() => setRules({ ...rules, dailyPoints: rules.dailyPoints.filter((_, j) => j !== i) })}
                        aria-label={`Remove band ${i + 1}`}
                        className="rounded border border-outline px-gutter-xs font-label text-label-sm disabled:opacity-50"
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
            <button
              type="button"
              onClick={() => {
                const top = Math.max(0, ...rules.dailyPoints.map((b) => b.minSteps));
                setRules({ ...rules, dailyPoints: [...rules.dailyPoints, { minSteps: top + 1000, points: 0 }] });
              }}
              className="mt-gutter-xs rounded border border-outline px-gutter-sm py-0.5 font-label text-label-lg"
            >
              Add band
            </button>
          </div>

          <div>
            <h3 className="font-title text-title-md text-on-surface-strong">Levels</h3>
            <div className="relative mt-gutter-xs overflow-x-auto">
            <table className="font-body text-body-sm [&_td]:pr-gutter-md [&_th]:pr-gutter-md">
              <thead>
                <tr className="text-left font-label text-label-lg text-on-surface-muted">
                  <th className="py-gutter-xs">Level</th>
                  <th>From points</th>
                  <th>Due date extension (days)</th>
                  <th>Claim payout delay (days)</th>
                </tr>
              </thead>
              <tbody>
                {rules.tiers.map((t, i) => (
                  <tr key={t.status}>
                    <td className="py-1 font-title text-title-md text-on-surface-strong">{t.status}</td>
                    <td><input type="number" min={0} aria-label={`${t.status} from points`} value={t.minPoints} onChange={(e) => setTier(i, 'minPoints', e.target.value)} className="w-24 rounded border border-outline p-1" /></td>
                    <td><input type="number" min={0} max={60} aria-label={`${t.status} extension days`} value={t.extensionDays} onChange={(e) => setTier(i, 'extensionDays', e.target.value)} className="w-20 rounded border border-outline p-1" /></td>
                    <td><input type="number" min={0} max={60} aria-label={`${t.status} payout delay days`} value={t.payoutDelayDays} onChange={(e) => setTier(i, 'payoutDelayDays', e.target.value)} className="w-20 rounded border border-outline p-1" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>

          <label className="flex items-center gap-gutter-sm font-label text-label-lg text-on-surface-strong">
            <input type="checkbox" checked={rules.applyEffects} onChange={(e) => setRules({ ...rules, applyEffects: e.target.checked })} />
            Apply reward effects
          </label>
          <p className="font-body text-body-sm text-on-surface-muted">
            When off, clients still earn points and levels, but due dates and claim payouts are not changed.
          </p>
          <button type="button" disabled={saving} onClick={() => void save()} className={btnCls}>
            {saving ? 'Saving…' : 'Save reward rules'}
          </button>
        </div>
      )}
    </Card>
  );
}

function OperationsSection() {
  const toast = useToast();
  const [days, setDays] = useState<string | null>(null);
  const [maxClients, setMaxClients] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [closing, setClosing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      api('get', '/settings/claims-processing') as Promise<{ standardProcessingDays: number }>,
      api('get', '/settings/assignment') as Promise<{ defaultMaxClients: number }>,
    ])
      .then(([c, a]) => {
        setDays(String(c.standardProcessingDays));
        setMaxClients(String(a.defaultMaxClients));
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load the settings'));
  }, []);

  const d = Number(days);
  const m = Number(maxClients);
  const valid = Number.isInteger(d) && d >= 1 && d <= 60 && Number.isInteger(m) && m >= 1 && m <= 100;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return setError('Processing days must be 1 to 60 and the client limit 1 to 100.');
    setError(null);
    setSaving(true);
    try {
      await api('put', '/settings/claims-processing', { body: { standardProcessingDays: d } });
      await api('put', '/settings/assignment', { body: { defaultMaxClients: m } });
      toast('Settings saved', 'success');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save the settings');
    } finally {
      setSaving(false);
    }
  };

  const closePeriod = async () => {
    setClosing(true);
    try {
      const r = (await api('post', '/admin/rewards/close-period')) as { period?: string; clientsClosed?: number };
      toast(`Demo period ${r?.period ?? ''} closed${typeof r?.clientsClosed === 'number' ? ` for ${r.clientsClosed} clients` : ''}`.replace('  ', ' '), 'success');
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Could not close the period', 'error');
    } finally {
      setClosing(false);
    }
  };

  return (
    <Card title="Claims and assignment" help="Standard days to process a claim, and how many clients a new agent can take.">
      {error && <ErrorBanner message={error} />}
      {(days === null || maxClients === null) && !error && <Skeleton lines={2} />}
      {days !== null && maxClients !== null && (
        <form onSubmit={(e) => void save(e)} className="grid gap-gutter-md sm:grid-cols-2">
          <NumberField label="Standard processing days" value={days} onChange={setDays} min={1} max={60} />
          <NumberField label="Default client limit per agent" value={maxClients} onChange={setMaxClients} min={1} max={100} />
          <div className="sm:col-span-2">
            <button type="submit" disabled={saving} className={btnCls}>{saving ? 'Saving…' : 'Save settings'}</button>
          </div>
        </form>
      )}
      <div className="mt-gutter-lg border-t border-outline pt-gutter-md">
        <h3 className="font-title text-title-md text-on-surface-strong">Demo</h3>
        <p className="font-body text-body-sm text-on-surface-muted">Close the current reward period now instead of waiting for month end.</p>
        <button type="button" disabled={closing} onClick={() => void closePeriod()} className="mt-gutter-sm rounded-full border border-outline px-gutter-lg py-gutter-xs font-label text-label-lg disabled:opacity-50">
          {closing ? 'Closing…' : 'Close period now (Demo)'}
        </button>
      </div>
    </Card>
  );
}

export function SettingsView() {
  return (
    <section className="space-y-gutter-lg py-gutter-lg">
      <div>
        <h1 className="font-headline text-headline-md text-on-surface-strong">Settings</h1>
        <p className="font-body text-body-sm text-on-surface-muted">Rates, reward rules and claim handling for the whole company.</p>
      </div>
      <RateSection />
      <RewardSection />
      <OperationsSection />
    </section>
  );
}

export default function SettingsPage() {
  return <SettingsView />;
}
