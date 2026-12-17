import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../../shared/api/client';
import { navigate } from '../../shared/navigation';
import { useSession, type SessionUser } from '../../shared/session/SessionContext';
import { Link } from '../../shared/ui/Link';
import { useToast } from '../../shared/ui/Toast';
import { AuthLayout } from './AuthLayout';
import { Field, FormAlert, SubmitButton } from './fields';
import { isStrongPassword, PASSWORD_HINT } from './password';

type Errors = Partial<Record<'fullName' | 'email' | 'password' | 'acceptTerms', string>>;

export default function RegisterPage() {
  const { signIn } = useSession();
  const toast = useToast();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function validate(): Errors {
    const e: Errors = {};
    if (fullName.trim().length < 2) e.fullName = 'Enter your full name';
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) e.email = 'Enter a valid email address';
    if (!isStrongPassword(password)) e.password = PASSWORD_HINT;
    if (!acceptTerms) e.acceptTerms = 'You must agree to the terms';
    return e;
  }

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    if (busy) return;
    const e = validate();
    setErrors(e);
    setFailure(null);
    if (Object.keys(e).length > 0) return;
    setBusy(true);
    try {
      const result = (await api('post', '/auth/register', {
        body: { fullName: fullName.trim(), email: email.trim(), password, acceptTerms: true, client: 'web' },
        skipRefresh: true,
      })) as unknown as { accessToken: string; user: SessionUser };
      signIn(result);
      toast(result.user.agentStatus === 'Waiting' ? "Account created. You're waiting for an agent." : 'Account created. Welcome!', 'success');
      navigate('/client', { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) setErrors({ email: 'An account with this email already exists' });
      else if (err instanceof ApiError && err.status === 400) setErrors(err.fields as Errors);
      else setFailure("We couldn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout title="Coverage that talks back." lead="Create your account to get an agent, build an estimate and file claims, on web and mobile.">
      <div>
        <h2 className="font-headline text-headline-lg-mobile text-on-surface-strong md:text-headline-lg">Create your account</h2>
        <p className="mt-1 font-body text-body-md text-on-surface-muted">
          Already have an Autonomy Insurance account?{' '}
          <Link href="/login" className="font-title text-primary hover:underline">
            Sign in
          </Link>
        </p>
      </div>
      {failure && <FormAlert title="Something went wrong" text={failure} />}
      <form onSubmit={submit} className="flex flex-col gap-gutter-md" noValidate>
        <Field label="Full name" autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} error={errors.fullName} placeholder="Elena Rostova" />
        <Field label="Email" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} placeholder="you@example.com" />
        <Field
          label="Create password"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
          hint={PASSWORD_HINT}
        />
        <div className="flex flex-col gap-gutter-xs">
          <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-gutter-sm">
            <input type="checkbox" checked={acceptTerms} onChange={(e) => setAcceptTerms(e.target.checked)} className="h-5 w-5 rounded-sm border-outline text-primary focus:ring-primary" />
            <span className="font-body text-body-sm text-on-surface">I agree to Autonomy Insurance's Terms and Chat Privacy Policy.</span>
          </label>
          {errors.acceptTerms && <span className="font-body text-body-sm text-error">{errors.acceptTerms}</span>}
        </div>
        <SubmitButton busy={busy}>Create my account</SubmitButton>
      </form>
    </AuthLayout>
  );
}
