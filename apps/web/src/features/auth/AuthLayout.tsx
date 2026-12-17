import type { ReactNode } from 'react';
import { Link } from '../../shared/ui/Link';

// Split layout from design/stitch/web/client-login.html and client-register.html: a dark brand
// panel with the pixel mosaic on the left, the form card on the right.
const MOSAIC = [
  'bg-mapua-red', 'bg-mapua-gold', 'bg-pure-white opacity-80', 'bg-mapua-red opacity-60', 'bg-mapua-gold', 'bg-pure-white',
  'bg-transparent', 'bg-pure-white opacity-40', 'bg-mapua-red', 'bg-mapua-gold opacity-80', 'bg-light-gray opacity-50', 'bg-mapua-red',
  'bg-transparent', 'bg-transparent', 'bg-mapua-gold opacity-50', 'bg-pure-white opacity-60', 'bg-mapua-red opacity-70', 'bg-mapua-gold opacity-90',
];
const MARK = ['bg-mapua-red', 'bg-mapua-gold', 'bg-mapua-red', 'bg-mapua-gold', 'bg-pure-white', 'bg-light-gray', 'bg-mapua-red', 'bg-light-gray', 'bg-mapua-gold'];

export function BrandMark({ light = true }: { light?: boolean }) {
  return (
    <span className="flex items-center gap-gutter-sm">
      <span className="grid grid-cols-3 gap-0.5 rounded-sm bg-surface-card p-1" aria-hidden="true">
        {MARK.map((c, i) => (
          <span key={i} className={`h-2.5 w-2.5 ${c}`} />
        ))}
      </span>
      <span className={`font-headline text-headline-md tracking-tight ${light ? 'text-pure-white' : 'text-on-surface-strong'}`}>Autonomy Insurance</span>
    </span>
  );
}

export function AuthLayout({ title, lead, children }: { title: string; lead: string; children: ReactNode }) {
  return (
    <div className="grid min-h-screen grid-cols-1 bg-surface font-body text-on-surface lg:grid-cols-12">
      <aside className="relative flex flex-col justify-between gap-gutter-xl overflow-hidden bg-surface-dark p-gutter-xl text-on-surface-dark md:p-12 lg:col-span-5">
        <div className="pointer-events-none absolute right-8 top-8 grid grid-cols-6 gap-2 opacity-85" aria-hidden="true">
          {MOSAIC.map((c, i) => (
            <span key={i} className={`h-5 w-5 ${c}`} />
          ))}
        </div>
        <Link href="/" className="relative z-10 self-start">
          <BrandMark />
        </Link>
        <div className="relative z-10 my-auto flex flex-col gap-gutter-md py-gutter-xl">
          <h1 className="font-display text-display-md-mobile text-pure-white md:text-display-md">{title}</h1>
          <p className="max-w-md font-body text-body-lg text-light-gray">{lead}</p>
        </div>
        <p className="relative z-10 font-body text-body-sm text-light-gray">Sample data only. Payments and payouts are simulated in this demo.</p>
      </aside>
      <main className="flex items-center justify-center p-gutter-lg md:p-16 lg:col-span-7">
        <div className="flex w-full max-w-md flex-col gap-gutter-lg rounded-xl border border-outline bg-surface-card p-gutter-xl">{children}</div>
      </main>
    </div>
  );
}
