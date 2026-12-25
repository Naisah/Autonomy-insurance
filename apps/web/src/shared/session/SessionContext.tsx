import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, onSessionExpired, refreshSession, setAccessToken } from '../api/client';
import { navigate } from '../navigation';
import type { Role } from './roles';

// Contract User (GET /auth/me), the fields the shell needs.
export interface SessionUser {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  status: 'Active' | 'Deactivated';
  mustChangePassword?: boolean;
  agentStatus?: 'Assigned' | 'Waiting';
  availability?: 'Available' | 'Away' | null;
}

export type SessionState =
  | { status: 'loading' }
  | { status: 'signed-out' }
  | { status: 'signed-in'; user: SessionUser }
  | { status: 'expired' };

interface SessionApi {
  state: SessionState;
  // Called by the login and register screens with the AuthResult from auth.
  signIn(result: { accessToken: string; user: SessionUser }): void;
  signOut(): Promise<void>;
  setUser(user: SessionUser): void;
}

const Ctx = createContext<SessionApi | null>(null);

// One restore per page load, even when React mounts the provider twice (StrictMode).
// Resolves to the user, null when there is no session, or undefined when /auth/me failed.
let restoring: Promise<SessionUser | null | undefined> | null = null;
function restoreOnce(): Promise<SessionUser | null | undefined> {
  restoring ??= (async () => {
    if (!(await refreshSession())) return null;
    try {
      return (await api('get', '/auth/me')) as unknown as SessionUser;
    } catch {
      return undefined;
    }
  })();
  return restoring;
}

// Other tabs of the same browser share the refresh cookie but each keeps its own access token.
// Signing out in one tab left the others working (a claim could still be filed) until that token
// ran out, and signing in as someone else left them showing the first person. Tabs now tell each
// other, and the rest go to the sign-in page.
type TabMessage = ({ kind: 'signed-out' } | { kind: 'signed-in'; userId: string }) & { tab: string };
const CHANNEL = 'autonomy-session';
// A tab hears its own messages on its listening channel, so each message says which tab sent it.
const THIS_TAB = Math.random().toString(36).slice(2);
function tellOtherTabs(message: { kind: 'signed-out' } | { kind: 'signed-in'; userId: string }): void {
  if (typeof BroadcastChannel === 'undefined') return;
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage({ ...message, tab: THIS_TAB });
  channel.close();
}

// For tests: forget the restore of the previous page load.
export function resetSessionRestore(): void {
  restoring = null;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: 'loading' });
  const current = useRef(state);
  current.current = state;

  // On load: the refresh cookie may still be valid, so try one refresh and load the user.
  useEffect(() => {
    let cancelled = false;
    void restoreOnce().then((user) => {
      if (cancelled || user === undefined) return; // undefined: a 401 raised the expired event
      setState(user ? { status: 'signed-in', user } : { status: 'signed-out' });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(
    () =>
      onSessionExpired(() =>
        setState((s) => (s.status === 'signed-in' || s.status === 'loading' ? { status: 'expired' } : s)),
      ),
    [],
  );

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = (e: MessageEvent<TabMessage>) => {
      if (e.data.tab === THIS_TAB) return;
      const s = current.current;
      const sameUser = e.data.kind === 'signed-in' && s.status === 'signed-in' && s.user.id === e.data.userId;
      if (sameUser || s.status === 'signed-out') return;
      setAccessToken(null);
      setState({ status: 'signed-out' });
      navigate('/login', { replace: true });
    };
    return () => channel.close();
  }, []);

  const signIn = useCallback((result: { accessToken: string; user: SessionUser }) => {
    setAccessToken(result.accessToken);
    setState({ status: 'signed-in', user: result.user });
    tellOtherTabs({ kind: 'signed-in', userId: result.user.id });
  }, []);

  const signOut = useCallback(async () => {
    try {
      await api('post', '/auth/logout', { skipRefresh: true });
    } catch {
      // Signing out locally is enough when the server call fails.
    }
    setAccessToken(null);
    setState({ status: 'signed-out' });
    tellOtherTabs({ kind: 'signed-out' });
    navigate('/login', { replace: true });
  }, []);

  const setUser = useCallback((user: SessionUser) => setState({ status: 'signed-in', user }), []);

  const value = useMemo(() => ({ state, signIn, signOut, setUser }), [state, signIn, signOut, setUser]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): SessionApi {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession must be used inside SessionProvider');
  return v;
}
