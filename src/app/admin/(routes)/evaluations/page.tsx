'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, Search, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { selectAssignableAccounts, type AssignableAccount } from '@/lib/accounts/inventory-view';
import { AccountSize, ProductCategory } from '@/types';

type EvaluationRow = {
  id: string;
  traderName: string;
  traderEmail: string;
  orderId: string | null;
  orderStatus: string | null;
  paidOrderConfirmed: boolean;
  activationReady: boolean;
  activationIssue: string | null;
  status: string;
  phase: string;
  currentStage: string;
  qualifyingDays: number;
  currentBalance: number;
  startingBalance: number;
  dailyLossFloor: number;
  overallLossFloor: number;
  profit: number;
  currency: string;
  violations: number;
  durationDays: number;
  productId: string;
  productPublished: boolean;
  productCategory: string;
  accountSize: string;
  targetPercent: number | null;
  dailyLossPercent: number;
  overallLossPercent: number;
  requiredTradingDays: number;
  currentEquity: number | null;
  latestViolation: { type: string; reason: string; detectedAt: string; evidence: unknown } | null;
  accountStatus: string | null;
  monitoringStatus: string | null;
  lastHeartbeat: string | null;
  createdAt: string;
  allocations: Array<{ id: string; stage: string; phase: string; assignedAt: string; releasedAt: string | null }>;
};

const money = (amount: number, currency: string) => new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount);

