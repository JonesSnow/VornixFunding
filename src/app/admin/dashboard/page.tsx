import Link from 'next/link';
import { ArrowRight, Database, ShieldAlert, ShieldCheck } from 'lucide-react';
import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import { authOptions } from '@/lib/auth';
import { getPrisma, isMockModeEnabled } from '@/lib/prisma';
import { findCheckoutEligibleAccounts } from '@/lib/accounts/sale-eligibility';
import { isEmailDeliveryConfigured } from '@/lib/email/mailer';
import { getDirectWalletAddress } from '@/lib/payments/wallet-chain';
import { SETTLED_PAYMENT_PROVIDERS } from '@/lib/payments/sale-availability';
import { Eyebrow } from '@/components/design/editorial';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

type DashboardData = {
  users: number;
  activeEvaluations: number;
  pendingEvaluations: number;
  failedEvaluations: number;
  paidOrdersAwaitingStock: number;
  saleReadyAccounts: number;
  assignedAccounts: number;
  pendingVerificationAccounts: number;
  unhealthyAccounts: number;
  monitoringAttention: number;
  monitoringAgentStatus: string;
  emailDeliveryConfigured: boolean;
  paymentProviderConfigured: boolean;
  activeAccountEvaluations: number;
  riskReadyEvaluations: number;
  unresolvedViolations: number;
  recentSnapshots: number;
};

async function loadDashboard(): Promise<{ data: DashboardData | null; available: boolean }> {
  const prisma = getPrisma();
  if (!prisma || isMockModeEnabled()) return { data: null, available: false };

  try {
    const now = new Date();
    const fiveMinutesAgo = new Date(now.getTime() - 5 * 60 * 1000);
    const todayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const [users, activeEvaluations, pendingEvaluations, failedEvaluations, paidOrdersAwaitingStock, saleReadyAccounts, assignedAccounts, pendingVerificationAccounts, unhealthyAccounts, unresolvedViolations, recentSnapshots, assignedFeeds, latestAgent] = await Promise.all([
      prisma.user.count(),
      prisma.evaluation.count({ where: { status: 'ACTIVE' } }),
      prisma.evaluation.count({ where: { status: 'PENDING' } }),
      prisma.evaluation.count({ where: { status: 'FAILED' } }),
      prisma.order.count({ where: { status: 'PAID', payments: { some: { provider: { in: SETTLED_PAYMENT_PROVIDERS }, status: 'COMPLETED' } } } }),
      findCheckoutEligibleAccounts(prisma, {}, now),
      prisma.mT5Account.count({ where: { status: 'ASSIGNED' } }),
      prisma.mT5Account.count({ where: { status: 'PENDING_VERIFICATION' } }),
      prisma.mT5Account.count({ where: { status: { in: ['UNHEALTHY', 'SUSPENDED'] } } }),
      prisma.violation.count({ where: { resolved: false } }),
      prisma.accountSnapshot.count({ where: { timestamp: { gte: fiveMinutesAgo } } }),
      prisma.mT5Account.findMany({
        where: { status: 'ASSIGNED' },
        select: {
          monitoringStatus: true,
          accountSnapshots: { orderBy: { timestamp: 'desc' }, take: 1, select: { id: true, timestamp: true, terminalConnected: true } },
          evaluations: { where: { status: 'ACTIVE' }, take: 1, select: {
            id: true,
            dailyRiskBaselines: { where: { tradingDate: todayUtc }, take: 1, select: { id: true } },
            riskCalculations: { orderBy: { calculatedAt: 'desc' }, take: 1, select: { snapshotId: true, status: true } },
          } },
        },
      }),
      prisma.monitoringAgent.findFirst({
        orderBy: { lastHeartbeat: 'desc' },
        select: { status: true, lastHeartbeat: true },
      }),
    ]);
    const hasFreshConnectedFeed = (account: (typeof assignedFeeds)[number]) =>
      ['HEALTHY', 'CONNECTED', 'SYNCHRONIZING'].includes(getEffectiveMonitoringStatus(account.monitoringStatus, account.accountSnapshots[0]?.timestamp, now)) &&
      account.accountSnapshots[0]?.terminalConnected === true;
    const monitoringAttention = assignedFeeds.filter((account) => !hasFreshConnectedFeed(account)).length;
    const activeAccountEvaluations = assignedFeeds.filter((account) => account.evaluations.length > 0).length;
    const riskReadyEvaluations = assignedFeeds.filter((account) => {
      const evaluation = account.evaluations[0];
      const snapshot = account.accountSnapshots[0];
      if (!evaluation || !snapshot || !hasFreshConnectedFeed(account)) return false;
      const calculation = evaluation.riskCalculations[0];
      return Boolean(
        (calculation && calculation.snapshotId === snapshot.id && ['WITHIN_LIMITS', 'WARNING', 'BREACHED'].includes(calculation.status)) ||
        (!calculation && evaluation.dailyRiskBaselines.length > 0),
      );
    }).length;
    const monitoringAgentStatus = latestAgent
      ? getEffectiveMonitoringStatus(latestAgent.status, latestAgent.lastHeartbeat, now)
      : 'OFFLINE';
    return { data: {
      users, activeEvaluations, pendingEvaluations, failedEvaluations, paidOrdersAwaitingStock,
      saleReadyAccounts: saleReadyAccounts.length, assignedAccounts, pendingVerificationAccounts,
      unhealthyAccounts, monitoringAttention, monitoringAgentStatus,
      emailDeliveryConfigured: isEmailDeliveryConfigured(),
      paymentProviderConfigured: Boolean(getDirectWalletAddress()),
      activeAccountEvaluations, riskReadyEvaluations, unresolvedViolations, recentSnapshots,
    }, available: true };
  } catch {
    return { data: null, available: false };
  }
}

