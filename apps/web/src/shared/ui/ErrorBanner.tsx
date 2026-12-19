// Inline error with Retry (spec 06 section 2, "Error"). Keeps prior data visible: render it
// above the content, not instead of it.
export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex items-center justify-between gap-gutter-md rounded-sm border border-error bg-primary-container px-gutter-md py-gutter-sm font-body text-body-sm text-on-primary-container">
      <span>{message}</span>
      {onRetry && (
        <button type="button" onClick={onRetry} className="min-h-[44px] rounded-full px-gutter-md font-label text-label-lg text-primary hover:bg-surface-card">
          Retry
        </button>
      )}
    </div>
  );
}
