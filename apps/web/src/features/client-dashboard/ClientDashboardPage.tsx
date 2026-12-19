import { useCallback, useEffect, useState } from 'react';
import type { components } from '../../../../../packages/contracts/generated/ts/api';
import { api, ApiError } from '../../shared/api/client';
import { Link } from '../../shared/ui/Link';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';

// web/client-dashboard (T062, story F4, spec 06). First screen after login: policy summary,
// assigned agent with a Chat action, unread messages, latest estimates and open claims. The
// shell already shows the waiting banner, so the agent card here carries the waiting state.

export type ClientDashboard = components['schemas']['ClientDashboard'];
type Policy = components['schemas']['PolicyClient'];
type Estimate = components['schemas']['Estimate'];
type Claim = components['schemas']['ClaimClient'];

const peso = (v: string | number) => `₱${Number(v).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const ESTIMATE_LABEL: Record<string, string> = { Draft: 'Draft', Sent: 'Sent', ChangesRequested: 'Changes requested', Approved: 'Approved' };
const CLAIM_LABEL: Record<string, string> = { Draft: 'Draft', Submitted: 'Submitted', UnderReview: 'Under review', NeedsInfo: 'Needs info', Approved: 'Approved', Paid: 'Paid', Rejected: 'Rejected' };

function Card({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="rounded bg-surface-card p-gutter-lg shadow-sm">
      <div className="flex items-center justify-between gap-gutter-md">
        <h2 className="font-title text-title-lg text-on-surface-strong">{title}</h2>
        {action}
      </div>
      <div className="mt-gutter-md">{children}</div>
    </section>
  );
}

const Chip = ({ text }: { text: string }) => (
  <span className="rounded-full bg-secondary-container px-gutter-sm py-gutter-xs font-label text-label-sm text-on-secondary-container">{text}</span>
);

const Empty = ({ text, to, label }: { text: string; to?: string; label?: string }) => (
  <p className="font-body text-body-sm text-on-surface-muted">
    {text}{' '}
    {to && label && (
      <Link href={to} className="font-label text-label-lg text-primary hover:underline">
        {label}
      </Link>
    )}
  </p>
);

function AgentCard({ d }: { d: ClientDashboard }) {
  if (d.agentStatus === 'Waiting' || !d.agent) {
    return (
      <Card title="Your agent">
        <p className="font-body text-body-md text-on-surface-strong">You're waiting for an agent</p>
        <p className="mt-gutter-xs font-body text-body-sm text-on-surface-muted">We'll assign one as soon as an agent is available. The AI assistant and estimates still work.</p>
      </Card>
    );
  }
  return (
    <Card
      title="Your agent"
      action={
        <Link href="/client/chat" className="min-h-[44px] rounded-full bg-primary px-gutter-md py-gutter-sm font-label text-label-lg text-on-primary hover:bg-primary-hover">
          Chat
        </Link>
      }
    >
      <p className="font-title text-title-md text-on-surface-strong">{d.agent.fullName}</p>
      <p className="font-body text-body-sm text-on-surface-muted">{d.agent.availability === 'Available' ? 'Available' : 'Away, replies may take longer'}</p>
      <p className="mt-gutter-sm font-body text-body-sm text-on-surface" data-testid="unread">
        {d.unreadMessages === 0 ? 'No unread messages' : `${d.unreadMessages} unread ${d.unreadMessages === 1 ? 'message' : 'messages'}`}
      </p>
    </Card>
  );
}

function PolicyCard({ policies }: { policies: Policy[] }) {
  const active = policies.find((p) => p.status === 'Active') ?? policies[0];
  return (
    <Card title="Your policy">
      {active ? (
        <div>
          <p className="font-mono text-mono-md text-on-surface-muted">{active.policyNumber}</p>
          <p className="font-title text-title-md text-on-surface-strong">{active.productName}</p>
          <p className="font-body text-body-sm text-on-surface">
            {peso(active.coverageAmount)} coverage, {peso(active.monthlyPremium)} a month
          </p>
        </div>
      ) : (
        <Empty text="You don't have a policy yet." to="/client/estimate" label="Get an estimate" />
      )}
    </Card>
  );
}

function EstimatesCard({ estimates }: { estimates: Estimate[] }) {
  return (
    <Card title="Latest estimates">
      {estimates.length ? (
        <ul className="space-y-gutter-sm">
          {estimates.slice(0, 3).map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-gutter-md font-body text-body-sm">
              <span>
                {peso(e.coverageAmount)} for {e.termYears} years, {peso(e.monthlyPremium)} a month
              </span>
              <Chip text={ESTIMATE_LABEL[e.status] ?? e.status} />
            </li>
          ))}
        </ul>
      ) : (
        <Empty text="No estimates yet." to="/client/estimate" label="Start an estimate" />
      )}
    </Card>
  );
}

function ClaimsCard({ claims }: { claims: Claim[] }) {
  return (
    <Card title="Open claims">
      {claims.length ? (
        <ul className="space-y-gutter-sm">
          {claims.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-gutter-md font-body text-body-sm">
              <span>
                {c.claimNumber ?? 'Draft claim'} on {c.policyNumber}
              </span>
              <Chip text={CLAIM_LABEL[c.status] ?? c.status} />
            </li>
          ))}
        </ul>
      ) : (
        <Empty text="No open claims." />
      )}
    </Card>
  );
}

export default function ClientDashboardPage() {
  const [data, setData] = useState<ClientDashboard | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setData((await api('get', '/dashboard')) as ClientDashboard);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-gutter-lg py-gutter-lg">
      <h1 className="font-headline text-headline-md text-on-surface-strong">Home</h1>
      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {!data && !error && <Skeleton lines={6} />}
      {data && (
        <div className="grid gap-gutter-lg md:grid-cols-2">
          <AgentCard d={data} />
          <PolicyCard policies={data.policies} />
          <EstimatesCard estimates={data.draftEstimates} />
          <ClaimsCard claims={data.openClaims} />
        </div>
      )}
    </div>
  );
}
