import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { api, ApiError } from '../../shared/api/client';
import { useLeaveGuard } from '../../shared/navigation';
import { words } from '../../shared/ui/words';
import type { ClaimItem } from './ClaimsPage';

// web/client-file-claim (spec 02 D1): steps policy, details, documents, review. "Save draft" keeps the
// claim as a Draft the client can come back to; Submit creates the CLM- number. Documents are names
// and sizes only (D1): the file itself never leaves the browser.

export interface ClaimPolicy {
  id: string;
  policyNumber: string;
  status?: string;
  /** First covered day, YYYY-MM-DD. Events before it are refused (BUG-2026-12-25-1). */
  startDate?: string;
}

/** D1 files claims on an active policy only. */
export const isActive = (p: ClaimPolicy) => p.status === undefined || p.status === 'Active';
const INACTIVE = 'This policy is no longer active, so the claim cannot be submitted. Ask your agent for help.';

type ClaimType = 'Death' | 'CriticalIllness' | 'Disability';
interface Doc {
  id?: string;
  fileName: string;
  fileSizeBytes: number;
  mimeType: string;
}

const TYPES = ['image/jpeg', 'image/png', 'application/pdf'];
const MAX_BYTES = 5 * 1024 * 1024;

export const fileSize = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const peso = (n: number) => `₱${n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const todayManila = () => new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);

export function ClaimForm({
  policies,
  draft,
  onSaved,
  onSubmitted,
}: {
  policies: ClaimPolicy[];
  /** A Draft being continued, or null for a new claim. */
  draft: ClaimItem | null;
  onSaved: (c: ClaimItem) => void;
  onSubmitted: (c: ClaimItem) => void;
}) {
  const [step, setStep] = useState<'edit' | 'review'>('edit');
  const [draftId, setDraftId] = useState<string | null>(draft?.id ?? null);
  // A new claim offers active policies; a draft keeps its own policy even if it has lapsed since.
  const choices = policies.filter((p) => isActive(p) || p.id === draft?.policyId);
  const [policyId, setPolicyId] = useState(draft?.policyId ?? choices[0]?.id ?? '');
  const [claimType, setClaimType] = useState<ClaimType>(draft?.claimType ?? 'CriticalIllness');
  const [eventDate, setEventDate] = useState(draft?.eventDate ?? todayManila());
  const [amountRequested, setAmountRequested] = useState(draft ? String(Number(draft.amountRequested)) : '');
  const [description, setDescription] = useState(draft?.description ?? '');
  const [docs, setDocs] = useState<Doc[]>(draft?.documents ?? []);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // What was last saved (or loaded), to tell whether leaving the page would lose anything.
  const [saved, setSaved] = useState(() => ({ amountRequested, description, docs: docs.length }));
  const dirty = amountRequested !== saved.amountRequested || description !== saved.description || docs.length !== saved.docs;
  useLeaveGuard(dirty ? 'Leave this page? The claim you typed is not saved. Save a draft to finish it later.' : null);

  // The policy list can arrive after the form first renders.
  useEffect(() => {
    if (!policyId && choices[0]) setPolicyId(choices[0].id);
  }, [choices, policyId]);
  const chosen = policies.find((p) => p.id === policyId);
  const inactive = chosen !== undefined && !isActive(chosen);

  const amount = Number(amountRequested);
  const policyNumber = policies.find((p) => p.id === policyId)?.policyNumber ?? '';

  /** What stops a submit, in plain words, or null. Save draft needs only a policy and the fields the server requires. */
  const problem = (): string | null => {
    if (!policyId) return 'Choose a policy.';
    if (!eventDate) return 'Enter the event date.';
    if (eventDate > todayManila()) return 'The event date cannot be in the future.';
    if (chosen?.startDate && eventDate < chosen.startDate) return `The event date is before your policy started on ${chosen.startDate}, so it is not covered.`;
    if (!amountRequested.trim() || !Number.isFinite(amount) || amount <= 0) return 'Enter an amount above ₱0.';
    if (!description.trim()) return 'Describe what happened.';
    return null;
  };

  const addFiles = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = [...(e.target.files ?? [])];
    e.target.value = '';
    const refused = picked.filter((f) => !TYPES.includes(f.type) || f.size > MAX_BYTES || f.size === 0);
    setFormError(refused.length ? `${refused.map((f) => f.name).join(', ')}: only JPEG, PNG or PDF files up to 5 MB.` : null);
    const ok = picked.filter((f) => !refused.includes(f));
    setDocs((d) => [...d, ...ok.map((f) => ({ fileName: f.name, fileSizeBytes: f.size, mimeType: f.type }))]);
  };

  /** Creates or updates the draft, then records new documents. Returns the claim as the server has it. */
  const save = async (): Promise<ClaimItem> => {
    const fields = { claimType, eventDate, amountRequested: amount, description: description.trim() };
    let id = draftId;
    if (id) {
      await api('patch', `/claims/${id}`, { body: fields });
    } else {
      id = ((await api('post', '/claims', { body: { policyId, ...fields } })) as unknown as ClaimItem).id;
      setDraftId(id);
    }
    const saved: Doc[] = [];
    for (const d of docs) {
      saved.push(
        d.id
          ? d
          : ((await api('post', `/claims/${id}/documents`, {
              body: { fileName: d.fileName, fileSizeBytes: d.fileSizeBytes, mimeType: d.mimeType },
            })) as unknown as Doc),
      );
      // Keep progress if a later document fails, so a retry does not record one twice.
      setDocs([...saved, ...docs.slice(saved.length)]);
    }
    return (await api('get', `/claims/${id}`)) as unknown as ClaimItem;
  };

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setFormError(null);
    setNotice(null);
    try {
      await work();
    } catch (e: unknown) {
      setFormError(e instanceof ApiError ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };

  const saveDraft = () => {
    if (busy) return;
    const p = problem();
    if (p) return setFormError(p);
    void run(async () => {
      onSaved(await save());
      setSaved({ amountRequested, description, docs: docs.length });
      setNotice('Draft saved. You can come back to it from your claims list.');
    });
  };

  const review = (e: FormEvent) => {
    e.preventDefault();
    const p = problem();
    if (p) return setFormError(p);
    setFormError(null);
    setNotice(null);
    setStep('review');
  };

  const submit = () => {
    if (busy) return;
    void run(async () => {
      const c = await save();
      onSubmitted((await api('post', `/claims/${c.id}/submit`)) as unknown as ClaimItem);
    });
  };

  const messages = (
    <>
      {formError && (
        <p role="alert" className="font-body text-body-sm text-error">
          {formError}
        </p>
      )}
      {notice && (
        <p role="status" className="font-body text-body-sm text-on-surface-strong">
          {notice}
        </p>
      )}
    </>
  );
  const field = 'mt-gutter-xs w-full rounded-sm border border-outline bg-surface px-gutter-sm py-gutter-xs';
  const step2 = 'font-label text-label-lg text-on-surface-strong';

  if (step === 'review') {
    return (
      <section aria-labelledby="claim-review" className="space-y-gutter-md rounded bg-surface-card p-gutter-lg">
        <h2 id="claim-review" className="font-title text-title-md text-on-surface-strong">
          4. Review your claim
        </h2>
        <dl className="grid gap-gutter-xs font-body text-body-md sm:grid-cols-[max-content_1fr] sm:gap-x-gutter-md">
          <dt className="text-on-surface-muted">Policy</dt>
          <dd>{policyNumber}</dd>
          <dt className="text-on-surface-muted">Claim type</dt>
          <dd>{words(claimType)}</dd>
          <dt className="text-on-surface-muted">Event date</dt>
          <dd>{eventDate}</dd>
          <dt className="text-on-surface-muted">Amount requested</dt>
          <dd>{peso(amount)}</dd>
          <dt className="text-on-surface-muted">Description</dt>
          <dd className="break-words">{description.trim()}</dd>
          <dt className="text-on-surface-muted">Documents</dt>
          <dd>{docs.length ? docs.map((d) => `${d.fileName} (${fileSize(d.fileSizeBytes)})`).join(', ') : 'None'}</dd>
        </dl>
        {inactive && <p className="font-body text-body-sm text-error">{INACTIVE}</p>}
        {messages}
        <div className="flex flex-wrap gap-gutter-sm">
          <button
            type="button"
            disabled={busy || inactive}
            onClick={submit}
            className="min-h-[44px] rounded-full bg-primary px-gutter-lg font-label text-label-lg text-on-primary disabled:opacity-50"
          >
            Submit claim
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setStep('edit')}
            className="min-h-[44px] rounded-full border border-outline px-gutter-lg font-label text-label-lg text-on-surface-strong"
          >
            Back to edit
          </button>
        </div>
      </section>
    );
  }

  return (
    // noValidate: the form names each problem itself, in the same words on every browser.
    <form onSubmit={review} noValidate className="space-y-gutter-md rounded bg-surface-card p-gutter-lg">
      <h2 className="font-title text-title-md text-on-surface-strong">{draftId ? 'Continue your draft claim' : 'File a claim'}</h2>
      <p className={step2}>1. Policy</p>
      <label className="block font-body text-body-sm">
        Policy
        <select aria-label="Policy" value={policyId} disabled={Boolean(draftId)} onChange={(e) => setPolicyId(e.target.value)} className={field}>
          {choices.map((p) => (
            <option key={p.id} value={p.id}>
              {p.policyNumber}
            </option>
          ))}
        </select>
      </label>
      <p className={step2}>2. Details</p>
      <div className="grid gap-gutter-md sm:grid-cols-2">
        <label className="block font-body text-body-sm">
          Claim type
          <select aria-label="Claim type" value={claimType} onChange={(e) => setClaimType(e.target.value as ClaimType)} className={field}>
            <option value="CriticalIllness">Critical illness</option>
            <option value="Disability">Disability</option>
            <option value="Death">Death</option>
          </select>
        </label>
        <label className="block font-body text-body-sm">
          Event date
          <input aria-label="Event date" type="date" min={chosen?.startDate} max={todayManila()} value={eventDate} onChange={(e) => setEventDate(e.target.value)} className={field} />
        </label>
        <label className="block font-body text-body-sm">
          Amount requested (₱)
          <input aria-label="Amount requested" type="number" min="0.01" step="0.01" value={amountRequested} onChange={(e) => setAmountRequested(e.target.value)} className={field} />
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
          className={field}
        />
      </label>
      {!description.trim() && (
        <p id="claim-description-hint" className="font-body text-body-sm text-on-surface-muted">
          Describe what happened to submit the claim.
        </p>
      )}
      <p className={step2}>3. Documents (optional)</p>
      <p className="font-body text-body-sm text-on-surface-muted">
        JPEG, PNG or PDF, up to 5 MB each. Only the file name and size are kept in this demo. Do not use real personal documents.
      </p>
      <label className="inline-flex min-h-[44px] cursor-pointer items-center rounded-full border border-outline px-gutter-lg font-label text-label-lg text-on-surface-strong">
        Add documents
        <input aria-label="Add documents" type="file" multiple accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf" onChange={addFiles} className="sr-only" />
      </label>
      {docs.length > 0 && (
        <ul aria-label="Documents" className="space-y-gutter-xs">
          {docs.map((d, i) => (
            <li key={d.id ?? `new-${i}`} className="flex items-center justify-between gap-gutter-sm font-body text-body-sm">
              <span className="break-all">
                {d.fileName} · {fileSize(d.fileSizeBytes)}
              </span>
              {!d.id && (
                // Recorded documents stay: the demo never edits or deletes them.
                <button
                  type="button"
                  aria-label={`Remove ${d.fileName}`}
                  onClick={() => setDocs((all) => all.filter((x) => x !== d))}
                  className="min-h-[44px] px-gutter-sm font-label text-label-lg text-primary"
                >
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {messages}
      <div className="flex flex-wrap gap-gutter-sm">
        <button
          type="submit"
          disabled={busy || !policyId}
          className="min-h-[44px] rounded-full bg-primary px-gutter-lg font-label text-label-lg text-on-primary disabled:opacity-50"
        >
          Review claim
        </button>
        <button
          type="button"
          disabled={busy || !policyId}
          onClick={saveDraft}
          className="min-h-[44px] rounded-full border border-outline px-gutter-lg font-label text-label-lg text-on-surface-strong disabled:opacity-50"
        >
          {busy ? 'Saving…' : 'Save draft'}
        </button>
      </div>
    </form>
  );
}
