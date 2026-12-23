import { useRef, useState, type ChangeEvent } from 'react';
import type { Message } from '../chat-core/useChat';
import { ACCEPT, checkFile, NOTE, uploadFile, UploadError } from './files';

// Attach a file in the composer (B5): JPEG, PNG or PDF up to 5 MB, checked before upload,
// then sent with progress. The draft text, if any, goes as the caption.

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `f-${Date.now()}-${Math.random().toString(36).slice(2)}`;

export interface AttachButtonProps {
  conversationId: string;
  disabled: boolean;
  /** The caption to send with the file; cleared by the caller on success. */
  caption: () => string;
  onSent: (m: Message) => void;
}

export function AttachButton({ conversationId, disabled, caption, onSent }: AttachButtonProps) {
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reason = checkFile(file);
    setError(reason);
    if (reason) return;
    setProgress(0);
    try {
      const text = caption().trim().slice(0, 2000);
      const m = await uploadFile({ conversationId, file, clientMessageId: newId(), caption: text, onProgress: setProgress });
      onSent(m);
    } catch (err) {
      setError(err instanceof UploadError ? err.message : 'The file was not sent. Try again.');
    } finally {
      setProgress(null);
    }
  };

  const busy = progress !== null;
  return (
    <>
      <input ref={input} type="file" accept={ACCEPT} className="sr-only" tabIndex={-1} aria-hidden="true" data-testid="attach-input" onChange={(e) => void pick(e)} />
      <button
        type="button"
        disabled={disabled || busy}
        onClick={() => input.current?.click()}
        className="min-h-[44px] rounded-full border border-outline px-gutter-md font-label text-label-lg text-on-surface-strong disabled:opacity-50"
      >
        Attach
      </button>
      <div className="order-last basis-full px-gutter-sm">
        {busy && (
          <p role="status" className="font-label text-label-sm text-on-surface-muted">
            Uploading… {Math.round((progress ?? 0) * 100)}%
            <progress className="ml-gutter-sm h-1 align-middle" max={1} value={progress ?? 0} aria-label="Upload progress" />
          </p>
        )}
        {error && (
          <p role="alert" className="font-label text-label-sm text-error">
            {error}
          </p>
        )}
        {!disabled && <p className="font-label text-label-sm text-on-surface-muted">JPEG, PNG or PDF up to 5 MB. {NOTE}</p>}
      </div>
    </>
  );
}
