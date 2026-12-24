import { BrandMark } from '../auth/AuthLayout';
import { Link } from '../../shared/ui/Link';

// web/landing (spec 06 section 3): static entry with links to login and register. Built from
// design/stitch/web/landing.html, keeping only claims the spec supports: no premium discount
// for steps (Rewards extend due dates instead, spec 03), no press logos or testimonials.
const PILLARS = [
  { value: '1:1', text: 'One dedicated agent assigned to you, never a random call-center queue.' },
  { value: '2 min', text: 'A transparent monthly estimate before you share any paperwork.' },
  { value: '24/7', text: 'An AI assistant answers quick questions and hands off to your agent.' },
  { value: 'Steps', text: 'Daily activity in the Rewards app can extend your premium due dates.' },
];

// The FAQ text is also the AI chatbot's first knowledge seed (spec 06, web/landing).
const FAQ = [
  { q: 'How quickly can I get an estimate?', a: 'You can build an estimate in about two minutes and send it to your assigned agent for approval.' },
  { q: 'Does the AI chatbot replace my agent?', a: 'No. The AI assistant answers general questions and can hand a summary to your agent whenever you want a person.' },
  { q: 'How do I file a claim?', a: 'Open Claims in your web or mobile account, follow the steps, and track every review step there.' },
  { q: 'What do Rewards change?', a: 'Your monthly Rewards level can extend premium due dates and changes when a claim payout is paid. It never changes the premium.' },
];

const primaryBtn = 'inline-flex min-h-[44px] items-center rounded-full bg-primary px-gutter-lg font-label text-label-lg text-on-primary transition-colors duration-state-change hover:bg-primary-hover';
const secondaryBtn = 'inline-flex min-h-[44px] items-center rounded-full border border-outline bg-surface-card px-gutter-lg font-label text-label-lg text-on-surface-strong hover:bg-surface';

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-surface font-body text-on-surface">
      <header className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-gutter-md px-page-margin py-gutter-md">
        <BrandMark light={false} />
        <nav aria-label="Main" className="flex items-center gap-gutter-sm">
          <a href="#how-it-works" className="hidden min-h-[44px] items-center px-gutter-sm font-label text-label-lg text-on-surface md:inline-flex">How it works</a>
          <a href="#faq" className="hidden min-h-[44px] items-center px-gutter-sm font-label text-label-lg text-on-surface md:inline-flex">FAQ</a>
          <Link href="/login" className={secondaryBtn}>Login</Link>
          <Link href="/register" className={primaryBtn}>Create an account</Link>
        </nav>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-page-margin py-section">
          <h1 className="max-w-3xl font-display text-display-md-mobile text-on-surface-strong md:text-display-lg">
            Life insurance, with a <span className="text-primary">real person</span> on your side.
          </h1>
          <p className="mt-gutter-md max-w-2xl font-body text-body-lg text-on-surface-muted">
            Get an honest estimate, chat directly with your dedicated agent, and let healthy daily habits work for you.
          </p>
          <div className="mt-gutter-xl flex flex-wrap gap-gutter-sm">
            <Link href="/register" className={primaryBtn}>Get started</Link>
            <Link href="/login" className={secondaryBtn}>I already have an account</Link>
          </div>
        </section>

        <section id="how-it-works" className="bg-surface-card py-section">
          <div className="mx-auto max-w-6xl px-page-margin">
            <h2 className="font-headline text-headline-lg-mobile text-on-surface-strong md:text-headline-lg">Built around real people, not fine print.</h2>
            <ul className="mt-gutter-xl grid gap-gutter-md sm:grid-cols-2 lg:grid-cols-4">
              {PILLARS.map((p) => (
                <li key={p.value} className="rounded border border-outline bg-surface p-gutter-lg">
                  <p className="font-display text-display-md-mobile text-primary">{p.value}</p>
                  <p className="mt-gutter-sm font-body text-body-md text-on-surface">{p.text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="faq" className="mx-auto max-w-3xl px-page-margin py-section">
          <h2 className="font-headline text-headline-lg-mobile text-on-surface-strong md:text-headline-lg">Questions, answered plainly.</h2>
          <div className="mt-gutter-lg divide-y divide-outline rounded border border-outline bg-surface-card">
            {FAQ.map((f) => (
              <details key={f.q} className="group p-gutter-md">
                <summary className="flex min-h-[44px] cursor-pointer items-center font-title text-title-md text-on-surface-strong">{f.q}</summary>
                <p className="mt-gutter-sm font-body text-body-md text-on-surface-muted">{f.a}</p>
              </details>
            ))}
          </div>
        </section>
      </main>

      <footer className="bg-surface-dark px-page-margin py-gutter-xl text-on-surface-dark">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-gutter-md">
          <span className="font-headline text-title-lg">Autonomy Insurance</span>
          <span className="font-body text-body-sm text-light-gray">Student project. Sample data only; payments, payouts and rewards are simulated.</span>
        </div>
      </footer>
    </div>
  );
}
