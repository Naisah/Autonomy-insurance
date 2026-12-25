import { useEffect, useState } from 'react';
import { api, ApiError } from '../../shared/api/client';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { words } from '../../shared/ui/words';

const peso = (v: string | number | null | undefined) => `₱${Number(v ?? 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// web/agent-claims (T071, story D3): agent claim review. Zero reward fields or payout dates.

export interface AgentClaimItem {
  id: string;
  claimNumber: string;
  client: { id: string; fullName: string };
  policyNumber: string;
  claimType: string;
  eventDate: string;
  amountRequested: string;
  amountApproved: string | null;
  description: string;
  status: string;
  decidedAt?: string | null;
}

export function AgentClaimsView() {
  const [items, setItems] = useState<AgentClaimItem[] | null>(null);
  const [selected, setSelected] = useState<AgentClaimItem | null>(null);
  const [note, setNote] = useState('');
  const [amountApproved, setAmountApproved] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const res = (await api('get', '/agent/claims')) as { items: AgentClaimItem[] };
      setItems(res.items);
      // Keep the open claim in step with the list, so a refused decision shows where it is now.
      setSelected((cur) => (cur ? (res.items.find((i) => i.id === cur.id) ?? cur) : cur));
    } catch (e: unknown) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const decide = async (action: 'StartReview' | 'Approve' | 'RequestInfo' | 'Reject' | 'MarkPaid') => {
    if (!selected || busy) return;
    if ((action === 'RequestInfo' || action === 'Reject') && !note.trim()) {
      setError('A note is required to request information or reject a claim.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const body: Record<string, unknown> = { action };
      if (note.trim()) body.note = note.trim();
      if (action === 'Approve') body.amountApproved = Number(amountApproved || selected.amountRequested);
      const updated = (await api('post', `/agent/claims/${selected.id}/decision`, { body })) as AgentClaimItem;
      setSelected(updated);
      setNote('');
      await load();
    } catch (e: unknown) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong');
      await load();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-gutter-lg py-gutter-lg">
      <h1 className="font-headline text-headline-md text-on-surface-strong">Claims review</h1>
      {error && (
        <ErrorBanner
          message={error}
          onRetry={() => {
            setError(null);
            void load();
          }}
        />
      )}

      {!items ? (
        error ? null : <Skeleton lines={4} />
      ) : items.length === 0 ? (
        <p className="font-body text-body-md text-on-surface-muted">No claims to review.</p>
      ) : (
        <ul className="space-y-gutter-sm">
          {items.map((c) => (
            <li key={c.id} className="flex items-center justify-between rounded bg-surface-card p-gutter-md">
              <div>
                <p className="font-title text-title-md text-on-surface-strong">
                  {c.claimNumber} · {c.client.fullName}
                </p>
                <p className="font-body text-body-sm text-on-surface-muted">
                  {words(c.claimType)} · {peso(c.amountRequested)} · {words(c.status)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelected(c);
                  setAmountApproved(c.amountRequested);
                }}
                aria-label={`Review ${c.claimNumber}`}
                className="min-h-[44px] rounded-full border border-outline px-gutter-md font-label text-label-lg text-on-surface-strong"
              >
                Review
              </button>
            </li>
          ))}
        </ul>
      )}

      {selected && (
        <section className="space-y-gutter-md rounded border border-outline bg-surface-card p-gutter-lg">
          <h2 className="font-title text-title-md text-on-surface-strong">
            {selected.claimNumber} — {selected.client.fullName} ({words(selected.status)})
          </h2>
          <p className="font-body text-body-md">{selected.description}</p>
          {selected.amountApproved && selected.decidedAt && (
            // Spec 02 D3: approved amount, approval date and status; never a payout date.
            <p className="font-body text-body-sm text-on-surface-strong">
              Approved {peso(selected.amountApproved)} on{' '}
              {new Date(selected.decidedAt).toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'Asia/Manila' })}
            </p>
          )}
          <div className="grid gap-gutter-md sm:grid-cols-2">
            <label className="block font-body text-body-sm">
              Approved amount (₱)
              <input
                aria-label="Approved amount"
                type="number"
                value={amountApproved}
                onChange={(e) => setAmountApproved(e.target.value)}
                className="mt-gutter-xs w-full rounded-sm border border-outline bg-surface px-gutter-sm py-gutter-xs"
              />
            </label>
            <label className="block font-body text-body-sm">
              Decision note (required for Request info / Reject)
              <input
                aria-label="Decision note"
                maxLength={1000}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="mt-gutter-xs w-full rounded-sm border border-outline bg-surface px-gutter-sm py-gutter-xs"
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-gutter-sm">
            {selected.status === 'Submitted' && (
              <button type="button" disabled={busy} onClick={() => void decide('StartReview')} className="min-h-[44px] rounded-full border border-outline px-gutter-md font-label text-label-lg">
                Start review
              </button>
            )}
            {(selected.status === 'Submitted' || selected.status === 'UnderReview') && (
              <>
                <button type="button" disabled={busy} onClick={() => void decide('Approve')} className="min-h-[44px] rounded-full bg-primary px-gutter-md font-label text-label-lg text-on-primary">
                  Approve
                </button>
                <button type="button" disabled={busy} onClick={() => void decide('RequestInfo')} className="min-h-[44px] rounded-full border border-outline px-gutter-md font-label text-label-lg">
                  Request info
                </button>
                <button type="button" disabled={busy} onClick={() => void decide('Reject')} className="min-h-[44px] rounded-full border border-error px-gutter-md font-label text-label-lg text-error">
                  Reject
                </button>
              </>
            )}
            {selected.status === 'Approved' && (
              <>
                <button type="button" disabled={busy} onClick={() => void decide('MarkPaid')} className="min-h-[44px] rounded-full bg-primary px-gutter-md font-label text-label-lg text-on-primary">
                  Mark paid
                </button>
                {/* Spec 02 X7: payouts are simulated. */}
                <p className="w-full font-body text-body-sm text-on-surface-muted">Simulated: no money moves.</p>
              </>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

export default function AgentClaimsPage() {
  return <AgentClaimsView />;
}
