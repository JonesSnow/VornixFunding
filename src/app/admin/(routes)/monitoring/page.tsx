'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, AlertCircle, ChevronDown, Database, RefreshCw, Search, ShieldAlert, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';

type ReviewItem = {
  id: string;
  source: 'VIOLATION' | 'RISK_EVENT';
  type: string;
  severity: string;
  detectedAt: string;
  resolved: boolean;
  reason: string;
  evidence: unknown;
};

type Evaluation = {
  id: string;
  status: string;
  stage: string;
  trader: string;
  traderEmail: string;
  startingBalance: number;
  product: string;
  category: string;
  size: string;
  currency: string;
  startedAt: string | null;
  lastTradeAt: string | null;
  positionRisk: null | {
    status: string;
    openPositions: number;
    totalRiskPercent: number | null;
    highestSinglePositionPercent: number | null;
    maximumRiskPerTradePercent: number;
    maximumCombinedOpenRiskPercent: number;
    breaches: string[];
  };
  rules: null | {
    stageName: string;
    targetPercent: number;
    dailyLossPercent: number;
    overallLossPercent: number;
    overallLossType: string;
    minimumTradingDays: number;
  };
};

type LatestEvaluation = {
  id: string; status: string; trader: string; product: string; stage: string; createdAt: string;
  startedAt: string | null; lastTradeAt: string | null;
  rules: Evaluation['rules'];
};

type Account = {
  id: string;
  accountId: string | null;
  broker: string;
  server: string;
  login: string;
  size: string;
  category: string;
  currency: string;
  accountStatus: string;
  accountMode: string;
  monitoringStatus: string;
  lastHeartbeat: string | null;
  verificationNote: string | null;
  latestSnapshot: null | {
    timestamp: string;
    equity: number;
    balance: number;
    profit: number;
    currency: string;
    terminalConnected: boolean;
  };
  activeEvaluation: Evaluation | null;
  latestEvaluation: LatestEvaluation | null;
  riskReview: RiskReview;
};

type Agent = { id: string; version: string; status: string; lastHeartbeat: string; accountsMonitored: number; errorCount: number };
type RiskCalculation = {
  id: string;
  snapshotId: string;
  rulebookVersion: string;
  status: string;
  calculatedAt: string;
  rules: unknown;
  inputs: unknown;
  result: unknown;
};
type RiskReview = {
  status: string;
  openItems: number;
  recordedBreachCount: number;
  warningCount: number;
  latestCalculation: RiskCalculation | null;
  items: ReviewItem[];
};
type Overview = {
  checkedAt: string;
  riskCalculationAvailable: boolean;
  riskCalculationNote: string;
  capacity: { queuedAccounts: number; loginGapSeconds: number; minimumRotationSeconds: number; snapshotFreshnessSeconds: number; exceedsFreshnessWindow: boolean };
  summary: {
    totalAccounts: number;
    assignedAccounts: number;
    activeEvaluations: number;
    recordedBreaches: number;
    warnings: number;
    unassessedEvaluations: number;
    riskCalculationIssues: number;
    monitoringAttention: number;
  };
  agents: Agent[];
  accounts: Account[];
};

function dateLabel(value: string | null) {
  if (!value) return 'No recorded activity';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Unknown time' : date.toLocaleString();
}

function money(value: number, currency: string) {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 }).format(value);
}

function statusTone(status: string) {
  if (status === 'BREACH_RECORDED' || status === 'ERROR' || status === 'UNHEALTHY' || status === 'SUSPENDED' || status === 'FAILED' || status === 'EVALUATION_FAILED' || status === 'BREACH' || status === 'CRITICAL' || status === 'HIGH') return 'border-vornix-error/40 bg-vornix-error/10 text-vornix-error';
  if (status === 'WARNING_RECORDED' || status === 'MONITORING_ISSUE' || status === 'WARNING' || status === 'MEDIUM' || status === 'STALE' || status === 'PENDING_VERIFICATION' || status === 'STARTING' || status === 'RECONNECTING') return 'border-vornix-warning/40 bg-vornix-warning/10 text-vornix-warning';
  if (status === 'HEALTHY' || status === 'AVAILABLE' || status === 'ACTIVE' || status === 'ASSIGNED' || status === 'CONNECTED' || status === 'WITHIN_LIMITS' || status === 'MEASURED') return 'border-vornix-success/40 bg-vornix-success/10 text-vornix-success';
  return 'border-vornix-border bg-vornix-surface text-vornix-text-secondary';
}

