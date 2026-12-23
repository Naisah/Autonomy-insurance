// T065 client estimate: live premium against the shared vectors, validation, save, send, edit
// rules and the waiting state. fetch is mocked; the server side is tested in core-api.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import vectorsFile from '../../../../../packages/contracts/test-vectors/premium.json';
import { EstimateView, type Estimate } from './EstimatePage';
import { breakdown, validate, type EstimateRate } from './premium';

type Vector = { age: number; coverageAmount: number; termYears: number; expectedMonthlyPremium: string; expectedBreakdown?: Record<string, string> };
const file = vectorsFile as unknown as { vectors: Vector[]; customRate: { rate: EstimateRate; vectors: Vector[] } };
const vectors = file.vectors;
const custom = file.customRate;

describe('premium on the page', () => {
  it('equals the expected server value for every shared vector', () => {
    expect(vectors.length).toBeGreaterThanOrEqual(20);
    for (const v of vectors) expect(breakdown(v).monthlyPremium).toBe(v.expectedMonthlyPremium);
  });

  it('parts add up to the total and there is no discount', () => {
    for (const v of vectors) {
      const b = breakdown(v);
      const c = (s: string) => Math.round(Number(s) * 100);
      expect(c(b.base) + c(b.ageAdjustment) + c(b.termAdjustment)).toBe(c(b.monthlyPremium));
      expect(Object.keys(b).join()).not.toMatch(/discount/i);
    }
  });

  it('uses an Admin-saved rate when given one', () => {
    for (const v of custom.vectors) {
      expect(breakdown(v, custom.rate)).toEqual({ ...v.expectedBreakdown, formulaVersion: custom.rate.formulaVersion });
    }
  });

  it('range messages', () => {
    expect(validate({ age: '17', coverageAmount: '100', termYears: '15' }).errors).toEqual({
      age: 'Age must be 18 to 65',
      coverageAmount: 'Coverage must be ₱500,000 to ₱20,000,000',
      termYears: 'Term must be 10, 20 or 30 years',
    });
    expect(validate({ age: '30', coverageAmount: '2,000,000', termYears: '20' }).inputs).toEqual({ age: 30, coverageAmount: 2_000_000, termYears: 20 });
  });
});

const est = (over: Partial<Estimate> = {}): Estimate => ({
  id: 'e1',
  age: 30,
  coverageAmount: 2_000_000,
  termYears: 20,
  monthlyPremium: '1818.88',
  breakdown: breakdown({ age: 30, coverageAmount: 2_000_000, termYears: 20 }),
  formulaVersion: 'v1',
  status: 'Draft',
  createdAt: '2026-12-19T00:00:00Z',
  updatedAt: '2026-12-19T00:00:00Z',
  ...over,
}) as Estimate;

let items: Estimate[] = [];
let calls: { method: string; url: string; body?: unknown }[] = [];
let reply: (method: string, url: string) => { status: number; body: unknown } = () => ({ status: 200, body: {} });

