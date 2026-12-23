import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../../shared/api/client';
import { navigate } from '../../shared/navigation';
import { useSession, type SessionUser } from '../../shared/session/SessionContext';
import { ROLE_HOME, roleForPath } from '../../shared/session/roles';
import { Link } from '../../shared/ui/Link';
import { AuthLayout } from './AuthLayout';
import { Field, FormAlert, SubmitButton } from './fields';
import { formatCountdown, nextPath } from './password';

type Failure = { kind: 'credentials' } | { kind: 'input'; title: string } | { kind: 'blocked'; until: number } | { kind: 'error'; message: string } | null;

export default function LoginPage() {
  const { signIn } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure>(null);
  const [now, setNow] = useState(() => Date.now());

  // Countdown for the 429 ACCOUNT_BLOCKED message (spec 06, web/client-login).
  useEffect(() => {
    if (failure?.kind !== 'blocked') return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [failure]);
  const secondsLeft = failure?.kind === 'blocked' ? Math.max(0, Math.ceil((failure.until - now) / 1000)) : 0;
  const blocked = failure?.kind === 'blocked' && secondsLeft > 0;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || blocked) return;
    // Catch an empty form or a mistyped email here, instead of calling it a wrong password.
    if (!email.trim() || !password) {
      setFailure({ kind: 'input', title: 'Enter your email and password' });
      return;
    }
    if (!/^\S+@\S+\.\S{2,}$/.test(email.trim())) {
      setFailure({ kind: 'input', title: 'Enter a valid email address' });
      return;
    }
    setBusy(true);
    setFailure(null);
    try {
      const result = (await api('post', '/auth/login', { body: { email: email.trim(), password, client: 'web' }, skipRefresh: true })) as unknown as {
        accessToken: string;
        user: SessionUser;
      };
      signIn(result);
      const roleHome = ROLE_HOME[result.user.role];
      const candidate = nextPath(window.location.search, roleHome);
      const targetOwner = roleForPath(candidate);
      const safeNext = targetOwner && targetOwner !== result.user.role ? roleHome : candidate;
      const home = result.user.mustChangePassword ? '/change-password' : safeNext;
      navigate(home, { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'ACCOUNT_BLOCKED') {
        setNow(Date.now());
        setFailure({ kind: 'blocked', until: Date.now() + (err.retryAfterSeconds ?? 300) * 1000 });
      } else if (err instanceof ApiError && (err.status === 401 || err.status === 400)) {
        setFailure({ kind: 'credentials' });
      } else {
        setFailure({ kind: 'error', message: "We couldn't reach the server. Check your connection and try again." });
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      title="Welcome back to your coverage."
      lead="Check your policy, message your assigned agent, or track your Rewards activity, on web and mobile."
    >
      <div>
        <h2 className="font-headline text-headline-lg-mobile text-on-surface-strong md:text-headline-lg">Sign in to Autonomy Insurance</h2>
        <p className="mt-1 font-body text-body-md text-on-surface-muted">
          New to Autonomy Insurance?{' '}
          <Link href="/register" className="font-title text-primary hover:underline">
            Create an account
          </Link>
        </p>
      </div>
      {failure?.kind === 'input' && <FormAlert title={failure.title} />}
      {failure?.kind === 'credentials' && <FormAlert title="Email or password is incorrect" text="Check both and try again." />}
      {blocked && (
        <FormAlert title="Too many failed attempts" text={`For your security, sign-in is paused. Try again in ${formatCountdown(secondsLeft)}.`} />
      )}
      {failure?.kind === 'error' && <FormAlert title="Something went wrong" text={failure.message} />}
      <form onSubmit={submit} className="flex flex-col gap-gutter-md" noValidate>
        <Field label="Email" type="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        <Field label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Enter your password" />
        <SubmitButton busy={busy}>{blocked ? `Try again in ${formatCountdown(secondsLeft)}` : 'Sign in'}</SubmitButton>
      </form>
    </AuthLayout>
  );
}
