import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../../shared/api/client';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Link } from '../../shared/ui/Link';
import { Skeleton } from '../../shared/ui/Skeleton';
import { words } from '../../shared/ui/words';

// A date-only ISO string in words, like the policy page ("Jan 3, 2027").
// A timeline time in Manila, like "Dec 24, 2026, 9:05 AM".
const when = (iso: string) =>
  new Date(iso).toLocaleString('en-PH', { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' });
const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });

// web/client-claims (T070, stories D1, D2): list claims, file new claim, view timeline, reply to NeedsInfo.

export interface ClaimItem {
  id: string;
  claimNumber: string | null;
  policyId: string;
  policyNumber: string;
  claimType: 'Death' | 'CriticalIllness' | 'Disability';
  eventDate: string;
  amountRequested: string;
  amountApproved: string | null;
  description: string;
  status: string;
  timeline: { fromStatus?: string | null; toStatus: string; note?: string | null; actor?: { id: string; fullName: string } | null; createdAt: string }[];
  payoutDueDate: string | null;
  payoutDelayDays: number;
  reasonLabel: string | null;
}

interface PolicySummary {
  id: string;
  policyNumber: string;
}

export function ClientClaimsView() {
  const [claims, setClaims] = useState<ClaimItem[] | null>(null);
  const [policies, setPolicies] = useState<PolicySummary[]>([]);
  const [selected, setSelected] = useState<ClaimItem | null>(null);
  const [policyId, setPolicyId] = useState('');
  const [claimType, setClaimType] = useState<'Death' | 'CriticalIllness' | 'Disability'>('CriticalIllness');
  const [eventDate, setEventDate] = useState('2026-12-01');
  const [amountRequested, setAmountRequested] = useState('10000');
  const [description, setDescription] = useState('');
  const [replyNote, setReplyNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  // A refused claim shows at the form, without Retry: Retry reloads the list and would not resend it.
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const [cRes, pRes] = await Promise.all([
        api('get', '/claims') as unknown as Promise<{ items: ClaimItem[] }>,
        api('get', '/policies') as unknown as Promise<{ items: PolicySummary[] }>,
      ]);
      setClaims(cRes.items);
      setPolicies(pRes.items);
      if (!policyId && pRes.items[0]) setPolicyId(pRes.items[0].id);
    } catch (e: unknown) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const fileClaim = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !policyId || !description.trim()) return;
    // The server only says "Invalid request" for these, so name the field here.
    const amount = Number(amountRequested);
    if (!amountRequested.trim() || !Number.isFinite(amount) || amount <= 0) {
      setFormError('Enter an amount above ₱0.');
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      const created = (await api('post', '/claims', {
        body: { policyId, claimType, eventDate, amountRequested: amount, description: description.trim() },
      })) as unknown as ClaimItem;
      const submitted = (await api('post', `/claims/${created.id}/submit`)) as unknown as ClaimItem;
      setDescription('');
      setSelected(submitted);
      await load();
    } catch (e: unknown) {
      setFormError(e instanceof ApiError ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };

  const sendReply = async (claimId: string) => {
    if (busy || !replyNote.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const updated = (await api('post', `/claims/${claimId}/reply`, { body: { note: replyNote.trim() } })) as unknown as ClaimItem;
      setReplyNote('');
      setSelected(updated);
      await load();
    } catch (e: unknown) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-gutter-lg py-gutter-lg">
      <h1 className="font-headline text-headline-md text-on-surface-strong">Claims</h1>
      {error && (
        <ErrorBanner
          message={error}
          onRetry={() => {
            setError(null);
            void load();
          }}
        />
      )}

      {claims && policies.length === 0 ? (
        // A claim needs a policy; say so instead of a form that cannot be sent.
        <section className="space-y-gutter-sm rounded bg-surface-card p-gutter-lg">
          <h2 className="font-title text-title-md text-on-surface-strong">File a claim</h2>
          <p className="font-body text-body-md text-on-surface-muted">
            You need a policy before you can file a claim. Send an estimate to your agent, and the policy appears here once it is approved.
          </p>
          <Link
            href="/client/estimate"
            className="inline-flex min-h-[44px] items-center rounded-full bg-primary px-gutter-lg font-label text-label-lg text-on-primary"
          >
            Get an estimate
          </Link>
        </section>
      ) : (
      <form onSubmit={(e) => void fileClaim(e)} className="space-y-gutter-md rounded bg-surface-card p-gutter-lg">
        <h2 className="font-title text-title-md text-on-surface-strong">File a claim</h2>
        <div className="grid gap-gutter-md sm:grid-cols-2">
          <label className="block font-body text-body-sm">
            Policy
            <select
              aria-label="Policy"
              value={policyId}
              onChange={(e) => setPolicyId(e.target.value)}
              className="mt-gutter-xs w-full rounded-sm border border-outline bg-surface px-gutter-sm py-gutter-xs"
            >
              {policies.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.policyNumber}
                </option>
              ))}
            </select>
          </label>
          <label className="block font-body text-body-sm">
            Claim type
            <select
              aria-label="Claim type"
              value={claimType}
              onChange={(e) => setClaimType(e.target.value as typeof claimType)}
              className="mt-gutter-xs w-full rounded-sm border border-outline bg-surface px-gutter-sm py-gutter-xs"
            >
              <option value="CriticalIllness">Critical illness</option>
              <option value="Disability">Disability</option>
              <option value="Death">Death</option>
            </select>
          </label>
          <label className="block font-body text-body-sm">
            Event date
            <input
              aria-label="Event date"
              type="date"
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              className="mt-gutter-xs w-full rounded-sm border border-outline bg-surface px-gutter-sm py-gutter-xs"
            />
          </label>
          <label className="block font-body text-body-sm">
            Amount requested (₱)
            <input
              aria-label="Amount requested"
              type="number"
              value={amountRequested}
              onChange={(e) => setAmountRequested(e.target.value)}
              className="mt-gutter-xs w-full rounded-sm border border-outline bg-surface px-gutter-sm py-gutter-xs"
            />
          </label>
        </div>
        <label className="block font-body text-body-sm">
          Description
          <textarea
            aria-label="Description"
            rows={2}
            maxLength={2000}
            aria-describedby="claim-description-hint"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="mt-gutter-xs w-full rounded-sm border border-outline bg-surface px-gutter-sm py-gutter-xs"
          />
        </label>
        {!description.trim() && (
          <p id="claim-description-hint" className="font-body text-body-sm text-on-surface-muted">
            Describe what happened to submit the claim.
          </p>
        )}
        {formError && (
          <p role="alert" className="font-body text-body-sm text-error">
            {formError}
          </p>
        )}
        <button
          type="submit"
          disabled={busy || !policyId || !description.trim()}
          className="min-h-[44px] rounded-full bg-primary px-gutter-lg font-label text-label-lg text-on-primary disabled:opacity-50"
        >
          Submit claim
        </button>
      </form>
      )}

      {!claims ? (
        error ? null : <Skeleton lines={4} />
      ) : claims.length === 0 ? (
        <p className="font-body text-body-md text-on-surface-muted">No claims filed yet.</p>
      ) : (
        <ul className="space-y-gutter-sm">
          {claims.map((c) => (
            <li key={c.id} className="rounded bg-surface-card p-gutter-md">
              <div className="flex items-center justify-between gap-gutter-md">
                <div>
                  <p className="font-title text-title-md text-on-surface-strong">
                    {c.claimNumber ?? 'Draft'} · {words(c.claimType)}
                  </p>
                  <p className="font-body text-body-sm text-on-surface-muted">
                    Policy {c.policyNumber} · Status: {words(c.status)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelected(c)}
                  aria-label={`Details for ${c.claimNumber ?? 'draft claim'}`}
                  className="min-h-[44px] rounded-full border border-outline px-gutter-md font-label text-label-lg text-on-surface-strong"
                >
                  Details
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {selected && (
        <section className="space-y-gutter-sm rounded border border-outline bg-surface-card p-gutter-lg">
          <h2 className="font-title text-title-md text-on-surface-strong">
            Claim {selected.claimNumber ?? 'Draft'} ({words(selected.status)})
          </h2>
          <p className="font-body text-body-md">{selected.description}</p>
          {selected.payoutDueDate && (
            <p className="font-body text-body-sm text-on-surface-strong">
              Payout due date: {day(selected.payoutDueDate)}
              {selected.reasonLabel ? ` · ${selected.reasonLabel}` : ''}
            </p>
          )}
          {selected.payoutDueDate && (
            // Spec 02 X7 and G5: payouts and reward effects are labeled as simulated.
            <p className="font-body text-body-sm text-on-surface-muted">Simulated for this course demo. No money moves.</p>
          )}
          <ul className="space-y-gutter-xs border-t border-outline pt-gutter-sm">
            {selected.timeline.map((t, idx) => (
              // Spec 02 D3: each change with who, when and note.
              <li key={idx} className="font-body text-body-sm text-on-surface-muted">
                <span className="text-on-surface">{words(t.toStatus)}</span>
                {t.actor ? ` by ${t.actor.fullName}` : ''} · {when(t.createdAt)}
                {t.note ? <span className="block text-on-surface">{t.note}</span> : null}
              </li>
            ))}
          </ul>
          {selected.status === 'NeedsInfo' && (
            <div className="flex gap-gutter-sm pt-gutter-sm">
              <input
                aria-label="Reply note"
                value={replyNote}
                onChange={(e) => setReplyNote(e.target.value)}
                placeholder="Add requested information…"
                className="flex-1 rounded-sm border border-outline bg-surface px-gutter-sm py-gutter-xs"
              />
              <button
                type="button"
                disabled={busy || !replyNote.trim()}
                onClick={() => void sendReply(selected.id)}
                className="min-h-[44px] rounded-full bg-primary px-gutter-md font-label text-label-lg text-on-primary disabled:opacity-50"
              >
                Send reply
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

export default function ClientClaimsPage() {
  return <ClientClaimsView />;
}
