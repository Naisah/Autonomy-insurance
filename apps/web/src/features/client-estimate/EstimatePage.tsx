import { useCallback, useEffect, useMemo, useState } from 'react';
import type { components } from '../../../../../packages/contracts/generated/ts/api';
import { api, ApiError } from '../../shared/api/client';
import { useSession } from '../../shared/session/SessionContext';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { useToast } from '../../shared/ui/Toast';
import { DEFAULT_RATE, breakdown, rateOf, validate, type EstimateRate, type FieldErrors } from './premium';

// web/client-estimate (T065, stories C1 to C4). Live premium with a breakdown (no discount line),
// save as draft, past estimates with status chips, reopen, edit while Draft or Changes requested,
// duplicate, and send to the agent (disabled while the client waits for one).

export type Estimate = components['schemas']['Estimate'];

const peso = (v: string | number) => `₱${Number(v).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const STATUS_LABEL: Record<string, string> = { Draft: 'Draft', Sent: 'Sent', ChangesRequested: 'Changes requested', Approved: 'Approved' };
const EDITABLE = ['Draft', 'ChangesRequested'];
const WAITING = "You're waiting for an agent";

const Chip = ({ text }: { text: string }) => (
  <span className="rounded-full bg-secondary-container px-gutter-sm py-gutter-xs font-label text-label-sm text-on-secondary-container">{text}</span>
);

function Field({ id, label, error, children }: { id: string; label: string; error?: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="block font-label text-label-lg text-on-surface-strong">
        {label}
      </label>
      <div className="mt-gutter-xs">{children}</div>
      {error && (
        <p id={`${id}-error`} className="mt-gutter-xs font-body text-body-sm text-error">
          {error}
        </p>
      )}
    </div>
  );
}

const inputClass = 'min-h-[44px] w-full rounded-sm border border-outline bg-surface-card px-gutter-md font-body text-body-md text-on-surface-strong';
const primary = 'min-h-[44px] rounded-full bg-primary px-gutter-lg font-label text-label-lg text-on-primary hover:bg-primary-hover disabled:opacity-50';
const secondary = 'min-h-[44px] rounded-full border border-outline px-gutter-lg font-label text-label-lg text-on-surface-strong hover:bg-surface disabled:opacity-50';

export function EstimateView({ waiting }: { waiting: boolean }) {
  const toast = useToast();
  const [raw, setRaw] = useState({ age: '30', coverageAmount: '1000000', termYears: '20' });
  const [serverErrors, setServerErrors] = useState<FieldErrors>({});
  const [touched, setTouched] = useState(false);
  const [open, setOpen] = useState<Estimate | null>(null);
  const [list, setList] = useState<Estimate[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rate, setRate] = useState<EstimateRate>(DEFAULT_RATE);

  const { inputs, errors } = useMemo(() => validate(raw), [raw]);
  const shown: FieldErrors = touched ? { ...serverErrors, ...errors } : serverErrors;
  const live = useMemo(() => (inputs ? breakdown(inputs, rate) : null), [inputs, rate]);
  const editable = !open || EDITABLE.includes(open.status);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = (await api('get', '/estimates?limit=50')) as { items: Estimate[] };
      setList(res.items);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // The Admin's current rate for the live premium. If it can't load, v1 stays and the server's
  // number on save is still the one stored.
  useEffect(() => {
    let live = true;
    api('get', '/settings/estimate-rate')
      .then((r) => {
        const next = rateOf(r);
        if (live && next) setRate(next);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  const change = (k: keyof typeof raw) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setTouched(true);
    setServerErrors({});
    setRaw((r) => ({ ...r, [k]: e.target.value }));
  };

  const reopen = (e: Estimate) => {
    setOpen(e);
    setTouched(false);
    setServerErrors({});
    setRaw({ age: String(e.age), coverageAmount: String(e.coverageAmount), termYears: String(e.termYears) });
  };

  const startNew = () => {
    setOpen(null);
    setTouched(false);
    setServerErrors({});
  };

  async function run(action: () => Promise<Estimate>, done: string) {
    setBusy(true);
    try {
      const saved = await action();
      setOpen(saved);
      toast(done, 'success');
      await load();
      return saved;
    } catch (e) {
      if (e instanceof ApiError && e.code === 'VALIDATION') setServerErrors(e.fields as FieldErrors);
      toast(e instanceof ApiError ? e.message : 'Something went wrong', 'error');
      return null;
    } finally {
      setBusy(false);
    }
  }

  const save = () => {
    setTouched(true);
    if (!inputs) return;
    return run(
      async () =>
        (open
          ? await api('patch', `/estimates/${open.id}`, { body: inputs })
          : await api('post', '/estimates', { body: inputs })) as Estimate,
      open ? 'Changes saved' : 'Draft saved',
    );
  };

  const send = async () => {
    setTouched(true);
    if (!inputs || waiting) return;
    // Save the latest inputs first, then send that estimate.
    const saved = open && !touched ? open : await save();
    if (!saved) return;
    await run(async () => (await api('post', `/estimates/${saved.id}/send`)) as Estimate, 'Sent to your agent');
  };

  const duplicate = (e: Estimate) =>
    run(async () => (await api('post', `/estimates/${e.id}/duplicate`)) as Estimate, 'Copied into a new draft').then((copy) => copy && reopen(copy));

  return (
    <div className="space-y-gutter-lg py-gutter-lg">
      <h1 className="font-headline text-headline-md text-on-surface-strong">Estimate</h1>
      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      <div className="grid gap-gutter-lg md:grid-cols-2">
        <section className="space-y-gutter-md rounded bg-surface-card p-gutter-lg shadow-sm">
          <div className="flex items-center justify-between gap-gutter-md">
            <h2 className="font-title text-title-lg text-on-surface-strong">{open ? 'Your estimate' : 'New estimate'}</h2>
            {open && <Chip text={STATUS_LABEL[open.status] ?? open.status} />}
          </div>
          {open?.status === 'ChangesRequested' && open.reviewNote && (
            <div role="note" className="rounded-sm bg-primary-container p-gutter-md font-body text-body-sm text-on-primary-container">
              <p className="font-label text-label-lg">Your agent asked for changes</p>
              <p>{open.reviewNote}</p>
            </div>
          )}
          <Field id="age" label="Age" error={shown.age}>
            <input id="age" inputMode="numeric" className={inputClass} value={raw.age} onChange={change('age')} disabled={!editable} aria-invalid={!!shown.age} />
          </Field>
          <Field id="coverage" label="Coverage amount (₱)" error={shown.coverageAmount}>
            <input id="coverage" inputMode="numeric" className={inputClass} value={raw.coverageAmount} onChange={change('coverageAmount')} disabled={!editable} aria-invalid={!!shown.coverageAmount} />
          </Field>
          <Field id="term" label="Term" error={shown.termYears}>
            <select id="term" className={inputClass} value={raw.termYears} onChange={change('termYears')} disabled={!editable}>
              <option value="10">10 years</option>
              <option value="20">20 years</option>
              <option value="30">30 years</option>
            </select>
          </Field>
          <div className="flex flex-wrap gap-gutter-sm">
            {editable && (
              <button type="button" className={secondary} onClick={() => void save()} disabled={busy || !inputs}>
                {open ? 'Save changes' : 'Save draft'}
              </button>
            )}
            {editable && (
              <button type="button" className={primary} onClick={() => void send()} disabled={busy || !inputs || waiting} title={waiting ? WAITING : undefined}>
                Send to agent
              </button>
            )}
            {open && (
              <button type="button" className={secondary} onClick={startNew}>
                New estimate
              </button>
            )}
          </div>
          {waiting && editable && <p className="font-body text-body-sm text-on-surface-muted">{WAITING}. You can still save your estimate.</p>}
          {open?.status === 'Sent' && <p className="font-body text-body-sm text-on-surface-muted">Sent to your agent. You'll be told in chat when they reply.</p>}
          {open?.status === 'Approved' && <p className="font-body text-body-sm text-on-surface-muted">Approved. Your policy is on your Home page.</p>}
        </section>

        <section className="rounded bg-surface-card p-gutter-lg shadow-sm" aria-label="Monthly premium">
          <h2 className="font-title text-title-lg text-on-surface-strong">Monthly premium</h2>
          {live ? (
            <>
              <p className="mt-gutter-sm font-display text-display-md-mobile text-on-surface-strong" data-testid="premium">
                {peso(live.monthlyPremium)}
              </p>
              <dl className="mt-gutter-md space-y-gutter-xs font-body text-body-sm">
                <div className="flex justify-between">
                  <dt>Base rate</dt>
                  <dd data-testid="base">{peso(live.base)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>Age adjustment</dt>
                  <dd data-testid="age-adj">{peso(live.ageAdjustment)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>Term adjustment</dt>
                  <dd data-testid="term-adj">{peso(live.termAdjustment)}</dd>
                </div>
                <div className="flex justify-between border-t border-outline pt-gutter-xs font-label text-label-lg">
                  <dt>Total</dt>
                  <dd>{peso(live.monthlyPremium)}</dd>
                </div>
              </dl>
              <p className="mt-gutter-sm font-body text-body-sm text-on-surface-muted">An estimate, not a quote. Your agent reviews it before a policy is issued.</p>
            </>
          ) : (
            <p className="mt-gutter-sm font-body text-body-sm text-on-surface-muted">Fix the highlighted fields to see your premium.</p>
          )}
        </section>
      </div>

      <section className="rounded bg-surface-card p-gutter-lg shadow-sm">
        <h2 className="font-title text-title-lg text-on-surface-strong">Past estimates</h2>
        {!list && !error && <Skeleton lines={3} />}
        {list && list.length === 0 && <p className="mt-gutter-sm font-body text-body-sm text-on-surface-muted">No estimates yet. Your saved estimates appear here.</p>}
        {list && list.length > 0 && (
          <ul className="mt-gutter-md divide-y divide-outline">
            {list.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-gutter-sm py-gutter-sm font-body text-body-sm">
                <button type="button" className="text-left hover:underline" onClick={() => reopen(e)}>
                  {peso(e.coverageAmount)} for {e.termYears} years, age {e.age}: {peso(e.monthlyPremium)} a month
                </button>
                <span className="flex items-center gap-gutter-sm">
                  <Chip text={STATUS_LABEL[e.status] ?? e.status} />
                  <button type="button" className="font-label text-label-lg text-primary hover:underline" onClick={() => void duplicate(e)} disabled={busy}
                    // With several estimates, "Duplicate" alone does not tell a screen reader which one.
                    aria-label={`Duplicate estimate for ${peso(e.coverageAmount)}, ${e.termYears} years`}
                  >
                    Duplicate
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export default function EstimatePage() {
  const { state } = useSession();
  if (state.status !== 'signed-in') return <Skeleton lines={4} />;
  return <EstimateView waiting={state.user.agentStatus === 'Waiting'} />;
}
