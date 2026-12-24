import { useEffect, useRef, useState } from 'react';
import type { Message } from '../chat-core/useChat';
import { fetchFile, formatSize } from './files';

// A file in the thread (B5): a chip with name and size. Images open a preview, PDFs download.
// The object URL is revoked when the preview closes or the download has started.

type Attachment = NonNullable<Message['attachment']>;

function Preview({ url, name, onClose }: { url: string; name: string; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    close.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-surface-dark/80 p-page-margin" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={name} className="flex max-h-full max-w-3xl flex-col gap-gutter-sm rounded bg-surface-card p-gutter-md" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-gutter-md">
          <p className="truncate font-label text-label-lg text-on-surface-strong">{name}</p>
          <button ref={close} type="button" onClick={onClose} className="min-h-[44px] rounded-full border border-outline px-gutter-md font-label text-label-lg text-on-surface-strong">
            Close
          </button>
        </div>
        <img src={url} alt={name} className="max-h-[75vh] object-contain" />
      </div>
    </div>
  );
}

export function AttachmentChip({ attachment, mine }: { attachment: Attachment; mine: boolean }) {
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isImage = attachment.mimeType !== 'application/pdf';

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const open = async () => {
    setBusy(true);
    setError(null);
    try {
      const blob = await fetchFile(attachment.id);
      const url = URL.createObjectURL(blob);
      if (isImage) {
        setPreview(url);
      } else {
        const a = document.createElement('a');
        a.href = url;
        a.download = attachment.fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not open the file. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-gutter-xs">
      <button
        type="button"
        onClick={() => void open()}
        disabled={busy}
        aria-label={`${isImage ? 'Preview' : 'Download'} ${attachment.fileName}, ${formatSize(attachment.sizeBytes)}`}
        className={`flex min-h-[44px] max-w-full items-center gap-gutter-sm rounded-sm border px-gutter-sm text-left ${
          mine ? 'border-on-primary/40' : 'border-outline'
        } disabled:opacity-60`}
      >
        <span aria-hidden="true" className="font-label text-label-sm">
          {isImage ? 'IMG' : 'PDF'}
        </span>
        <span className="min-w-0">
          <span className="block truncate font-label text-label-lg">{attachment.fileName}</span>
          <span className="block font-label text-label-sm opacity-80">
            {formatSize(attachment.sizeBytes)} · {busy ? 'Opening…' : isImage ? 'Preview' : 'Download'}
          </span>
        </span>
      </button>
      {error && (
        <p role="alert" className="mt-gutter-xs font-label text-label-sm">
          {error}
        </p>
      )}
      {preview && <Preview url={preview} name={attachment.fileName} onClose={() => setPreview(null)} />}
    </div>
  );
}