beforeEach(() => {
  items = [];
  calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      const path = new URL(url).pathname + new URL(url).search;
      const method = init.method ?? 'GET';
      calls.push({ method, url: path, body: init.body ? JSON.parse(String(init.body)) : undefined });
      const r = method === 'GET' && path.startsWith('/estimates?') ? { status: 200, body: { items, nextCursor: null } } : reply(method, path);
      return new Response(JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const set = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('estimate page', () => {
  it('updates the premium as the client types, with no request', async () => {
    render(<EstimateView waiting={false} />);
    await screen.findByText(/No estimates yet/);
    const before = calls.length;
    set('Age', '30');
    set('Coverage amount (₱)', '2000000');
    set('Term', '20');
    expect(screen.getByTestId('premium')).toHaveTextContent('₱1,818.88');
    expect(screen.queryByText(/discount/i)).toBeNull();
    expect(calls.length).toBe(before);
    set('Age', '70');
    expect(screen.getByText('Age must be 18 to 65')).toBeInTheDocument();
    expect(screen.queryByTestId('premium')).toBeNull();
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeDisabled();
  });

  it("prices live with the Admin's current rate", async () => {
    reply = (m, url) => (m === 'GET' && url === '/settings/estimate-rate' ? { status: 200, body: { ...custom.rate, updatedAt: '2026-12-22T00:00:00Z' } } : { status: 404, body: {} });
    const v = custom.vectors.find((x) => x.age === 30 && x.coverageAmount === 2_000_000 && x.termYears === 20)!;
    render(<EstimateView waiting={false} />);
    await screen.findByText(/No estimates yet/);
    set('Coverage amount (₱)', '2000000');
    await waitFor(() => expect(screen.getByTestId('premium')).toHaveTextContent(`₱${Number(v.expectedMonthlyPremium).toLocaleString('en-PH', { minimumFractionDigits: 2 })}`));
  });

  it('saves a draft and sends it', async () => {
    reply = (m, url) => {
      if (m === 'POST' && url === '/estimates') return { status: 201, body: est() };
      if (m === 'POST' && url === '/estimates/e1/send') return { status: 200, body: est({ status: 'Sent', sentAt: '2026-12-19T01:00:00Z' }) };
      return { status: 404, body: {} };
    };
    render(<EstimateView waiting={false} />);
    await screen.findByText(/No estimates yet/);
    set('Coverage amount (₱)', '2000000');
    fireEvent.click(screen.getByRole('button', { name: 'Send to agent' }));
    await screen.findByText(/Sent to your agent\. You'll be told/);
    expect(calls.filter((c) => c.method === 'POST').map((c) => c.url)).toEqual(['/estimates', '/estimates/e1/send']);
    expect(calls.find((c) => c.url === '/estimates')!.body).toEqual({ age: 30, coverageAmount: 2_000_000, termYears: 20 });
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull(); // Sent is read-only
  });

  it('a waiting client can save but Send is disabled with the waiting text', async () => {
    render(<EstimateView waiting />);
    await screen.findByText(/No estimates yet/);
    expect(screen.getByRole('button', { name: 'Send to agent' })).toBeDisabled();
    expect(screen.getByText(/You're waiting for an agent\. You can still save/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeEnabled();
  });

  it('reopens a past estimate with changes requested, shows the note and saves edits', async () => {
    items = [est({ status: 'ChangesRequested', reviewNote: 'Please confirm your age.' }), est({ id: 'e2', status: 'Approved' })];
    reply = (m, url) => (m === 'PATCH' && url === '/estimates/e1' ? { status: 200, body: est({ age: 31, status: 'Draft' }) } : { status: 404, body: {} });
    render(<EstimateView waiting={false} />);
    expect(await screen.findByText('Changes requested')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: /₱2,000,000\.00 for 20 years/ })[0]!);
    expect(screen.getByText('Please confirm your age.')).toBeInTheDocument();
    set('Age', '31');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    // An approved estimate opens read-only.
    fireEvent.click(screen.getAllByRole('button', { name: /₱2,000,000\.00 for 20 years/ })[1]!);
    expect(screen.getByLabelText('Age')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Send to agent' })).toBeNull();
  });

  it('duplicate opens the copy as a new draft', async () => {
    items = [est({ status: 'Sent' })];
    reply = (m, url) => (m === 'POST' && url === '/estimates/e1/duplicate' ? { status: 201, body: est({ id: 'e9' }) } : { status: 404, body: {} });
    render(<EstimateView waiting={false} />);
    fireEvent.click(await screen.findByRole('button', { name: /^Duplicate estimate for ₱/ }));
    expect(await screen.findByRole('button', { name: 'Save changes' })).toBeEnabled();
  });

  it('shows server field messages', async () => {
    reply = () => ({ status: 400, body: { error: { code: 'VALIDATION', message: 'Check the highlighted fields', requestId: 'r', fields: { age: 'Age must be 18 to 65' } } } });
    render(<EstimateView waiting={false} />);
    await screen.findByText(/No estimates yet/);
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByText('Age must be 18 to 65')).toBeInTheDocument();
  });
});