export default function AdminEvaluationsPage() {
  const [evaluations, setEvaluations] = useState<EvaluationRow[]>([]);
  const [riskEngineAvailable, setRiskEngineAvailable] = useState(false);
  const [activationBlockReason, setActivationBlockReason] = useState('Activation requires a fresh, verified MT5 demo snapshot.');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [actingOn, setActingOn] = useState<string | null>(null);
  const [assignmentFor, setAssignmentFor] = useState<EvaluationRow | null>(null);
  const [accountOptions, setAccountOptions] = useState<AssignableAccount[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [loadingAccounts, setLoadingAccounts] = useState(false);
  const [assignmentError, setAssignmentError] = useState('');
  const [findingFor, setFindingFor] = useState<string | null>(null);
  const [findingType, setFindingType] = useState('DAILY_LOSS');
  const [findingSeverity, setFindingSeverity] = useState('HIGH');
  const [findingReason, setFindingReason] = useState('');
  const [findingEvidence, setFindingEvidence] = useState('');
  const [findingError, setFindingError] = useState('');
  const [notice, setNotice] = useState('');

  const loadEvaluations = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (filter !== 'ALL') params.set('status', filter);
      const response = await fetch(`/api/admin/evaluations?${params}`, { credentials: 'include', cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Evaluation records could not be loaded.');
      setEvaluations(result.evaluations);
      setRiskEngineAvailable(result.riskEngineAvailable === true);
      setActivationBlockReason(typeof result.activationBlockReason === 'string' ? result.activationBlockReason : 'Activation requires a fresh, verified MT5 demo snapshot.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Evaluation records could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => { void loadEvaluations(); }, [loadEvaluations]);

  useEffect(() => {
    const evaluationId = new URLSearchParams(window.location.search).get('search');
    if (evaluationId) setSearch(evaluationId);
  }, []);

  const filtered = useMemo(() => evaluations.filter((item) => `${item.traderName} ${item.traderEmail} ${item.productId}`.toLowerCase().includes(search.toLowerCase())), [evaluations, search]);

  async function openAssignment(evaluation: EvaluationRow) {
    setAssignmentFor(evaluation);
    setAccountOptions([]);
    setSelectedAccountId('');
    setAssignmentError('');
    setLoadingAccounts(true);
    try {
      const params = new URLSearchParams({
        status: 'AVAILABLE',
        category: evaluation.productCategory,
        size: evaluation.accountSize,
      });
      const response = await fetch(`/api/admin/accounts?${params}`, { credentials: 'include', cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Verified demo accounts could not be loaded.');
      const options = selectAssignableAccounts(result.accounts ?? [], {
        category: evaluation.productCategory as ProductCategory,
        size: evaluation.accountSize as AccountSize,
        currency: evaluation.currency,
      });
      setAccountOptions(options);
    } catch (caught) {
      setAssignmentError(caught instanceof Error ? caught.message : 'Verified demo accounts could not be loaded.');
    } finally {
      setLoadingAccounts(false);
    }
  }

  async function assignAccount(evaluation: EvaluationRow) {
    const account = accountOptions.find((item) => item.id === selectedAccountId);
    if (!account) return;
    const confirmed = window.confirm(
      `Assign demo account ${account.accountId || account.login} to ${evaluation.traderName}? VORNIX will email the account login details and trading password.`,
    );
    if (!confirmed) return;
    setActingOn(evaluation.id);
    setAssignmentError('');
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/v1/evaluations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ evaluationId: evaluation.id, accountId: account.id }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Demo account could not be assigned. Refresh the records and try again.');
      setAssignmentFor(null);
      setNotice(`A verified demo account was assigned to ${evaluation.traderName}. The account details were queued for email delivery.`);
      await loadEvaluations();
    } catch (caught) {
      setAssignmentError(caught instanceof Error ? caught.message : 'Demo account could not be assigned. Refresh the records and try again.');
    } finally {
      setActingOn(null);
    }
  }

  async function activate(evaluation: EvaluationRow) {
    const confirmed = window.confirm(
      `Activate ${evaluation.traderName}'s evaluation? This requires a fresh verified MT5 demo snapshot and sends an email notice.`,
    );
    if (!confirmed) return;
    setActingOn(evaluation.id);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/v1/evaluations', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ evaluationId: evaluation.id, action: 'activate' }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Evaluation could not be activated.');
      setNotice(`The evaluation for ${evaluation.traderName} is active. A customer email was queued for delivery.`);
      await loadEvaluations();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Evaluation could not be activated.');
    } finally {
      setActingOn(null);
    }
  }

  async function suspend(id: string) {
    const evaluation = evaluations.find((item) => item.id === id);
    if (!evaluation || !window.confirm(`Suspend ${evaluation.traderName}'s active evaluation? The customer will receive an email notice.`)) return;
    setActingOn(id);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/admin/evaluations', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
        body: JSON.stringify({ evaluationId: id, status: 'SUSPENDED' }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Evaluation could not be suspended.');
      setNotice(`The evaluation for ${evaluation.traderName} was suspended. A customer email was queued for delivery.`);
      await loadEvaluations();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Evaluation could not be suspended.');
    } finally {
      setActingOn(null);
    }
  }

  function openFindingForm(evaluationId: string) {
    setFindingFor(evaluationId);
    setFindingType('DAILY_LOSS');
    setFindingSeverity('HIGH');
    setFindingReason('');
    setFindingEvidence('');
    setFindingError('');
  }

  async function recordFinding(evaluationId: string) {
    setActingOn(evaluationId);
    setFindingError('');
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/admin/violations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action: 'record',
          evaluationId,
          type: findingType,
          severity: findingSeverity,
          reason: findingReason,
          evidence: findingEvidence,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'The rule finding could not be saved.');
      setFindingFor(null);
      setNotice('The documented rule finding was saved to Risk reviews with an admin audit entry. It has not failed the evaluation.');
      await loadEvaluations();
    } catch (caught) {
      setFindingError(caught instanceof Error ? caught.message : 'The rule finding could not be saved.');
    } finally {
      setActingOn(null);
    }
  }

  return <div className="mx-auto max-w-6xl space-y-10 py-5 sm:py-8">
    <header className="flex flex-col gap-7 border-b border-vornix-border pb-10 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-vornix-accent">Operations</p>
        <h1 className="mt-3 font-display text-5xl font-medium tracking-tight">Evaluations</h1>
        <p className="mt-5 max-w-2xl leading-8 text-vornix-text-secondary">Review status and the latest recorded account activity.</p>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row">
        <label className="relative">
          <span className="sr-only">Search evaluations</span>
          <Search className="absolute left-3 top-3 h-4 w-4 text-vornix-text-tertiary" aria-hidden="true" />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Trader or program" className="h-11 w-full rounded-lg border border-vornix-border bg-vornix-surface pl-9 pr-3 text-sm sm:w-64" />
        </label>
        <label>
          <span className="sr-only">Filter by status</span>
          <select value={filter} onChange={(event) => setFilter(event.target.value)} className="h-11 w-full rounded-lg border border-vornix-border bg-vornix-surface px-3 text-sm sm:w-48">
            <option value="ALL">All statuses</option>
            {['PENDING','ACTIVE','PASSED','FAILED','SUSPENDED','CANCELLED','COMPLETED'].map((status) => <option key={status} value={status}>{status.toLowerCase()}</option>)}
          </select>
        </label>
      </div>
    </header>

    <section className="border-y border-vornix-border" aria-label="Evaluation records">
      {notice && <p className="border-b border-vornix-border py-4 text-sm text-vornix-success" role="status">{notice}</p>}
      {loading ? <p className="py-10 text-sm text-vornix-text-secondary" role="status">Loading evaluation records…</p> : error ? <div className="flex items-start gap-3 py-10 text-sm text-vornix-error" role="alert"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /><p>{error}</p></div> : filtered.length === 0 ? <p className="py-10 text-sm text-vornix-text-secondary">No evaluations match this view.</p> : <div className="divide-y divide-vornix-border">
        {filtered.map((evaluation) => <article key={evaluation.id} className="grid gap-5 py-8 lg:grid-cols-[1.2fr_0.8fr_0.8fr_0.7fr_auto] lg:items-center">
          <div>
            <p className="font-semibold">{evaluation.traderName}</p>
            <p className="mt-1 break-all text-xs text-vornix-text-tertiary">{evaluation.traderEmail}</p>
            <p className="mt-3 text-sm text-vornix-text-secondary">{evaluation.productCategory} · {evaluation.accountSize} · {evaluation.productId}</p>
            <p className="mt-1 text-xs text-vornix-text-tertiary">{evaluation.orderId ? `Order ${evaluation.orderId.slice(-8)} · ${evaluation.orderStatus?.toLowerCase() ?? 'pending'}` : 'No order linked'}</p>
            {!evaluation.productPublished && evaluation.paidOrderConfirmed && <p className="mt-1 text-xs text-vornix-text-tertiary">Offer closed to new sales; this purchase continues.</p>}
          </div>
          <div>
            <p className="text-xs text-vornix-text-tertiary">Status</p>
            <p className="mt-1 text-sm font-medium capitalize">{evaluation.status.toLowerCase()}</p>
            <p className="mt-1 text-xs text-vornix-text-tertiary">{evaluation.phase === 'FUNDED' ? 'Funded phase' : `Stage ${evaluation.currentStage.replace('ONE', '1').replace('TWO', '2').replace('THREE', '3').replace('FOUR', '4')}`} · {evaluation.qualifyingDays} qualifying days</p>
            <p className="mt-1 text-xs text-vornix-text-tertiary">{evaluation.accountStatus ? `Account ${evaluation.accountStatus.toLowerCase()}` : 'No account assigned'}</p>
          </div>
          <div>
            <p className="text-xs text-vornix-text-tertiary">Live risk record</p>
            <p className="mt-1 tabular-nums">{money(evaluation.profit, evaluation.currency)} recorded</p>
            <p className="mt-1 text-xs text-vornix-text-tertiary">{evaluation.currentEquity === null ? 'No verified equity snapshot' : `Equity ${money(evaluation.currentEquity, evaluation.currency)}`}</p>
            <p className="mt-1 text-xs text-vornix-text-tertiary">Floors: {money(evaluation.dailyLossFloor, evaluation.currency)} daily · {money(evaluation.overallLossFloor, evaluation.currency)} overall</p>
            <p className="mt-1 text-xs text-vornix-text-tertiary">Target {evaluation.targetPercent === null ? 'none' : `${evaluation.targetPercent}%`} · {evaluation.requiredTradingDays} minimum days</p>
            <p className="mt-1 text-xs text-vornix-text-tertiary">{evaluation.durationDays} days · {evaluation.violations} open reviews</p>
          </div>
          <div>
            <p className="text-xs text-vornix-text-tertiary">Monitoring</p>
            <p className="mt-1 text-sm capitalize">{evaluation.monitoringStatus?.toLowerCase() ?? 'not connected'}</p>
            <p className="mt-1 text-xs text-vornix-text-tertiary">{evaluation.lastHeartbeat ? new Date(evaluation.lastHeartbeat).toLocaleString() : 'No heartbeat'}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {evaluation.status === 'PENDING' && !evaluation.accountStatus && evaluation.paidOrderConfirmed && <Button size="sm" variant="outline" onClick={() => void openAssignment(evaluation)}>Assign demo account</Button>}
            {evaluation.status === 'PENDING' && evaluation.accountStatus === 'ASSIGNED' && evaluation.activationReady && riskEngineAvailable && <Button size="sm" onClick={() => void activate(evaluation)} disabled={actingOn === evaluation.id}>{actingOn === evaluation.id ? 'Activating…' : 'Activate evaluation'}</Button>}
            {evaluation.status === 'PENDING' && evaluation.activationIssue && <span className="max-w-xs text-xs leading-5 text-vornix-warning" role="status">{evaluation.activationIssue}</span>}
            {evaluation.status === 'PENDING' && evaluation.accountStatus === 'ASSIGNED' && evaluation.monitoringStatus === 'HEALTHY' && !riskEngineAvailable && <span className="max-w-xs text-xs leading-5 text-vornix-warning" role="status">Activation is paused. {activationBlockReason}</span>}
            {evaluation.status === 'ACTIVE' && <Button size="sm" variant="outline" onClick={() => void suspend(evaluation.id)} disabled={actingOn === evaluation.id}><ShieldAlert className="mr-2 h-4 w-4" aria-hidden="true" />{actingOn === evaluation.id ? 'Suspending…' : 'Suspend'}</Button>}
            {evaluation.status === 'ACTIVE' && <Button size="sm" variant="outline" onClick={() => openFindingForm(evaluation.id)}>Record rule finding</Button>}
          </div>
          {evaluation.latestViolation && <div className="lg:col-span-5 border-l-2 border-vornix-error pl-5 text-sm leading-7" role="status">
            <p className="font-semibold text-vornix-error">Latest rule finding · {evaluation.latestViolation.type.replaceAll('_', ' ').toLowerCase()} · {new Date(evaluation.latestViolation.detectedAt).toLocaleString()}</p>
            <p className="mt-2 text-vornix-text-secondary">{evaluation.latestViolation.reason}</p>
          </div>}
          {findingFor === evaluation.id && <div className="lg:col-span-5 border-t border-vornix-border pt-6">
            <form className="max-w-3xl space-y-5" onSubmit={(event) => { event.preventDefault(); void recordFinding(evaluation.id); }}>
              <div>
                <h2 className="font-semibold">Document a rule finding</h2>
                <p className="mt-2 text-sm leading-7 text-vornix-text-secondary">Daily and overall loss limits, qualifying days and stage targets are checked from verified MT5 snapshots. Use this review for suspected prohibited conduct or other evidence-based findings.</p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-medium">Rule type<select value={findingType} onChange={(event) => setFindingType(event.target.value)} className="mt-2 h-11 w-full rounded-lg border border-vornix-border bg-vornix-surface px-3 text-sm">
                  <option value="DAILY_LOSS">Daily loss</option><option value="OVERALL_LOSS">Overall loss</option><option value="PROHIBITED_TRADE">Prohibited trading</option><option value="INACTIVITY">Inactivity</option><option value="TAMPERING">Account tampering</option>
                </select></label>
                <label className="block text-sm font-medium">Severity<select value={findingSeverity} onChange={(event) => setFindingSeverity(event.target.value)} className="mt-2 h-11 w-full rounded-lg border border-vornix-border bg-vornix-surface px-3 text-sm">
                  <option value="LOW">Low</option><option value="MEDIUM">Medium</option><option value="HIGH">High</option><option value="CRITICAL">Critical</option>
                </select></label>
              </div>
              <label className="block text-sm font-medium">Finding reason<textarea value={findingReason} onChange={(event) => setFindingReason(event.target.value)} required minLength={10} maxLength={500} rows={3} className="mt-2 w-full rounded-lg border border-vornix-border bg-vornix-surface p-3 text-sm leading-7" placeholder="Describe the rule and what was observed." /></label>
              <label className="block text-sm font-medium">Supporting evidence<textarea value={findingEvidence} onChange={(event) => setFindingEvidence(event.target.value)} required minLength={10} maxLength={2000} rows={3} className="mt-2 w-full rounded-lg border border-vornix-border bg-vornix-surface p-3 text-sm leading-7" placeholder="Add the MT5 snapshot time, trade ticket or review reference." /></label>
              {findingError && <p className="text-sm text-vornix-error" role="alert">{findingError}</p>}
              <div className="flex flex-wrap gap-3">
                <Button size="sm" type="submit" disabled={actingOn === evaluation.id}>{actingOn === evaluation.id ? 'Saving finding…' : 'Save finding'}</Button>
                <Button size="sm" type="button" variant="outline" onClick={() => { setFindingFor(null); setFindingError(''); }}>Cancel</Button>
              </div>
            </form>
          </div>}
          {assignmentFor?.id === evaluation.id && <div className="lg:col-span-5 border-t border-vornix-border pt-6">
            <div className="max-w-2xl space-y-5">
              <div>
                <h2 className="font-semibold">Assign a verified demo account</h2>
                <p className="mt-2 text-sm leading-7 text-vornix-text-secondary">Choose matching stock that passed its initial MT5 login and balance check. Monitoring starts after assignment; activation waits for the first fresh snapshot. The password will not be emailed.</p>
              </div>
              {loadingAccounts ? <p className="text-sm text-vornix-text-secondary" role="status">Checking compatible inventory…</p> : assignmentError ? <p className="text-sm text-vornix-error" role="alert">{assignmentError}</p> : accountOptions.length === 0 ? <p className="text-sm text-vornix-warning">No verified compatible demo accounts are available. Check the inventory list.</p> : <div className="space-y-3">
                <label className="block text-sm font-medium" htmlFor={`account-${evaluation.id}`}>Available MT5 demo account</label>
                <select id={`account-${evaluation.id}`} value={selectedAccountId} onChange={(event) => setSelectedAccountId(event.target.value)} className="h-11 w-full rounded-lg border border-vornix-border bg-vornix-surface px-3 text-sm" aria-describedby={`account-note-${evaluation.id}`}>
                  <option value="">Choose a verified account</option>
                  {accountOptions.map((account) => <option key={account.id} value={account.id}>{account.accountId || account.login} · {account.broker} · {account.size} {account.currency}</option>)}
                </select>
                <p id={`account-note-${evaluation.id}`} className="text-xs text-vornix-text-tertiary">Assignment emails the trader their broker, server, login and trading password. Activation follows the first verified account check.</p>
                <div className="flex flex-wrap gap-3">
                  <Button size="sm" onClick={() => void assignAccount(evaluation)} disabled={!selectedAccountId || actingOn === evaluation.id}>{actingOn === evaluation.id ? 'Assigning…' : 'Assign and notify trader'}</Button>
                  <Button size="sm" variant="outline" onClick={() => { setAssignmentFor(null); setAssignmentError(''); }}>Cancel</Button>
                </div>
              </div>}
            </div>
          </div>}
        </article>)}
      </div>}
    </section>
    <p className="text-xs leading-6 text-vornix-text-tertiary">Verified MT5 snapshots drive automatic daily and overall loss checks and stage progression. The record shows the current limits, account status and latest finding for every evaluation.</p>
  </div>;
}