import { getEffectiveMonitoringStatus } from '@/lib/monitoring/freshness';

const metricGroups: Array<{ title: string; items: Array<{ key: keyof DashboardData; label: string; note: string }> }> = [
  { title: 'People, orders and evaluations', items: [
    { key: 'users', label: 'Registered users', note: 'Accounts in VORNIX' },
    { key: 'paidOrdersAwaitingStock', label: 'Confirmed orders awaiting stock', note: 'Paid or complimentary orders needing a matching demo account' },
    { key: 'activeEvaluations', label: 'Active evaluations', note: 'Currently in progress' },
    { key: 'pendingEvaluations', label: 'Awaiting allocation', note: 'Waiting for compatible demo stock' },
    { key: 'failedEvaluations', label: 'Failed evaluations', note: 'Recorded final outcomes' },
  ] },
  { title: 'Trading account operations', items: [
    { key: 'saleReadyAccounts', label: 'Sale-ready accounts', note: 'Verified stock matching a published offer' },
    { key: 'assignedAccounts', label: 'Assigned accounts', note: 'Connected to a trader' },
    { key: 'pendingVerificationAccounts', label: 'Awaiting MT5 verification', note: 'Not assignable yet' },
    { key: 'unhealthyAccounts', label: 'Unhealthy or suspended stock', note: 'Unavailable for assignment' },
    { key: 'monitoringAttention', label: 'Assigned feeds needing attention', note: 'Stale, disconnected or reporting errors' },
    { key: 'recentSnapshots', label: 'Recent snapshots', note: 'Received in the last five minutes' },
  ] },
  { title: 'Risk and review', items: [
    { key: 'riskReadyEvaluations', label: 'Evaluations with a current risk check', note: 'Fresh MT5 report and usable rules' },
    { key: 'unresolvedViolations', label: 'Open risk reviews', note: 'Require an administrator' },
  ] },
];

type ReadinessItem = { label: string; status: string; ready: boolean; detail: string; href?: string; action?: string };

