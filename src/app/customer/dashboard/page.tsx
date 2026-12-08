import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowUpRight, Database, ShieldCheck } from 'lucide-react';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getPrisma, isMockModeEnabled } from '@/lib/prisma';
import { AccountSize, AccountSizeLabel } from '@/types';
import { getEffectiveMonitoringStatus, isMonitoringFresh } from '@/lib/monitoring/freshness';
import { currentAccountSelection, currentEvaluationAccount } from '@/lib/evaluations/current-account';
import { Eyebrow, Stat, StatusPill, ArrowLink } from '@/components/design/editorial';
import { DashboardRefresh } from '@/components/customer/DashboardRefresh';
import { AnnouncementSpotlight } from '@/components/announcements/AnnouncementSpotlight';
import { customerEvaluationStatusLabel, isCustomerEvaluationClosed } from '@/lib/evaluations/customer-status';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const money = (value: number, currency = 'USD') => new Intl.NumberFormat('en-US', {
  style: 'currency', currency, maximumFractionDigits: 2,
}).format(value);

const dateTime = (value: Date) => new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium', timeStyle: 'medium', timeZone: 'UTC',
}).format(value) + ' UTC';

function RecordedTime({ at }: { at: Date }) {
  return <time dateTime={at.toISOString()}>{dateTime(at)}</time>;
}

const calculationFields = {
  snapshotId: true, status: true, rulebookVersion: true, calculatedAt: true,
  rules: true, inputs: true, result: true,
  snapshot: { select: { id: true, accountId: true, timestamp: true, balance: true, equity: true, currency: true, terminalConnected: true } },
} as const;

type DashboardEvaluation = {
  id: string;
  status: string;
  currentStage: string;
  startingBalance: number;
  qualifyingDays: number;
  tradeCount: number;
  phase: string;
  createdAt: Date;
  completionDate: Date | null;
  allocationId: string | null;
  product: { name: string; size: AccountSize; category: string; stages: Array<{ stage: string; name: string; target: number; tradingDays: number }> };
  account: { id: string; status: string; server: string; currency: string; monitoringStatus: string; lastHeartbeat: Date | null } | null;
  snapshot: { id: string; equity: number; balance: number; profit: number; freeMargin: number; currency: string; timestamp: Date; terminalConnected: boolean } | null;
  riskCalculation: { snapshotId: string; status: string; rulebookVersion: string; calculatedAt: Date; rules?: unknown; result?: unknown; inputs?: unknown;
    snapshot?: { id: string; accountId: string; timestamp: Date; balance: number; equity: number; currency: string; terminalConnected: boolean } } | null;
};

