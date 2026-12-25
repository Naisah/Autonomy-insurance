// Guards a tab staying signed in (and able to file a claim) after the person signed out in
// another tab of the same browser.
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionProvider, resetSessionRestore, useSession } from './SessionContext';

const elena = { id: 'u1', email: 'elena.rostova@example.com', fullName: 'Elena Rostova', role: 'Client' as const, status: 'Active' as const };

function Probe() {
  const { state, signIn } = useSession();
  return (
    <>
      <p>{state.status === 'signed-in' ? state.user.fullName : state.status}</p>
      <button onClick={() => signIn({ accessToken: 't', user: elena })}>sign in</button>
    </>
  );
}

const fromOtherTab = async (data: unknown) => {
  const other = new BroadcastChannel('autonomy-session');
  other.postMessage({ ...(data as object), tab: 'other' });
  other.close();
  await act(() => new Promise((r) => setTimeout(r, 20)));
};

beforeEach(() => {
  resetSessionRestore();
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401 })));
  window.history.replaceState({}, '', '/client/claims');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('session across tabs', () => {
  it('a sign-out in another tab signs this tab out too', async () => {
    render(<SessionProvider><Probe /></SessionProvider>);
    await screen.findByText('signed-out'); // the page-load restore found no session
    await act(async () => screen.getByRole('button', { name: 'sign in' }).click());
    expect(screen.getByText('Elena Rostova')).toBeInTheDocument();
    await fromOtherTab({ kind: 'signed-out' });
    expect(screen.getByText('signed-out')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/login');
  });

  it('the same person signing in elsewhere changes nothing; someone else signs this tab out', async () => {
    render(<SessionProvider><Probe /></SessionProvider>);
    await screen.findByText('signed-out'); // the page-load restore found no session
    await act(async () => screen.getByRole('button', { name: 'sign in' }).click());
    await fromOtherTab({ kind: 'signed-in', userId: 'u1' });
    expect(screen.getByText('Elena Rostova')).toBeInTheDocument();
    await fromOtherTab({ kind: 'signed-in', userId: 'u2' });
    expect(screen.getByText('signed-out')).toBeInTheDocument();
  });
});
