// Spec 02 D1: steps policy, details, documents, review; Save draft; documents as names and sizes.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClaimForm } from './ClaimForm';
import type { ClaimItem } from './ClaimsPage';

type Call = { method: string; path: string; body: unknown };
let calls: Call[] = [];
const claim = (over: Partial<ClaimItem> = {}): ClaimItem => ({
  id: 'c1',
  claimNumber: null,
  policyId: 'p1',
  policyNumber: 'INS-4829',
  claimType: 'Disability',
  eventDate: '2026-12-01',
  amountRequested: '5000.00',
  amountApproved: null,
  description: 'Hospital stay',
  status: 'Draft',
  documents: [],
  timeline: [],
  payoutDueDate: null,
  payoutDelayDays: 0,
  reasonLabel: null,
  ...over,
});

beforeEach(() => {
  calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const path = new URL(url).pathname;
      const method = init.method ?? 'GET';
      const body = init.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ method, path, body });
      let res: unknown = {};
      if (method === 'POST' && path === '/claims') res = claim();
      else if (method === 'POST' && path.endsWith('/documents')) res = { id: `d${calls.length}`, ...body };
      else if (method === 'POST' && path.endsWith('/submit')) res = claim({ status: 'Submitted', claimNumber: 'CLM-1049' });
      else res = claim({ documents: [{ id: 'd9', fileName: 'bill.pdf', fileSizeBytes: 2048, mimeType: 'application/pdf' }] });
      return new Response(JSON.stringify(res), { status: method === 'POST' && !path.endsWith('/submit') ? 201 : 200, headers: { 'content-type': 'application/json' } });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const policies = [{ id: 'p1', policyNumber: 'INS-4829' }];
const fill = () => {
  fireEvent.change(screen.getByLabelText('Event date'), { target: { value: '2026-12-01' } });
  fireEvent.change(screen.getByLabelText('Amount requested'), { target: { value: '5000' } });
  fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Hospital stay' } });
};
const pick = (...files: File[]) => fireEvent.change(screen.getByLabelText('Add documents'), { target: { files } });

