import { useCallback, useEffect, useState } from 'react';
import type { components } from '../../../../../packages/contracts/generated/ts/api';
import { api, ApiError } from '../../shared/api/client';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Link } from '../../shared/ui/Link';
import { Skeleton } from '../../shared/ui/Skeleton';
import { useToast } from '../../shared/ui/Toast';
import { words } from '../../shared/ui/words';

// web/client-policy (T066, stories C5, G5). Policy details, the premium schedule with Upcoming,
// Paid and Overdue chips and effective due dates, the extension card only when the server sends
// a reason, and the demo "Mark as paid". Dates and statuses come from the server as they are.

export type Policy = components['schemas']['PolicyClient'];
export type ScheduleItem = components['schemas']['ScheduleItemClient'];

const peso = (v: string | number) => `₱${Number(v).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
const CHIP: Record<string, string> = {
  Upcoming: 'bg-secondary-container text-on-secondary-container',
  Paid: 'bg-success text-on-success',
  Overdue: 'bg-error text-on-error',
};

const Chip = ({ status }: { status: string }) => (
  <span className={`rounded-full px-gutter-sm py-gutter-xs font-label text-label-sm ${CHIP[status] ?? CHIP.Upcoming}`}>{status}</span>
);

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-gutter-md py-gutter-xs">
      <dt className="text-on-surface-muted">{label}</dt>
      <dd className="text-right text-on-surface-strong">{value}</dd>
    </div>
  );
}

/** "Due date extended by N days. Based on your Rewards activity", only when the server says so. */
export function ExtensionCard({ policy }: { policy: Policy }) {
  const next = policy.nextPayment;
  const text = policy.rewardNote ?? (next?.reasonLabel ? `Due date extended to ${day(next.effectiveDueDate)}. ${next.reasonLabel}.` : null);
  if (!text) return null;
  return (
    <section role="note" className="rounded bg-primary-container p-gutter-lg font-body text-body-md text-on-primary-container" data-testid="extension">
      {text}
    </section>
  );
}

function Details({ p }: { p: Policy }) {
  return (
    <section className="rounded bg-surface-card p-gutter-lg shadow-sm">
      <p className="font-mono text-mono-md text-on-surface-muted">{p.policyNumber}</p>
      <h2 className="font-title text-title-lg text-on-surface-strong">{p.productName}</h2>
      <dl className="mt-gutter-md font-body text-body-sm">
        <Row label="Coverage" value={peso(p.coverageAmount)} />
        <Row label="Term" value={`${p.termYears} years`} />
        <Row label="Monthly premium" value={peso(p.monthlyPremium)} />
        <Row label="Start date" value={day(p.startDate)} />
        <Row label="Status" value={words(p.status)} />
        <Row label="Agent" value={p.agent?.fullName ?? 'Not assigned'} />
        <Row
          label="Beneficiaries"
          value={
            p.beneficiaries?.length
              ? p.beneficiaries.map((b) => `${b.name} (${b.relationship}, ${b.sharePercent}%)`).join(', ')
              : 'None listed yet'
          }
        />
      </dl>
    </section>
  );
}

function Schedule({ items, total, onPay, busy }: { items: ScheduleItem[]; total: number; onPay: (i: ScheduleItem) => void; busy: string | null }) {
  return (
    <section className="rounded bg-surface-card p-gutter-lg shadow-sm">
      <div className="flex items-center justify-between">
        <h2 className="font-title text-title-lg text-on-surface-strong">Premium schedule</h2>
        <span className="font-body text-body-sm text-on-surface-muted">
          {items.length} of {total} shown
        </span>
      </div>
      <ul className="mt-gutter-md divide-y divide-outline">
        {items.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center justify-between gap-gutter-sm py-gutter-sm font-body text-body-sm" data-testid={`item-${i.sequence}`}>
            <span>
              <span className="text-on-surface-strong">Due {day(i.effectiveDueDate)}</span>
              {i.effectiveDueDate !== i.dueDate && <span className="ml-gutter-xs text-on-surface-muted">(was {day(i.dueDate)})</span>}
              {i.reasonLabel && <span className="block text-on-surface-muted">{i.reasonLabel}</span>}
            </span>
            <span className="flex items-center gap-gutter-sm">
              <span>{peso(i.amount)}</span>
              <Chip status={i.displayStatus} />
              {i.displayStatus !== 'Paid' && (
                <button
                  type="button"
                  className="min-h-[44px] rounded-full border border-outline px-gutter-md font-label text-label-lg text-on-surface-strong hover:bg-surface disabled:opacity-50"
                  onClick={() => onPay(i)}
                  disabled={busy !== null}
                  aria-describedby="demo-note"
                  aria-label={`Mark as paid, payment due ${day(i.effectiveDueDate)}`}
                >
                  Mark as paid
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
      <p id="demo-note" className="mt-gutter-sm font-label text-label-sm text-on-surface-muted">
        Demo only, simulated. No money moves.
      </p>
    </section>
  );
}

export default function PolicyPage() {
  const toast = useToast();
  const [policies, setPolicies] = useState<Policy[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [items, setItems] = useState<{ items: ScheduleItem[]; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const policy = policies?.find((p) => p.id === selected) ?? null;

  const load = useCallback(async () => {
    setError(null);
    try {
      const list = ((await api('get', '/policies')) as { items: Policy[] }).items;
      setPolicies(list);
      setSelected((s) => s ?? (list.find((p) => p.status === 'Active') ?? list[0])?.id ?? null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong');
    }
  }, []);

  const loadSchedule = useCallback(async (id: string) => {
    try {
      setItems((await api('get', `/policies/${id}/schedule?limit=24`)) as { items: ScheduleItem[]; total: number });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    if (selected) void loadSchedule(selected);
  }, [selected, loadSchedule]);

  const pay = async (i: ScheduleItem) => {
    if (!policy) return;
    setBusy(i.id);
    try {
      await api('post', `/policies/${policy.id}/schedule/${i.id}/pay`);
      toast('Marked as paid (demo)', 'success');
      await Promise.all([load(), loadSchedule(policy.id)]);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Something went wrong', 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-gutter-lg py-gutter-lg">
      <h1 className="font-headline text-headline-md text-on-surface-strong">Policy</h1>
      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {!policies && !error && <Skeleton lines={6} />}
      {policies && policies.length === 0 && (
        <div className="space-y-gutter-sm">
          <p className="font-body text-body-md text-on-surface-muted">
            You don't have a policy yet. Once your agent approves an estimate, it shows here.
          </p>
          <Link
            href="/client/estimate"
            className="inline-flex min-h-[44px] items-center rounded-full bg-primary px-gutter-lg font-label text-label-lg text-on-primary"
          >
            Get an estimate
          </Link>
        </div>
      )}
      {policies && policies.length > 1 && (
        <div className="flex flex-wrap gap-gutter-xs" role="tablist" aria-label="Your policies">
          {policies.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={p.id === selected}
              onClick={() => setSelected(p.id)}
              className={`min-h-[44px] rounded-full px-gutter-md font-label text-label-lg ${p.id === selected ? 'bg-primary-container text-on-primary-container' : 'border border-outline text-on-surface'}`}
            >
              {p.policyNumber}
            </button>
          ))}
        </div>
      )}
      {policy && (
        <>
          <ExtensionCard policy={policy} />
          <div className="grid gap-gutter-lg md:grid-cols-2">
            <Details p={policy} />
            {items ? <Schedule items={items.items} total={items.total} onPay={(i) => void pay(i)} busy={busy} /> : <Skeleton lines={6} />}
          </div>
        </>
      )}
    </div>
  );
}
