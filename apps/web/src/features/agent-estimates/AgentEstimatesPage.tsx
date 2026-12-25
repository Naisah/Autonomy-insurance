import { useCallback, useEffect, useState } from 'react';
import type { components } from '../../../../../packages/contracts/generated/ts/api';
import { api, ApiError } from '../../shared/api/client';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { useToast } from '../../shared/ui/Toast';

// web/agent-estimates (T069, story C4). Pending estimates of my clients, the detail with its
// breakdown, Approve (shows the new policy number; the server returns the same policy on a
// repeat) and Request changes (needs a note). Staff view: no reward element (X9).

export type EstimateStaff = components['schemas']['EstimateStaff'];
type PolicyStaff = components['schemas']['PolicyStaff'];
type Breakdown = { base: string; ageAdjustment: string; termAdjustment: string; monthlyPremium: string };

const peso = (v: string | number) => `₱${Number(v).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const NOTE_MAX = 500;
const primary = 'min-h-[44px] rounded-full bg-primary px-gutter-lg font-label text-label-lg text-on-primary hover:bg-primary-hover disabled:opacity-50';
const secondary = 'min-h-[44px] rounded-full border border-outline px-gutter-lg font-label text-label-lg text-on-surface-strong hover:bg-surface disabled:opacity-50';

function Detail({ e, onDone }: { e: EstimateStaff; onDone: (policy?: PolicyStaff) => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const b = e.breakdown as unknown as Breakdown;

  const approve = async () => {
    setBusy(true);
    try {
      const res = (await api('post', `/agent/estimates/${e.id}/approve`)) as { policy: PolicyStaff };
      toast(`Approved. Policy ${res.policy.policyNumber} created.`, 'success');
      onDone(res.policy);
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Something went wrong', 'error');
    } finally {
      setBusy(false);
    }
  };

  const requestChanges = async () => {
    const text = note.trim();
    if (!text) {
      setNoteError('Add a note for the client');
      return;
    }
    setBusy(true);
    try {
      await api('post', `/agent/estimates/${e.id}/request-changes`, { body: { note: text } });
      toast('Sent back to the client', 'success');
      onDone();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Something went wrong', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-gutter-md rounded bg-surface-card p-gutter-lg shadow-sm" aria-label="Estimate detail">
      <div>
        <h2 className="font-title text-title-lg text-on-surface-strong">{e.client.fullName}</h2>
        <p className="font-body text-body-sm text-on-surface-muted">
          Age {e.age}, {peso(e.coverageAmount)} for {e.termYears} years
        </p>
      </div>
      <dl className="space-y-gutter-xs font-body text-body-sm">
        <div className="flex justify-between">
          <dt>Base rate</dt>
          <dd>{peso(b.base)}</dd>
        </div>
        <div className="flex justify-between">
          <dt>Age adjustment</dt>
          <dd>{peso(b.ageAdjustment)}</dd>
        </div>
        <div className="flex justify-between">
          <dt>Term adjustment</dt>
          <dd>{peso(b.termAdjustment)}</dd>
        </div>
        <div className="flex justify-between border-t border-outline pt-gutter-xs font-label text-label-lg">
          <dt>Monthly premium</dt>
          <dd data-testid="total">{peso(e.monthlyPremium)}</dd>
        </div>
      </dl>
      {e.status === 'Sent' && (
        <>
          <div className="flex flex-wrap gap-gutter-sm">
            <button type="button" className={primary} onClick={() => void approve()} disabled={busy}>
              Approve
            </button>
            <button type="button" className={secondary} onClick={() => setAsking(true)} disabled={busy}>
              Request changes
            </button>
          </div>
          {asking && (
            <div>
              <label htmlFor="note" className="block font-label text-label-lg text-on-surface-strong">
                Note for the client
              </label>
              <textarea
                id="note"
                className="mt-gutter-xs w-full rounded-sm border border-outline bg-surface-card p-gutter-sm font-body text-body-md"
                rows={3}
                maxLength={NOTE_MAX}
                value={note}
                onChange={(ev) => {
                  setNote(ev.target.value);
                  setNoteError(null);
                }}
                aria-invalid={!!noteError}
              />
              <div className="flex items-center justify-between">
                <span className="font-body text-body-sm text-error">{noteError}</span>
                <span className="font-body text-body-sm text-on-surface-muted">
                  {note.length}/{NOTE_MAX}
                </span>
              </div>
              <button type="button" className={`${primary} mt-gutter-sm`} onClick={() => void requestChanges()} disabled={busy || !note.trim()}>
                Send note
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

export default function AgentEstimatesPage() {
  const [items, setItems] = useState<EstimateStaff[] | null>(null);
  const [open, setOpen] = useState<EstimateStaff | null>(null);
  const [approved, setApproved] = useState<PolicyStaff | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setItems(((await api('get', '/agent/estimates?status=Sent&limit=100')) as { items: EstimateStaff[] }).items);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const done = (policy?: PolicyStaff) => {
    setApproved(policy ?? null);
    setOpen(null);
    void load();
  };

  return (
    <div className="space-y-gutter-lg py-gutter-lg">
      <h1 className="font-headline text-headline-md text-on-surface-strong">Estimates</h1>
      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {approved && (
        <div role="status" className="rounded bg-success p-gutter-md font-body text-body-md text-on-success">
          Policy <span className="font-mono">{approved.policyNumber}</span> created for {approved.client.fullName}. It starts {approved.startDate}.
        </div>
      )}
      <div className="grid gap-gutter-lg md:grid-cols-2">
        <section className="rounded bg-surface-card p-gutter-lg shadow-sm">
          <h2 className="font-title text-title-lg text-on-surface-strong">Waiting for review</h2>
          {!items && !error && <Skeleton lines={4} />}
          {items && items.length === 0 && <p className="mt-gutter-sm font-body text-body-sm text-on-surface-muted">No estimates to review.</p>}
          {items && items.length > 0 && (
            <ul className="mt-gutter-md divide-y divide-outline">
              {items.map((e) => (
                <li key={e.id}>
                  <button
                    type="button"
                    className={`flex w-full min-h-[44px] items-center justify-between gap-gutter-sm py-gutter-sm text-left font-body text-body-sm ${open?.id === e.id ? 'font-label' : ''}`}
                    onClick={() => {
                      setOpen(e);
                      setApproved(null);
                    }}
                  >
                    <span>{e.client.fullName}</span>
                    <span>
                      {peso(e.coverageAmount)} for {e.termYears} years, {peso(e.monthlyPremium)} a month
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        {open ? <Detail key={open.id} e={open} onDone={done} /> : <p className="font-body text-body-sm text-on-surface-muted">Pick an estimate to review it.</p>}
      </div>
    </div>
  );
}
