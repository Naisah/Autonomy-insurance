// Sample component using tokens only (T009): card, headline, body text and a primary button.
export function TokenSample() {
  return (
    <section className="rounded border border-outline bg-surface-card p-gutter-lg">
      <h2 className="font-headline text-headline-md text-on-surface-strong">Autonomy Insurance</h2>
      <p className="mt-gutter-sm font-body text-body-md text-on-surface-muted">Design tokens sample</p>
      <button
        type="button"
        className="mt-gutter-md rounded-full bg-primary px-gutter-lg py-gutter-md font-label text-label-lg text-on-primary transition-colors duration-state-change ease-state-change hover:bg-primary-hover"
      >
        Continue
      </button>
    </section>
  );
}