export default async function AdminDashboard() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect('/public/login');
  if (!['ADMIN', 'SUPER_ADMIN'].includes(session.user.role ?? '')) redirect('/unauthorized');
  const { data, available } = await loadDashboard();
  const riskReady = Boolean(data && data.activeAccountEvaluations > 0 && data.riskReadyEvaluations === data.activeAccountEvaluations);
  const riskNotice = data?.assignedAccounts === 0
    ? {
        title: 'Risk checks await an assigned MT5 account',
        description: 'No demo account is assigned to a trader yet. Risk checks begin after a verified account is assigned and fresh, connected snapshots arrive. A missing or stale feed is never recorded as a breach.',
      }
    : data && data.activeAccountEvaluations === 0
      ? {
          title: 'No assigned account is in an active evaluation',
          description: 'Automated risk calculations begin when an assigned account enters an active evaluation and produces a fresh, connected MT5 snapshot. Missing or stale monitoring data is never a breach.',
        }
      : data && data.riskReadyEvaluations < data.activeAccountEvaluations
        ? {
            title: 'Some active evaluations need a current risk assessment',
            description: `${data.riskReadyEvaluations} of ${data.activeAccountEvaluations} assigned active evaluations have a fresh MT5 report with usable risk rules. Review the remaining account feeds and rule calculation details; missing or stale data is never a breach.`,
          }
      : {
          title: 'Risk rules have current assessments for all active evaluations',
          description: 'Fresh connected snapshots are checked against configured loss and open-position risk limits, and verified data can advance evaluation stages. A verified limit breach is recorded and can automatically fail the evaluation; prohibited-conduct findings require evidence and admin review. Missing or stale monitoring data is never a breach.',
        };
  const agentReady = Boolean(data && ['HEALTHY', 'CONNECTED', 'SYNCHRONIZING'].includes(data.monitoringAgentStatus));
  const readinessItems: ReadinessItem[] = data ? [
    {
      label: 'Account inventory',
      status: data.paidOrdersAwaitingStock === 0 && data.saleReadyAccounts > 0 ? 'Ready' : 'Action required',
      ready: data.paidOrdersAwaitingStock === 0 && data.saleReadyAccounts > 0,
      detail: data.paidOrdersAwaitingStock > 0
        ? `${data.paidOrdersAwaitingStock} confirmed order${data.paidOrdersAwaitingStock === 1 ? '' : 's'} waiting for matching verified stock. Add and verify inventory promptly.`
        : data.saleReadyAccounts > 0
        ? `${data.saleReadyAccounts} account${data.saleReadyAccounts === 1 ? '' : 's'} can be assigned after order confirmation.`
        : data.pendingVerificationAccounts > 0
          ? `Verify the ${data.pendingVerificationAccounts} pending stock record${data.pendingVerificationAccounts === 1 ? '' : 's'} in MT5 Inventory. Confirmed orders can wait for matching stock.`
          : 'No sale-ready account. Confirmed orders can wait for matching stock; add it in MT5 Inventory.',
      href: '/admin/accounts',
      action: 'Open inventory',
    },
    {
      label: 'Local MT5 agent',
      status: agentReady ? 'Reporting' : data.monitoringAgentStatus === 'STALE' ? 'Stale' : 'Action required',
      ready: agentReady,
      detail: agentReady
        ? 'The local Windows agent has a recent heartbeat.'
        : data.monitoringAgentStatus === 'STALE'
          ? 'The last agent heartbeat is stale. Restart the agent and review Monitoring.'
          : data.monitoringAgentStatus === 'ERROR'
            ? 'The agent reported an error. Review Monitoring before relying on account checks.'
            : 'No monitoring agent heartbeat. Start the local Windows agent before verifying stock.',
      href: '/admin/monitoring',
      action: 'Open monitoring',
    },
    {
      label: 'Crypto checkout',
      status: data.paymentProviderConfigured ? 'Test required' : 'Not configured',
      ready: false,
      detail: data.paymentProviderConfigured
        ? 'A public receiving address is present. Confirm a real stablecoin transfer, network confirmations and paid-order reconciliation before accepting customer funds.'
        : 'Add DIRECT_WALLET_ADDRESS to .env.local. Use a public EVM receiving address only; never a seed phrase or private key.',
      action: 'Review payment setup',
    },
    {
      label: 'Customer email',
      status: data.emailDeliveryConfigured ? 'Configured' : 'Not configured',
      ready: data.emailDeliveryConfigured,
      detail: data.emailDeliveryConfigured
        ? 'SMTP settings are present. Check Email delivery for failed sends and confirm a real customer notice.'
        : 'Gmail delivery is not configured. Messages remain queued until SMTP settings are added.',
      href: '/admin/email',
      action: 'Open email queue',
    },
  ] : [];

  return (
    <div className="mx-auto max-w-7xl space-y-8 py-5 sm:py-8">
      <header className="flex flex-col gap-5 border-b border-vornix-border pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Eyebrow className="mb-3">VORNIX · Operations</Eyebrow>
          <h1 className="font-display text-4xl font-semibold tracking-tight sm:text-5xl">Operations overview</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-vornix-text-secondary">Orders, account inventory, monitoring and risk review.</p>
        </div>
        <div className={`inline-flex min-h-10 items-center gap-2 self-start rounded border px-3 text-xs font-semibold sm:self-auto ${available ? 'border-vornix-success/30 bg-vornix-success/5 text-vornix-success' : 'border-vornix-error/30 bg-vornix-error/5 text-vornix-error'}`}>
          {available ? <Database className="h-4 w-4 text-vornix-success" aria-hidden="true" /> : <Database className="h-4 w-4 text-vornix-error" aria-hidden="true" />}
          <span className={available ? 'text-vornix-success' : 'text-vornix-error'}>{available ? 'Database connected' : 'Database unavailable'}</span>
        </div>
      </header>

      <div className="text-xs text-vornix-text-tertiary">Signed in as {session?.user?.name || 'administrator'}</div>

      {data && <section className={`flex flex-col gap-4 border-y px-6 py-6 sm:flex-row sm:items-start ${riskReady ? 'border-vornix-success/40 bg-vornix-success/5' : 'border-vornix-warning/40 bg-vornix-warning/5'}`} role="status">
        {riskReady ? <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-vornix-success" aria-hidden="true" /> : <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-vornix-warning" aria-hidden="true" />}
        <div>
          <h2 className="text-sm font-semibold">{riskNotice.title}</h2>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-vornix-text-secondary">{riskNotice.description}</p>
          <Link href="/admin/monitoring" className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-vornix-accent hover:underline">Open Monitoring &amp; risk <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /></Link>
        </div>
      </section>}

      {data && data.paidOrdersAwaitingStock > 0 && <section className="border-l-2 border-vornix-warning bg-vornix-surface rounded-lg px-6 py-6" role="status">
        <p className="text-sm font-semibold">{data.paidOrdersAwaitingStock} confirmed {data.paidOrdersAwaitingStock === 1 ? 'order needs' : 'orders need'} a verified demo account.</p>
        <p className="mt-2 text-sm leading-6 text-vornix-text-secondary">These customers have a confirmed paid or complimentary order. Add matching stock, verify it in MT5, and review assignment progress in the payment ledger.</p>
        <Link href="/admin/payments" className="mt-3 inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-vornix-accent hover:underline">Open payment preparation queue <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /></Link>
      </section>}

      {data && <section aria-label="Customer order readiness" className="grid gap-7 border-y border-vornix-border py-7 lg:grid-cols-[0.65fr_1.35fr] lg:gap-12">
        <div>
          <h2 className="font-display text-2xl font-medium">Launch readiness</h2>
          <p className="mt-2 max-w-sm text-sm leading-6 text-vornix-text-secondary">Items needing attention before the next order.</p>
        </div>
        <dl className="divide-y divide-vornix-border">
          {readinessItems.map((item) => <div key={item.label} className="grid gap-3 py-7 first:pt-0 last:pb-0 sm:grid-cols-[minmax(8rem,0.55fr)_1fr_auto] sm:items-start sm:gap-7">
            <dt>
              <span className="block text-sm font-semibold">{item.label}</span>
              <span className={`mt-2 inline-flex border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${item.ready ? 'border-vornix-success/40 bg-vornix-success/10 text-vornix-success' : 'border-vornix-warning/40 bg-vornix-warning/10 text-vornix-warning'}`}>{item.status}</span>
            </dt>
            <dd className="text-sm leading-7 text-vornix-text-secondary">{item.detail}</dd>
            {item.href ? <Link href={item.href} className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-vornix-accent hover:underline">{item.action}<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /></Link> : <span className="text-xs text-vornix-text-tertiary">{item.action}</span>}
          </div>)}
        </dl>
      </section>}

      {!available ? (
        <section role="status" className="border-y border-vornix-border py-12">
          <h2 className="font-display text-2xl font-medium">Operational data could not be loaded.</h2>
          <p className="mt-3 max-w-xl leading-7 text-vornix-text-secondary">Check that the local PostgreSQL database is running, then refresh this page. No sample figures are shown.</p>
        </section>
      ) : (
        <section aria-label="Live operational counts" className="grid gap-8 lg:grid-cols-2">
          {metricGroups.map((group) => (
            <section key={group.title} aria-labelledby={`metrics-${group.title.toLowerCase().replaceAll(' ', '-')}`} className="rounded-lg border border-vornix-border bg-vornix-surface p-8">
              <h2 id={`metrics-${group.title.toLowerCase().replaceAll(' ', '-')}`} className="mb-5 font-display text-lg font-semibold text-vornix-foreground">{group.title}</h2>
              <dl className="divide-y divide-vornix-border">
                {group.items.map((metric) => (
                  <div key={metric.key} className="flex items-center justify-between gap-5 py-5">
                    <dt>
                      <span className="block text-sm font-medium text-vornix-foreground">{metric.label}</span>
                      <span className="mt-1 block text-xs leading-5 text-vornix-text-tertiary">{metric.note}</span>
                    </dt>
                    <dd className="font-display text-2xl font-semibold tabular text-vornix-foreground">{data?.[metric.key] ?? '—'}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </section>
      )}

      <section className="grid gap-10 border-t border-vornix-border pt-10 lg:grid-cols-[0.7fr_1.3fr] lg:gap-18">
        <div>
          <h2 className="font-display text-2xl font-medium">Continue setup</h2>
          <p className="mt-3 max-w-md text-sm leading-7 text-vornix-text-secondary">Complete the platform configuration before opening a program to traders.</p>
        </div>
        <nav aria-label="Operations setup" className="divide-y divide-vornix-border border-y border-vornix-border">
          {[
            { href: '/admin/products', title: 'Configure programs', text: 'Set product fees, stage rules and publication status.' },
            { href: '/admin/accounts', title: 'Manage MT5 inventory', text: 'Add and verify demo account inventory.' },
            { href: '/admin/monitoring', title: 'Review monitoring', text: 'Check local monitoring agent health and recent snapshots.' },
          ].map((item) => (
            <Link key={item.href} href={item.href} className="group flex items-center justify-between gap-5 py-7">
              <span><span className="block font-semibold group-hover:text-vornix-accent">{item.title}</span><span className="mt-2 block text-sm leading-7 text-vornix-text-secondary">{item.text}</span></span>
              <ArrowRight className="h-4 w-4 shrink-0 text-vornix-accent transition-transform group-hover:translate-x-1" aria-hidden="true" />
            </Link>
          ))}
        </nav>
      </section>
    </div>
  );
}