function fields(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function recordedNumber(value: unknown, key: string): number | null {
  const field = fields(value)[key];
  return typeof field === 'number' && Number.isFinite(field) ? field : null;
}

function Objective({ label, value, scale, currency, note, unavailable }: {
  label: string; value: number | null; scale: number | null; currency: string; note: string; unavailable: string;
}) {
  const percent = value !== null && scale !== null && scale > 0 ? value / scale * 100 : null;
  const width = percent === null ? 0 : Math.max(0, Math.min(100, percent));
  const ratio = percent === null ? '' : new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(percent) + '%';
  const amounts = value === null || scale === null ? '' : money(value, currency) + ' of ' + money(scale, currency);
  return <div className="min-w-0 space-y-2 py-3">
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h4 className="text-sm font-semibold">{label}</h4>
      {percent !== null && <span className="font-mono text-sm tabular-nums">{ratio}</span>}
    </div>
    {percent === null ? <p className="text-sm text-vornix-text-secondary">{unavailable}</p> : <>
      <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={width}
        aria-valuetext={amounts + ' (' + ratio + '). ' + note} className="h-2 overflow-hidden rounded-full bg-vornix-border">
        <div className={label === 'Stage net profit' ? 'h-full bg-vornix-accent' : 'h-full bg-vornix-success'} style={{ width: width + '%' }} />
      </div>
      <p className="font-mono text-sm tabular-nums">{amounts}</p>
    </>}
    {note && <p className="text-xs leading-5 text-vornix-text-secondary">{note}</p>}
  </div>;
}

function TradingObjectives({ evaluation, fresh }: { evaluation: DashboardEvaluation; fresh: boolean }) {
  const calc = evaluation.riskCalculation;
  const snapshot = calc?.snapshot;
  if (!calc || !snapshot) return <p className="text-sm text-vornix-text-secondary">Trading objectives will appear after your first activity update.</p>;
  const rules = fields(calc.rules);
  const inputs = fields(calc.inputs);
  const start = recordedNumber(inputs, 'startingBalance');
  const targetPercent = recordedNumber(rules.stage, 'targetPercent');
  const target = start !== null && start > 0 && targetPercent !== null ? start * targetPercent / 100 : null;
  const daily = recordedNumber(calc.result, 'dailyFloor');
  const overall = recordedNumber(calc.result, 'overallFloor');
  const opening = recordedNumber(inputs, 'openingEquity') ?? (rules.dailyLossFormula === '(startOfDayBalance - currentEquity) / startOfDayBalance * 100' || !('openingEquity' in inputs) && !rules.dailyLossFormula
    ? recordedNumber(inputs, 'startOfDayBalance') : null);
  const overallBase = rules.overallLossType === 'TRAILING' ? recordedNumber(inputs, 'highestEquity') : rules.overallLossType === 'STATIC' ? start : null;
  const { currency, equity } = snapshot;
  const floorNote = (floor: number | null, name: string) => floor === null ? '' : name + ' ' + money(floor, currency)
    + (equity < floor ? ' · Equity below floor by ' + money(floor - equity, currency) : '');
  return <div className="dashboard-objectives">
    <p className="dashboard-objectives-status">{fresh && evaluation.snapshot?.id === snapshot.id ? 'Latest update' : 'Last available update'} · <RecordedTime at={snapshot.timestamp} /></p>
    <div className="grid gap-x-6 divide-y divide-vornix-border border-t border-vornix-border md:grid-cols-3 md:divide-y-0">
    {evaluation.phase === 'EVALUATION' && <Objective label="Stage net profit" currency={currency}
      value={start === null ? null : snapshot.balance - start} scale={target}
      note={targetPercent === null ? '' : targetPercent + '% stage target on starting balance'}
      unavailable="Recorded stage target unavailable." />}
    <Objective label="Daily loss headroom" currency={currency} value={daily === null ? null : Math.max(0, equity - daily)}
      scale={opening === null || daily === null ? null : opening - daily} note={floorNote(daily, 'Daily floor')}
      unavailable="Daily limit is under review after a monitoring gap." />
    <Objective label="Overall loss headroom" currency={currency} value={overall === null ? null : Math.max(0, equity - overall)}
      scale={overallBase === null || overall === null ? null : overallBase - overall}
      note={floorNote(overall, rules.overallLossType === 'TRAILING' ? 'Trailing floor' : rules.overallLossType === 'STATIC' ? 'Static floor' : 'Overall floor')}
      unavailable="Overall allowance unavailable for this report." />
    </div>
  </div>;
}

function FailureRecord({ evaluation }: { evaluation: DashboardEvaluation }) {
  const { snapshot, riskCalculation: calc, completionDate } = evaluation;
  const amount = (n: number | null | undefined) => snapshot && n != null ? money(n, snapshot.currency) : 'Unavailable';
  const values = [
    ['Final recorded equity', amount(snapshot?.equity)], ['Final recorded balance', amount(snapshot?.balance)],
    ['Daily equity floor', amount(recordedNumber(calc?.result, 'dailyFloor'))],
    ['Overall equity floor', amount(recordedNumber(calc?.result, 'overallFloor'))],
  ];
  const result = fields(calc?.result);
  const breaches = Array.isArray(result.positionRiskBreaches) ? result.positionRiskBreaches : [];
  for (const [id, key, name] of [
    ['MAX_RISK_PER_TRADE', 'maximumRiskPerTradePercent', 'Risk per trade limit'],
    ['MAX_COMBINED_OPEN_RISK', 'maximumCombinedOpenRiskPercent', 'Combined open risk limit'],
  ]) {
    const limit = recordedNumber(calc?.rules, key);
    if (breaches.includes(id) && limit !== null) values.push([name, limit + '%']);
  }
  const days = recordedNumber(result, 'threshold');
  if (result.ruleId === 'INACTIVITY_LIMIT' && days !== null) values.push(['Inactivity limit', days + ' days']);
  return <section aria-label="Final evaluation record" className="border-l-2 border-vornix-error pl-4">
    <h4 className="font-semibold">Final decision · Failed</h4>
    {completionDate && <p className="mt-1 text-sm text-vornix-text-secondary">Outcome recorded <RecordedTime at={completionDate} /></p>}
    <dl className="my-4 grid grid-cols-2 gap-4 lg:grid-cols-4">{values.map(([label, value]) => <div key={label}>
      <dt className="text-xs text-vornix-text-secondary">{label}</dt><dd className="mt-1 break-words font-mono tabular-nums">{value}</dd>
    </div>)}</dl>
    {snapshot && <p className="text-xs text-vornix-text-secondary">Last activity update <RecordedTime at={snapshot.timestamp} /></p>}
  </section>;
}

export default async function CustomerDashboard() {
  const session = await getServerSession(authOptions) as { user?: { id?: string; name?: string | null; role?: string } } | null;
  if (!session?.user?.id) redirect('/public/login?callbackUrl=%2Fcustomer%2Fdashboard');
  if (session.user.role && session.user.role !== 'CUSTOMER') redirect('/admin/dashboard');
  const customerId = session.user.id;

  const prisma = getPrisma();
  let evaluations: DashboardEvaluation[] = [];
  let databaseAvailable = Boolean(prisma && !isMockModeEnabled());

  if (databaseAvailable && prisma) {
    try {
      const records = await prisma.evaluation.findMany({
        where: { customerId: session.user.id },
        include: {
          product: { include: { stages: { orderBy: { stage: 'asc' } } } },
          ...currentAccountSelection,
          allocations: {
            orderBy: [{ assignedAt: 'desc' }, { id: 'desc' }], take: 1,
            select: { id: true, accountId: true, assignedAt: true, releasedAt: true, phase: true, stage: true },
          },
          riskCalculations: {
            orderBy: [{ snapshot: { timestamp: 'desc' } }, { calculatedAt: 'desc' }],
            take: 5,
            select: calculationFields,
          },
        },
        orderBy: { createdAt: 'desc' },
      });
      evaluations = await Promise.all(records.map(async (evaluation) => {
        const allocation = evaluation.allocations[0];
        const current = currentEvaluationAccount({ account: evaluation.account, allocations: allocation?.releasedAt ? [] : evaluation.allocations }, customerId);
        const failed = evaluation.status === 'FAILED';
        const ownedAccount = failed ? null : current.account;
        let snapshot = failed ? null : current.snapshot;
        let calculation = failed ? null : evaluation.riskCalculations.find((candidate) =>
          Boolean(current.account && allocation && candidate.snapshot?.id === candidate.snapshotId
            && candidate.snapshot.accountId === current.account.id
            && candidate.snapshot.timestamp >= allocation.assignedAt && candidate.snapshot.terminalConnected
            && candidate.snapshot.timestamp.getTime() <= Date.now())) ?? null;
        let allocationId = null;
        if (failed && allocation && allocation.phase === evaluation.phase &&
            (allocation.phase === 'FUNDED' || allocation.stage === evaluation.currentStage) &&
            (allocation.releasedAt || current.account)) {
          const ended = allocation.releasedAt && evaluation.completionDate
            ? new Date(Math.min(allocation.releasedAt.getTime(), evaluation.completionDate.getTime()))
            : allocation.releasedAt ?? evaluation.completionDate;
          if (ended && ended >= allocation.assignedAt) {
            allocationId = allocation.id;
            // The account's newest report may already belong to its next trader.
            const final = await prisma.accountSnapshot.findFirst({
              where: { accountId: allocation.accountId, timestamp: { gte: allocation.assignedAt, lte: ended } },
              orderBy: [{ timestamp: 'desc' }, { id: 'desc' }],
              select: { ...currentAccountSelection.account.select.accountSnapshots.select,
                riskCalculations: { where: { evaluationId: evaluation.id }, select: calculationFields, take: 1 },
              },
            });
            snapshot = final;
            calculation = final?.riskCalculations[0] ?? null;
          }
        }
        return {
          id: evaluation.id,
          status: evaluation.status,
          currentStage: evaluation.currentStage,
          startingBalance: Number(evaluation.startingBalance),
          qualifyingDays: evaluation.qualifyingDays,
          tradeCount: evaluation.tradeCount,
          phase: evaluation.phase,
          createdAt: evaluation.createdAt,
          allocationId,
          completionDate: evaluation.completionDate,
          product: {
            name: evaluation.product.name,
            size: evaluation.product.size as AccountSize,
            category: evaluation.product.category,
            stages: evaluation.product.stages.map((stage) => ({
              stage: stage.stage,
              name: stage.name,
              target: Number(stage.target),
              tradingDays: stage.tradingDays,
            })),
          },
          account: ownedAccount ? {
            id: ownedAccount.id,
            status: ownedAccount.status,
            server: ownedAccount.server,
            currency: ownedAccount.currency,
            monitoringStatus: snapshot?.terminalConnected
              ? getEffectiveMonitoringStatus(ownedAccount.monitoringStatus, snapshot.timestamp)
              : 'ERROR',
            lastHeartbeat: ownedAccount.lastHeartbeat,
          } : null,
          snapshot: snapshot ? {
            id: snapshot.id,
            equity: Number(snapshot.equity),
            balance: Number(snapshot.balance),
            profit: Number(snapshot.profit),
            freeMargin: Number(snapshot.freeMargin),
            currency: snapshot.currency,
            timestamp: snapshot.timestamp,
            terminalConnected: snapshot.terminalConnected,
          } : null,
          riskCalculation: calculation ? {
            ...calculation,
            snapshot: calculation.snapshot ? {
              id: calculation.snapshot.id,
              accountId: calculation.snapshot.accountId,
              timestamp: calculation.snapshot.timestamp,
              balance: Number(calculation.snapshot.balance),
              equity: Number(calculation.snapshot.equity),
              currency: calculation.snapshot.currency,
              terminalConnected: calculation.snapshot.terminalConnected,
            } : undefined,
          } : null,
        };
      }));
    } catch {
      databaseAvailable = false;
      evaluations = [];
    }
  }

  const active = evaluations.find((item) => item.status === 'ACTIVE') ?? null;
  const activeStage = active?.phase === 'EVALUATION' ? active.product.stages.find((stage) => stage.stage === active.currentStage) : null;
  const latest = active?.snapshot ?? null;
  const currentCalculation = active?.riskCalculation?.snapshot?.terminalConnected ? active.riskCalculation : null;
  const currency = latest?.currency ?? active?.account?.currency ?? 'USD';
  const showMoney = (value: number | null | undefined) => typeof value === 'number' && Number.isFinite(value) ? money(value, currency) : '—';
  const bestDay = recordedNumber(currentCalculation?.inputs, 'bestDayPercent');
  const metrics = active && latest ? [
    { label: 'Balance', value: showMoney(latest.balance), hint: 'Starting balance ' + showMoney(active.startingBalance) },
    { label: 'Floating P&L', value: showMoney(latest.profit), hint: 'Open positions' },
    { label: 'Free margin', value: showMoney(latest.freeMargin), hint: 'Available to trade' },
    { label: 'Daily equity floor', value: showMoney(recordedNumber(currentCalculation?.result, 'dailyFloor')), hint: 'Current daily limit' },
    { label: 'Overall equity floor', value: showMoney(recordedNumber(currentCalculation?.result, 'overallFloor')), hint: 'Current overall limit' },
    { label: 'Qualifying days', value: activeStage ? active.qualifyingDays + ' / ' + activeStage.tradingDays : active.qualifyingDays, hint: activeStage?.name ?? 'Current phase' },
    { label: 'Tracked positions', value: active.tradeCount ?? '—', hint: 'Recorded in this phase' },
    { label: 'Best-day share', value: bestDay === null ? '—' : bestDay.toFixed(1) + '%', hint: 'Largest profitable day share of net profit' },
  ] : [];
  const greetingName = session.user.name?.trim().split(/\s+/)[0] || 'Trader';
  const totalActive = evaluations.filter((item) => item.status === 'ACTIVE').length;
  const announcements = await AnnouncementSpotlight({ audience: 'CUSTOMER' });

  return (
    <div className="dashboard-screen mx-auto max-w-6xl space-y-10 py-4 sm:py-8">
      <header className="dashboard-header flex flex-col gap-6 border-b border-vornix-border pb-7 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Eyebrow className="mb-4">Trading desk</Eyebrow>
          <h1 className="font-display text-4xl font-semibold tracking-[-0.04em] sm:text-[3rem]">Good to see you, {greetingName}.</h1>
          <p className="mt-3 max-w-2xl text-sm leading-7 text-vornix-text-secondary">Your account status and evaluation progress.</p>
          <DashboardRefresh />
        </div>
        <Link href="/public/products" className="vx-action w-fit">Explore programmes <ArrowUpRight className="h-4 w-4" aria-hidden="true" /></Link>
      </header>

      {announcements}

      {!databaseAvailable ? (
        <section className="rounded-lg border border-vornix-border bg-vornix-surface p-10">
          <div className="flex items-start gap-4">
            <Database className="mt-0.5 h-5 w-5 shrink-0 text-vornix-error" aria-hidden="true" />
            <div>
              <h2 className="font-display text-2xl font-semibold">Your records are temporarily unavailable.</h2>
              <p className="mt-3 max-w-2xl leading-7 text-vornix-text-secondary">Please refresh this page or try again shortly.</p>
            </div>
          </div>
        </section>
      ) : evaluations.length === 0 ? (
        <section className="grid gap-8 rounded-lg border border-vornix-border bg-vornix-surface p-8 sm:grid-cols-[1fr_auto] sm:items-center sm:p-12">
          <div>
            <p className="vornix-eyebrow mb-4">A clear starting point</p>
            <h2 className="max-w-2xl font-display text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">No evaluation is linked to your account yet.</h2>
            <p className="mt-5 max-w-2xl leading-7 text-vornix-text-secondary">Explore the programmes and account sizes. After your order is confirmed, we assign a verified account or prepare a matching one. Your dashboard will show each step.</p>
          </div>
          <ArrowLink href="/public/products">View catalogue</ArrowLink>
        </section>
      ) : (
        <>
          <section aria-label="Evaluation summary" className="dashboard-summary grid grid-cols-2 divide-x divide-vornix-border border-y border-vornix-border px-4 py-2 sm:[&>div]:px-5">
            <Stat label="In progress" value={totalActive} note="Active evaluations" />
            <Stat label="All evaluations" value={evaluations.length} note="Your complete record" />
          </section>

          {active?.account ? (
            <section className="dashboard-account-hero grid gap-10 rounded-lg border border-vornix-border bg-vornix-surface p-8 sm:p-10 lg:grid-cols-[0.8fr_1.2fr] lg:items-end">
              <div>
                <Eyebrow className="mb-4">Current account · {active.product.name}</Eyebrow>
                <h2 className="font-display text-5xl font-semibold tracking-tight tabular text-vornix-foreground sm:text-6xl">{active.snapshot ? money(active.snapshot.equity, active.snapshot.currency) : 'Waiting for first update'}</h2>
                {active.snapshot && <p className="mt-3 text-sm text-vornix-text-secondary">Latest reported equity · balance <span className="tabular text-vornix-foreground">{money(active.snapshot.balance, active.snapshot.currency)}</span></p>}
              </div>
              <div className="flex flex-col gap-5 border-l-2 border-vornix-accent pl-6 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-semibold">{active.account.monitoringStatus === 'HEALTHY' ? 'Account monitoring is up to date' : 'Account monitoring needs attention'}</p>
                  <p className="mt-2 text-sm text-vornix-text-secondary">{active.snapshot ? <>
                    {active.snapshot.terminalConnected && active.snapshot.timestamp.getTime() <= Date.now() ? 'Last update ' : 'Last available update '}
                    <RecordedTime at={active.snapshot.timestamp} />
                  </> : 'Waiting for the first activity update'}</p>
                </div>
                <span className="inline-flex items-center gap-2 text-xs font-medium text-vornix-text-tertiary"><ShieldCheck className="h-4 w-4" aria-hidden="true" /> Verified activity</span>
              </div>
            </section>
          ) : null}

          {active && <details className="dashboard-stage-track">
            <summary className="cursor-pointer">
              <div className="dashboard-section-heading"><div><h2 className="font-display text-xl font-semibold">Your route</h2><p>{active.phase === 'FUNDED' ? 'Direct-Funded phase' : `${activeStage?.name ?? `Stage ${active.currentStage}`} · ${active.qualifyingDays} / ${activeStage?.tradingDays ?? 0} qualifying days`}</p></div>
                <span>{active.product.category.replaceAll('_', ' ')} · {AccountSizeLabel[active.product.size]}</span></div>
            </summary>
            {active.phase === 'FUNDED' ? <div className="dashboard-phase"><strong>Direct-Funded phase</strong><span>Trading continues under the published risk rules.</span></div> : <>
              <ol className="dashboard-stage-list">{active.product.stages.map((stage, index) => <li key={stage.stage} aria-current={stage.stage === active.currentStage ? 'step' : undefined}>
                <span className="dashboard-stage-index">{String(index + 1).padStart(2, '0')}</span><strong>{stage.name}</strong><span>{stage.target}% target · {stage.tradingDays} qualifying days</span>
              </li>)}</ol>
              {activeStage && <div className="dashboard-day-progress"><div><strong>Qualifying days</strong><span>{active.qualifyingDays} / {activeStage.tradingDays}</span></div>
                <div role="progressbar" aria-label="Qualifying trading days" aria-valuemin={0} aria-valuemax={activeStage.tradingDays} aria-valuenow={Math.min(active.qualifyingDays, activeStage.tradingDays)} className="dashboard-day-track"><span style={{ width: `${Math.min(100, active.qualifyingDays / activeStage.tradingDays * 100)}%` }} /></div>
              </div>}
            </>}
          </details>}

          {metrics.length > 0 && <details className="border-y border-vornix-border">
            <summary className="cursor-pointer py-4">
              <span className="font-display text-xl font-semibold">Account metrics</span>
              <span className="ml-3 text-xs text-vornix-text-tertiary">{latest && isMonitoringFresh(latest.timestamp) && active?.account?.monitoringStatus === 'HEALTHY' ? 'Latest report available' : 'Sync needs attention'}</span>
            </summary>
            <dl className="grid grid-cols-2 gap-px border border-vornix-border bg-vornix-border xl:grid-cols-4">
              {metrics.map(({ label, value, hint }) => <div key={label} className="min-w-0 bg-vornix-panel px-3 py-4 sm:px-5 sm:py-5">
                <dt className="text-xs text-vornix-text-secondary">{label}</dt>
                <dd className="mt-2 break-words font-mono text-base font-semibold tabular sm:text-xl">{value}</dd>
                <p className="mt-2 text-xs leading-5 text-vornix-text-tertiary">{hint}</p>
              </div>)}
            </dl>
          </details>}

          <section>
            <div className="mb-7 flex items-end justify-between gap-4">
              <div>
                <Eyebrow className="mb-3">Your record</Eyebrow>
                <h2 className="font-display text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">Evaluations</h2>
              </div>
            </div>
            <div className="divide-y divide-vornix-border overflow-hidden rounded-lg border border-vornix-border bg-vornix-surface">
              {evaluations.map((evaluation) => {
                const funded = evaluation.phase === 'FUNDED';
                const stage = funded ? undefined : evaluation.product.stages.find((item) => item.stage === evaluation.currentStage);
                const closed = isCustomerEvaluationClosed(evaluation.status);
                const fresh = Boolean(evaluation.account?.monitoringStatus === 'HEALTHY' && evaluation.snapshot?.terminalConnected && isMonitoringFresh(evaluation.snapshot.timestamp));
                const evidenceHref = `/customer/evaluations/${evaluation.id}` + (evaluation.allocationId ? '?allocation=' + encodeURIComponent(evaluation.allocationId) : '');

                return (
                  <article key={evaluation.id} className="min-w-0 space-y-3 p-4 sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                        <h3 className="font-semibold text-vornix-foreground">{evaluation.product.name}</h3>
                        <StatusPill tone={evaluation.status === 'ACTIVE' ? 'success' : evaluation.status === 'FAILED' ? 'danger' : evaluation.status === 'SUSPENDED' ? 'warning' : 'neutral'}>{customerEvaluationStatusLabel(evaluation.status)}</StatusPill>
                      </div>
                      <Link href={evidenceHref} className="inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-vornix-accent hover:underline">
                        View activity <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                    <p className="text-sm text-vornix-text-secondary">{AccountSizeLabel[evaluation.product.size]} · {funded ? 'Direct-Funded phase' : stage?.name ?? `Stage ${evaluation.currentStage}`}</p>
                    <p className="text-xs text-vornix-text-tertiary">
                      {closed ? `Evaluation ${customerEvaluationStatusLabel(evaluation.status).toLowerCase()}` : evaluation.account
                        ? fresh ? 'Trading activity up to date' : 'Waiting for the next update'
                        : 'Awaiting account assignment'}
                    </p>
                    {(evaluation.status === 'ACTIVE' || evaluation.status === 'FAILED') && <details className="border-t border-vornix-border pt-3 text-sm">
                      <summary className="cursor-pointer font-medium text-vornix-accent">{evaluation.status === 'FAILED' ? 'View decision evidence' : 'View targets and risk limits'}</summary>
                      <div className="mt-4 space-y-4">
                        {evaluation.status === 'ACTIVE' && <TradingObjectives evaluation={evaluation} fresh={fresh} />}
                        {evaluation.status === 'FAILED' && <FailureRecord evaluation={evaluation} />}
                      </div>
                    </details>}
                  </article>
                );
              })}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
