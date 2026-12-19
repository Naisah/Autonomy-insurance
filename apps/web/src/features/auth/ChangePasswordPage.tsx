import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../../shared/api/client';
import { navigate } from '../../shared/navigation';
import { useSession } from '../../shared/session/SessionContext';
import { ROLE_HOME } from '../../shared/session/roles';
import { useToast } from '../../shared/ui/Toast';
import { AuthLayout } from './AuthLayout';
import { Field, FormAlert, SubmitButton } from './fields';
import { isStrongPassword, PASSWORD_HINT } from './password';

// Staff with a temporary password change it before anything else (spec 02 A4, spec 06 login row).
export default function ChangePasswordPage() {
  const { state, setUser } = useSession();
  const toast = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (state.status === 'signed-out') {
    navigate('/login', { replace: true });
    return null;
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || state.status !== 'signed-in') return;
    if (!isStrongPassword(next)) return setErrors({ newPassword: PASSWORD_HINT });
    setBusy(true);
    setErrors({});
    setFailure(null);
    try {
      await api('post', '/auth/change-password', { body: { currentPassword: current, newPassword: next } });
      setUser({ ...state.user, mustChangePassword: false });
      toast('Password changed', 'success');
      navigate(ROLE_HOME[state.user.role], { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.status === 400) setErrors(err.fields);
      else setFailure("We couldn't change your password. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout title="Choose your own password." lead="Your account was created with a temporary password. Set a new one to continue.">
      <h2 className="font-headline text-headline-lg-mobile text-on-surface-strong md:text-headline-lg">Change your password</h2>
      {failure && <FormAlert title="Something went wrong" text={failure} />}
      <form onSubmit={submit} className="flex flex-col gap-gutter-md" noValidate>
        <Field label="Temporary password" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} error={errors.currentPassword} />
        <Field label="New password" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} error={errors.newPassword} hint={PASSWORD_HINT} />
        <SubmitButton busy={busy}>Save and continue</SubmitButton>
      </form>
    </AuthLayout>
  );
}