function statusLabel(status: string) {
  return status.replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function riskStatusLabel(status: string) {
  if (status === 'BREACH_RECORDED') return 'Recorded breach';
  if (status === 'WARNING_RECORDED') return 'Warning recorded';
  if (status === 'MONITORING_ISSUE') return 'Risk check needs attention';
  if (status === 'UNASSESSED') return 'No verified risk snapshot';
  if (status === 'WITHIN_LIMITS') return 'Within monitored limits';
  if (status === 'EVALUATION_FAILED') return 'Failed evaluation';
  return 'No active evaluation';
}

export default function AdminMonitoringPage() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [scope, setScope] = useState<'ACTIVE' | 'ALL'>('ACTIVE');

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/admin/monitoring', { credentials: 'include', cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Monitoring records could not be loaded.');
      setOverview(result);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Monitoring records could not be loaded.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load(true);
    }, 30_000);
    return () => window.clearInterval(interval);
  }, [load]);

  const agentsOnline = overview?.agents.filter((agent) => ['HEALTHY', 'CONNECTED', 'SYNCHRONIZING'].includes(agent.status)).length ?? 0;
  const visibleAccounts = useMemo(() => (overview?.accounts ?? []).filter((account) => {
    if (scope === 'ACTIVE' && !account.activeEvaluation) return false;
    const query = search.trim().toLowerCase();
    return !query || [account.accountId, account.login, account.broker, account.server, account.activeEvaluation?.trader, account.activeEvaluation?.traderEmail, account.activeEvaluation?.product, account.latestEvaluation?.trader, account.latestEvaluation?.product]
      .some((value) => value?.toLowerCase().includes(query));
  }), [overview, scope, search]);

  return <div className="mx-auto max-w-7xl space-y-10 py-3 sm:py-6">
    <header className="flex flex-col gap-7 border-b border-vornix-border pb-10 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="font-display text-5xl font-medium tracking-tight">Monitoring &amp; risk</h1>
        <p className="mt-5 max-w-2xl leading-8 text-vornix-text-secondary">One live register for assigned MT5 demo accounts, trader evaluations, rule limits and evidence recorded by the platform.</p>
      </div>
      <Button type="button" variant="outline" onClick={() => void load()} disabled={loading} className="min-h-11 px-5"><RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />Refresh</Button>
    </header>

    {overview && <section className="grid grid-cols-2 border-l border-t border-vornix-border sm:grid-cols-4 lg:grid-cols-7" aria-label="Firm monitoring summary">
      {[
        ['Accounts', overview.summary.totalAccounts],
        ['Assigned', overview.summary.assignedAccounts],
        ['Active evaluations', overview.summary.activeEvaluations],
        ['Breach records', overview.summary.recordedBreaches],
        ['Warning records', overview.summary.warnings],
        ['Not assessed', overview.summary.unassessedEvaluations],
        ['Feed attention', overview.summary.monitoringAttention],
      ].map(([label, count]) => <div key={label} className="border-b border-r border-vornix-border px-6 py-6 sm:px-3"><p className="min-h-10 text-[10px] font-semibold uppercase tracking-wide text-vornix-text-tertiary">{label}</p><p className="mt-2 font-display text-3xl font-semibold tabular-nums">{count}</p></div>)}
    </section>}

    {overview && <div className={`flex items-start gap-3 border-y px-6 py-6 ${overview.summary.activeEvaluations === 0 ? 'border-vornix-border bg-vornix-surface' : overview.riskCalculationAvailable ? 'border-vornix-success/50 bg-vornix-success/5' : 'border-vornix-warning/50 bg-vornix-warning/5'}`} role="status">
      {overview.riskCalculationAvailable ? <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-vornix-success" aria-hidden="true" /> : <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-vornix-warning" aria-hidden="true" />}
      <div>
        <p className="text-sm font-medium">{overview.summary.activeEvaluations === 0 ? 'No active evaluation to assess' : overview.riskCalculationAvailable ? 'Automated rule calculation is current for all active evaluations' : 'Automated rule calculations need attention'}</p>
        <p className="mt-1 text-sm leading-7 text-vornix-text-secondary">{overview.riskCalculationNote}</p>
      </div>
    </div>}

    {overview && overview.capacity.queuedAccounts > 0 && <section aria-label="MT5 rotation capacity" className={`border-l-2 px-6 py-5 text-sm leading-7 ${overview.capacity.exceedsFreshnessWindow ? 'border-vornix-warning bg-vornix-warning/5' : 'border-vornix-border bg-vornix-surface'}`}>
      <p className="font-medium">Sequential MT5 coverage · {overview.capacity.queuedAccounts} queued account{overview.capacity.queuedAccounts === 1 ? '' : 's'}</p>
      <p className="text-vornix-text-secondary">At least {overview.capacity.loginGapSeconds}s between login starts means at least {overview.capacity.minimumRotationSeconds}s between visits to the same account. A snapshot is marked stale after {overview.capacity.snapshotFreshnessSeconds}s.</p>
      {overview.capacity.exceedsFreshnessWindow && <p className="mt-2 font-medium text-vornix-warning">Capacity exceeds the freshness window. Some accounts will appear stale during a normal round. Rule checks still run on each new verified report; activity between reports cannot be seen live.</p>}
    </section>}

    {error ? <p className="flex items-center gap-2 border-y border-vornix-border py-8 text-sm text-vornix-error" role="alert"><AlertCircle className="h-4 w-4" aria-hidden="true" />{error}</p> : loading && !overview ? <p className="py-8 text-sm text-vornix-text-secondary" role="status">Loading account and rule records…</p> : overview && <>
      <section aria-labelledby="agent-heading">
        <div className="mb-6 flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="agent-heading" className="flex items-center gap-3 font-display text-3xl"><Activity className="h-5 w-5 text-vornix-accent" aria-hidden="true" />Local MT5 agents</h2>
          <p className="text-xs text-vornix-text-tertiary">{agentsOnline} reporting · checked {dateLabel(overview.checkedAt)}</p>
        </div>
        {!overview.agents.length ? <p className="border-y border-vornix-border py-8 text-sm text-vornix-text-secondary">No agent heartbeat has been recorded. Monitoring is unavailable until the local agent starts and reports.</p> : <div className="divide-y divide-vornix-border border-y border-vornix-border">{overview.agents.map((agent) => <article key={agent.id} className="grid gap-3 py-6 sm:grid-cols-[1.2fr_0.8fr_1.1fr_0.8fr] sm:items-center">
          <div>
            <p className="font-medium">{agent.id}</p>
            <p className="text-xs text-vornix-text-tertiary">Version {agent.version}</p>
          </div>
          <p><span className={`inline-flex border px-2.5 py-1 text-xs ${statusTone(agent.status)}`}>{statusLabel(agent.status)}</span></p>
          <p className="text-sm text-vornix-text-secondary">Heartbeat · {dateLabel(agent.lastHeartbeat)}</p>
          <p className="text-xs text-vornix-text-tertiary">{agent.accountsMonitored} accounts · {agent.errorCount} errors</p>
        </article>)}</div>}
      </section>

      <section aria-labelledby="accounts-heading">
        <div className="mb-6 flex flex-col gap-5 border-b border-vornix-border pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 id="accounts-heading" className="flex items-center gap-3 font-display text-3xl"><Database className="h-5 w-5 text-vornix-accent" aria-hidden="true" />Account review</h2>
            <p className="mt-2 text-sm text-vornix-text-secondary">{visibleAccounts.length} records · updates every 30 seconds while this tab is visible.</p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <label className="relative">
              <span className="sr-only">Search accounts and traders</span>
              <Search className="absolute left-3 top-3 h-4 w-4 text-vornix-text-tertiary" aria-hidden="true" />
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Trader, account or broker" className="h-11 w-full rounded-lg border border-vornix-border bg-vornix-surface pl-9 pr-3 text-sm sm:w-64" />
            </label>
            <label>
              <span className="sr-only">Choose account list</span>
              <select value={scope} onChange={(event) => setScope(event.target.value as 'ACTIVE' | 'ALL')} className="h-11 w-full rounded-lg border border-vornix-border bg-vornix-surface px-3 text-sm sm:w-48">
                <option value="ACTIVE">Active evaluations</option>
                <option value="ALL">All inventory</option>
              </select>
            </label>
          </div>
        </div>

        {visibleAccounts.length === 0 ? <p className="border-y border-vornix-border py-10 text-sm text-vornix-text-secondary">{search ? 'No accounts match this search.' : scope === 'ACTIVE' ? 'No active evaluations are connected to demo inventory.' : 'No MT5 demo accounts have been registered.'}</p> : <div className="divide-y divide-vornix-border border-y border-vornix-border">
          {visibleAccounts.map((account) => {
            const evaluation = account.activeEvaluation;
            const displayEvaluation = evaluation ?? account.latestEvaluation;
            const currentRules = displayEvaluation?.rules ?? null;
            const review = account.riskReview;
            return <article key={account.id} className="py-7">
              <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr_1fr_0.85fr] xl:items-start">
                <div>
                  <div className="flex flex-wrap items-center gap-3"><h3 className="font-semibold">{account.accountId || account.login}</h3><span className={`inline-flex border px-2.5 py-1 text-xs ${statusTone(account.accountStatus)}`}>{statusLabel(account.accountStatus)}</span><span className={`inline-flex border px-2.5 py-1 text-xs ${statusTone(account.monitoringStatus)}`}>{statusLabel(account.monitoringStatus)}</span></div>
                  <p className="mt-3 text-sm text-vornix-text-secondary">{account.broker} · {account.server}</p>
                  <p className="mt-1 text-xs text-vornix-text-tertiary">MT5 login {account.login} · {account.category} · {account.size} · {account.accountMode.toLowerCase()}</p>
                </div>

                <div>
                  <p className="text-xs text-vornix-text-tertiary">Trader and evaluation</p>
                  {evaluation ? <><p className="mt-2 font-medium">{evaluation.trader}</p><p className="mt-1 break-all text-xs text-vornix-text-tertiary">{evaluation.traderEmail}</p><p className="mt-3 text-sm">{evaluation.product} · {evaluation.stage.replaceAll('_', ' ').toLowerCase()}</p><p className="mt-1 text-xs text-vornix-text-tertiary">Active evaluation {evaluation.id.slice(-8)}</p>{evaluation.positionRisk && <p className={`mt-3 text-xs leading-7 ${evaluation.positionRisk.status === 'UNAVAILABLE' || evaluation.positionRisk.breaches.length ? 'text-vornix-warning' : 'text-vornix-text-secondary'}`}>{evaluation.positionRisk.status === 'MEASURED' ? `Open risk ${evaluation.positionRisk.totalRiskPercent?.toFixed(2)}% across ${evaluation.positionRisk.openPositions} positions · ${evaluation.positionRisk.highestSinglePositionPercent?.toFixed(2)}% single / ${evaluation.positionRisk.maximumRiskPerTradePercent}% max · ${evaluation.positionRisk.maximumCombinedOpenRiskPercent}% combined cap` : `${evaluation.positionRisk.openPositions} open position(s) with risk that cannot be measured from MT5 data. This is a warning, not an automatic failure.`}</p>}</> : account.latestEvaluation ? <><p className="mt-2 font-medium">{account.latestEvaluation.trader}</p><p className="mt-2 text-sm">{account.latestEvaluation.product}</p><p className="mt-1 text-xs text-vornix-text-tertiary">Latest evaluation {account.latestEvaluation.id.slice(-8)} · {statusLabel(account.latestEvaluation.status)} · {dateLabel(account.latestEvaluation.createdAt)}</p></> : <p className="mt-2 text-sm text-vornix-text-tertiary">No evaluation history</p>}
                </div>

                <div>
                  <p className="text-xs text-vornix-text-tertiary">Latest verified MT5 snapshot</p>
                  {account.latestSnapshot ? <><div className="mt-3 grid grid-cols-2 gap-x-5 gap-y-3"><div><p className="text-[11px] text-vornix-text-tertiary">Equity</p><p className="font-medium tabular-nums">{money(account.latestSnapshot.equity, account.latestSnapshot.currency)}</p></div><div><p className="text-[11px] text-vornix-text-tertiary">Balance</p><p className="font-medium tabular-nums">{money(account.latestSnapshot.balance, account.latestSnapshot.currency)}</p></div><div><p className="text-[11px] text-vornix-text-tertiary">Open profit</p><p className={`font-medium tabular-nums ${account.latestSnapshot.profit < 0 ? 'text-vornix-error' : 'text-vornix-text-primary'}`}>{money(account.latestSnapshot.profit, account.latestSnapshot.currency)}</p></div><div><p className="text-[11px] text-vornix-text-tertiary">Terminal</p><p className="text-sm">{account.latestSnapshot.terminalConnected ? 'Connected' : 'Disconnected'}</p></div></div><p className="mt-3 text-xs text-vornix-text-tertiary">Received {dateLabel(account.latestSnapshot.timestamp)}</p></> : <p className="mt-2 text-sm text-vornix-warning">No verified snapshot received.</p>}
                </div>

                <div>
                  <p className="text-xs text-vornix-text-tertiary">Rule review</p>
                  <p className="mt-2 flex items-center gap-2 text-sm font-medium"><span className={`inline-flex border px-2.5 py-1 text-xs ${statusTone(review.status)}`}>{riskStatusLabel(review.status)}</span>{review.openItems > 0 && <span className="text-xs text-vornix-text-secondary">{review.openItems} open</span>}</p>
                  <p className="mt-2 text-xs leading-7 text-vornix-text-tertiary">{review.status === 'UNASSESSED' ? 'No risk decision is recorded for this evaluation.' : review.status === 'MONITORING_ISSUE' ? 'The latest snapshot could not be assessed with the configured rules.' : review.status === 'BREACH_RECORDED' ? 'Open the review below for the specific rule and stored evidence.' : review.status === 'WARNING_RECORDED' ? 'A warning is recorded; it is not a confirmed account failure.' : review.status === 'WITHIN_LIMITS' ? 'The latest verified snapshot was checked against the saved rulebook.' : 'Account has no current evaluation.'}</p>
                  {review.latestCalculation && <div className="mt-3 border-t border-vornix-border pt-4"><p className="text-xs font-medium">Latest recorded calculation</p><p className="mt-1 text-xs text-vornix-text-secondary"><span className={`inline-flex border px-2 py-0.5 ${statusTone(review.latestCalculation.status)}`}>{statusLabel(review.latestCalculation.status)}</span><span className="ml-2">Rulebook {review.latestCalculation.rulebookVersion}</span></p><p className="mt-1 text-xs text-vornix-text-tertiary">Checked {dateLabel(review.latestCalculation.calculatedAt)}</p><details className="mt-3"><summary className="cursor-pointer text-xs text-vornix-accent">Show saved rules, inputs and result</summary><pre className="mt-3 max-h-60 overflow-auto border border-vornix-border bg-vornix-bg-secondary p-3 text-xs leading-6 text-vornix-text-secondary">{JSON.stringify({ rules: review.latestCalculation.rules, inputs: review.latestCalculation.inputs, result: review.latestCalculation.result }, null, 2)}</pre></details></div>}
                </div>
              </div>

              <details className="group mt-7 border-t border-vornix-border pt-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-3 text-sm font-medium text-vornix-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-vornix-accent"><span>Review configured rules and evidence</span><ChevronDown aria-hidden="true" className="h-4 w-4 transition-transform group-open:rotate-180" /></summary>
                <div className="grid gap-8 pt-5 lg:grid-cols-[0.9fr_1.1fr]">
                  <section aria-label="Configured evaluation rules" className="border-y border-vornix-border py-5">
                    <h4 className="font-semibold">Configured programme rules</h4>
                    {currentRules ? <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4 text-sm"><div><dt className="text-xs text-vornix-text-tertiary">Current stage target</dt><dd className="mt-1 tabular-nums">{currentRules.targetPercent}%</dd></div><div><dt className="text-xs text-vornix-text-tertiary">Daily loss limit</dt><dd className="mt-1 tabular-nums">{currentRules.dailyLossPercent}%</dd></div><div><dt className="text-xs text-vornix-text-tertiary">Static overall loss limit</dt><dd className="mt-1 tabular-nums">{currentRules.overallLossPercent}%</dd></div><div><dt className="text-xs text-vornix-text-tertiary">Minimum trading days</dt><dd className="mt-1">{currentRules.minimumTradingDays}</dd></div><div><dt className="text-xs text-vornix-text-tertiary">Rule set</dt><dd className="mt-1">{currentRules.overallLossType.toLowerCase()} overall limit</dd></div><div><dt className="text-xs text-vornix-text-tertiary">Stage</dt><dd className="mt-1">{currentRules.stageName}</dd></div></dl> : <p className="mt-4 text-sm leading-7 text-vornix-text-secondary">No evaluation-stage rule is attached to this account.</p>}
                    {displayEvaluation && <div className="mt-5 space-y-1 text-xs text-vornix-text-tertiary"><p>Evaluation started · {dateLabel(displayEvaluation.startedAt)}</p><p>Last trade recorded · {dateLabel(displayEvaluation.lastTradeAt)}</p><p>Last MT5 update · {dateLabel(account.lastHeartbeat)}</p></div>}
                    {account.verificationNote && <p className="mt-4 text-xs leading-7 text-vornix-warning">Inventory note: {account.verificationNote}</p>}
                  </section>
                  <section aria-label="Rule breach evidence" className="border-y border-vornix-border py-5">
                    <h4 className="flex items-center gap-2 font-semibold"><ShieldAlert className="h-4 w-4 text-vornix-accent" aria-hidden="true" />Recorded review history</h4>
                    {!review.items.length ? <p className="mt-4 text-sm leading-7 text-vornix-text-secondary">No warning or breach evidence is recorded. Monitoring gaps remain a data-quality issue and do not count as a rule breach.</p> : <div className="mt-4 divide-y divide-vornix-border">{review.items.map((item) => <article key={`${item.source}-${item.id}`} className="py-4 first:pt-0"><div className="flex flex-wrap items-center gap-2"><p className="font-medium">{statusLabel(item.type)}</p><span className={`inline-flex border px-2.5 py-0.5 text-xs ${statusTone(item.severity)}`}>{statusLabel(item.severity)}</span>{item.resolved && <span className="text-xs text-vornix-text-tertiary">Resolved</span>}</div><p className="mt-2 text-sm leading-7 text-vornix-text-secondary">{item.reason}</p><p className="mt-1 text-xs text-vornix-text-tertiary">{item.source === 'RISK_EVENT' ? 'Risk engine record' : 'Violation record'} · {dateLabel(item.detectedAt)}</p>{item.evidence !== null && item.evidence !== undefined && <details className="mt-3"><summary className="cursor-pointer text-xs text-vornix-accent">Show recorded evidence</summary><pre className="mt-3 max-h-60 overflow-auto border border-vornix-border bg-vornix-bg-secondary p-3 text-xs leading-6 text-vornix-text-secondary">{JSON.stringify(item.evidence, null, 2)}</pre></details>}</article>)}</div>}
                  </section>
                </div>
              </details>
            </article>;
          })}
        </div>}
      </section>

      <p className="text-xs leading-6 text-vornix-text-tertiary">This is a read-only operations view. It shows only MT5 snapshots and rule records already stored by VORNIX; no broker API is used. Checked {dateLabel(overview.checkedAt)}. Agent CPU, memory and network statistics are not collected.</p>
    </>}
  </div>;
}
