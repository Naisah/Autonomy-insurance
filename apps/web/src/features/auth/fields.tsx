import { useId, useState, type InputHTMLAttributes } from 'react';

// Input field from the Stitch auth screens: label, rounded input, inline error.
export function Field({ label, error, hint, ...input }: InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string; hint?: string }) {
  const id = useId();
  const msgId = `${id}-msg`;
  const [reveal, setReveal] = useState(false);
  const isPassword = input.type === 'password';
  return (
    <div className="flex w-full flex-col gap-gutter-xs">
      <label htmlFor={id} className="font-label text-label-lg text-on-surface-strong">
        {label}
      </label>
      <div className="relative flex items-center">
        <input
          id={id}
          {...input}
          type={isPassword && reveal ? 'text' : input.type}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? msgId : undefined}
          className={`min-h-[44px] w-full rounded-full border bg-surface px-gutter-md py-3 font-body text-body-md text-on-surface-strong placeholder:text-on-surface-muted focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
            error ? 'border-error' : 'border-outline'
          } ${isPassword ? 'pr-24' : ''}`}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setReveal((r) => !r)}
            aria-label={reveal ? 'Hide password' : 'Show password'}
            className="absolute right-2 min-h-[36px] rounded-full px-gutter-sm font-label text-label-sm text-on-surface-muted hover:text-on-surface-strong"
          >
            {reveal ? 'Hide' : 'Show'}
          </button>
        )}
      </div>
      {(error || hint) && (
        <span id={msgId} className={`font-body text-body-sm ${error ? 'text-error' : 'text-on-surface-muted'}`}>
          {error ?? hint}
        </span>
      )}
    </div>
  );
}

export function SubmitButton({ busy, children }: { busy: boolean; children: string }) {
  return (
    <button
      type="submit"
      disabled={busy}
      aria-busy={busy || undefined}
      className="min-h-[44px] w-full rounded-full bg-primary px-gutter-lg py-3 font-label text-label-lg text-on-primary transition-colors duration-state-change hover:bg-primary-hover disabled:opacity-60"
    >
      {busy ? 'Please wait…' : children}
    </button>
  );
}

export function FormAlert({ title, text }: { title: string; text?: string }) {
  return (
    <div role="alert" className="flex flex-col gap-0.5 rounded-lg border border-error bg-primary-container p-gutter-md">
      <span className="font-title text-title-md text-on-primary-container">{title}</span>
      {text && <span className="font-body text-body-sm text-on-primary-container">{text}</span>}
    </div>
  );
}