describe('claim form', () => {
  it('shows the four steps; Save draft creates the draft and records document names and sizes only', async () => {
    const onSaved = vi.fn();
    render(<ClaimForm policies={policies} draft={null} onSaved={onSaved} onSubmitted={vi.fn()} />);
    for (const s of ['1. Policy', '2. Details', '3. Documents (optional)']) expect(screen.getByText(s)).toBeInTheDocument();
    fill();
    pick(new File(['x'.repeat(2048)], 'bill.pdf', { type: 'application/pdf' }));
    expect(screen.getByText('bill.pdf · 2 KB')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByText(/Draft saved/)).toBeInTheDocument();
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(['POST /claims', 'POST /claims/c1/documents', 'GET /claims/c1']);
    expect(calls[0]!.body).toEqual({ policyId: 'p1', claimType: 'CriticalIllness', eventDate: '2026-12-01', amountRequested: 5000, description: 'Hospital stay' });
    expect(calls[1]!.body).toEqual({ fileName: 'bill.pdf', fileSizeBytes: 2048, mimeType: 'application/pdf' });
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ id: 'c1', status: 'Draft' }));
    // A recorded document cannot be removed (the demo never deletes them).
    expect(screen.queryByRole('button', { name: 'Remove bill.pdf' })).not.toBeInTheDocument();
  });

  it('refuses other file types and files over 5 MB, and a new file can be removed before saving', () => {
    render(<ClaimForm policies={policies} draft={null} onSaved={vi.fn()} onSubmitted={vi.fn()} />);
    const big = new File(['x'], 'scan.pdf', { type: 'application/pdf' });
    Object.defineProperty(big, 'size', { value: 5 * 1024 * 1024 + 1 });
    pick(new File(['x'], 'notes.txt', { type: 'text/plain' }), big, new File(['x'], 'photo.png', { type: 'image/png' }));
    expect(screen.getByRole('alert')).toHaveTextContent('notes.txt, scan.pdf: only JPEG, PNG or PDF files up to 5 MB.');
    fireEvent.click(screen.getByRole('button', { name: 'Remove photo.png' }));
    expect(screen.queryByText(/photo\.png/)).not.toBeInTheDocument();
  });

  it('Review shows everything before Submit; Back returns to the form; Submit sends the claim', async () => {
    const onSubmitted = vi.fn();
    render(<ClaimForm policies={policies} draft={null} onSaved={vi.fn()} onSubmitted={onSubmitted} />);
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Review claim' }));
    expect(screen.getByRole('heading', { name: '4. Review your claim' })).toBeInTheDocument();
    for (const t of ['INS-4829', 'Critical illness', '2026-12-01', '₱5,000.00', 'Hospital stay', 'None']) expect(screen.getByText(t)).toBeInTheDocument();
    expect(calls).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Back to edit' }));
    expect(screen.getByLabelText('Description')).toHaveValue('Hospital stay');
    fireEvent.click(screen.getByRole('button', { name: 'Review claim' }));
    fireEvent.click(screen.getByRole('button', { name: 'Submit claim' }));
    await waitFor(() => expect(onSubmitted).toHaveBeenCalledWith(expect.objectContaining({ claimNumber: 'CLM-1049' })));
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(['POST /claims', 'GET /claims/c1', 'POST /claims/c1/submit']);
  });

  it('a future event date or a missing description stops Review with a message', () => {
    render(<ClaimForm policies={policies} draft={null} onSaved={vi.fn()} onSubmitted={vi.fn()} />);
    fill();
    fireEvent.change(screen.getByLabelText('Event date'), { target: { value: '2999-01-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Review claim' }));
    expect(screen.getByRole('alert')).toHaveTextContent('The event date cannot be in the future.');
    fireEvent.change(screen.getByLabelText('Event date'), { target: { value: '2026-12-01' } });
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: ' ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Review claim' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Describe what happened.');
  });

  // BUG-2026-12-25-1: an event before the policy started is not covered.
  it('an event before the policy started stops Review; the date field starts at the policy start', () => {
    render(<ClaimForm policies={[{ id: 'p1', policyNumber: 'INS-4829', startDate: '2026-11-01' }]} draft={null} onSaved={vi.fn()} onSubmitted={vi.fn()} />);
    fill();
    expect(screen.getByLabelText('Event date')).toHaveAttribute('min', '2026-11-01');
    fireEvent.change(screen.getByLabelText('Event date'), { target: { value: '2026-10-31' } });
    fireEvent.click(screen.getByRole('button', { name: 'Review claim' }));
    expect(screen.getByRole('alert')).toHaveTextContent('The event date is before your policy started on 2026-11-01, so it is not covered.');
    fireEvent.change(screen.getByLabelText('Event date'), { target: { value: '2026-11-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Review claim' }));
    expect(screen.getByText('4. Review your claim')).toBeInTheDocument();
  });

  it('continuing a draft keeps its policy, updates it with PATCH and adds only new documents', async () => {
    const draft = claim({ documents: [{ id: 'd1', fileName: 'old.pdf', fileSizeBytes: 1024, mimeType: 'application/pdf' }] });
    render(<ClaimForm policies={policies} draft={draft} onSaved={vi.fn()} onSubmitted={vi.fn()} />);
    expect(screen.getByRole('heading', { name: 'Continue your draft claim' })).toBeInTheDocument();
    expect(screen.getByLabelText('Policy')).toBeDisabled();
    expect(screen.getByLabelText('Amount requested')).toHaveValue(5000);
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Hospital stay, 3 nights' } });
    pick(new File(['x'], 'new.png', { type: 'image/png' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByText(/Draft saved/)).toBeInTheDocument();
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(['PATCH /claims/c1', 'POST /claims/c1/documents', 'GET /claims/c1']);
    expect(calls[0]!.body).toMatchObject({ description: 'Hospital stay, 3 nights', claimType: 'Disability' });
    expect((calls[1]!.body as { fileName: string }).fileName).toBe('new.png');
  });

  it('a new claim offers active policies only; a draft on a lapsed policy says why it cannot be submitted', () => {
    const mixed = [
      { id: 'p0', policyNumber: 'INS-1000', status: 'Lapsed' },
      { id: 'p1', policyNumber: 'INS-4829', status: 'Active' },
    ];
    const { unmount } = render(<ClaimForm policies={mixed} draft={null} onSaved={vi.fn()} onSubmitted={vi.fn()} />);
    expect(screen.getByLabelText('Policy')).toHaveValue('p1');
    expect(screen.queryByRole('option', { name: 'INS-1000' })).toBeNull();
    unmount();

    render(<ClaimForm policies={mixed} draft={claim({ policyId: 'p0', policyNumber: 'INS-1000' })} onSaved={vi.fn()} onSubmitted={vi.fn()} />);
    expect(screen.getByLabelText('Policy')).toHaveValue('p0');
    fireEvent.click(screen.getByRole('button', { name: 'Review claim' }));
    expect(screen.getByText(/no longer active/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Submit claim' })).toBeDisabled();
  });

  // Guards typed claims vanishing without a word when the client clicked another menu item.
  it('leaving with unsaved entries asks first; nothing is asked once the draft is saved', async () => {
    const { Link } = await import('../../shared/ui/Link');
    const confirm = vi.fn(() => false);
    vi.stubGlobal('confirm', confirm);
    render(
      <>
        <Link href="/client/chat">Chat</Link>
        <ClaimForm policies={policies} draft={null} onSaved={vi.fn()} onSubmitted={vi.fn()} />
      </>,
    );
    const start = window.location.pathname;
    fireEvent.click(screen.getByRole('link', { name: 'Chat' }));
    expect(confirm).not.toHaveBeenCalled(); // nothing typed yet
    window.history.replaceState({}, '', start);

    fill();
    fireEvent.click(screen.getByRole('link', { name: 'Chat' }));
    expect(confirm).toHaveBeenCalledWith('Leave this page? The claim you typed is not saved. Save a draft to finish it later.');
    expect(window.location.pathname).toBe(start);
    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByText(/Draft saved/)).toBeInTheDocument();
    confirm.mockClear();
    fireEvent.click(screen.getByRole('link', { name: 'Chat' }));
    expect(confirm).not.toHaveBeenCalled();
    expect(window.location.pathname).toBe('/client/chat');
  });
});
