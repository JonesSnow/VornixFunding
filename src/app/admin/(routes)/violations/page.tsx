'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, CheckCircle2, Loader2, RefreshCw, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';

type Violation = {
  id: string;
  type: string;
  severity: string;
  resolved: boolean;
  detectedAt: string;
  resolvedAt: string | null;
  reason: string;
  evidence: unknown;
  evaluationId: string;
  evaluation: {
    id: string;
    status: string;
    customer: { email: string; name: string | null };
    product: { name: string };
  };
};

const tone = (severity: string) => severity === 'CRITICAL' || severity === 'HIGH'
  ? 'border-vornix-error/40 bg-vornix-error/10 text-vornix-error'
  : severity === 'MEDIUM'
    ? 'border-vornix-warning/40 bg-vornix-warning/10 text-vornix-warning'
    : 'border-vornix-border bg-vornix-surface text-vornix-text-secondary';

const label = (value: string) => value.replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());

export default function AdminViolationsPage() {
  const [violations, setViolations] = useState<Violation[]>([]);
  const [filter, setFilter] = useState<'false' | 'true' | 'all'>('false');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [failureReviewFor, setFailureReviewFor] = useState<string | null>(null);
  const [decisionNote, setDecisionNote] = useState('');
  const [failureReviewError, setFailureReviewError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const query = filter === 'all' ? '' : `?resolved=${filter}`;
      const response = await fetch(`/api/admin/violations${query}`, { credentials: 'include', cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Risk review records could not be loaded.');
      setViolations(data.violations ?? []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Risk review records could not be loaded.');
      setViolations([]);
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => { void load(); }, [load]);

  const counts = useMemo(() => ({
    open: violations.filter((item) => !item.resolved).length,
    critical: violations.filter((item) => !item.resolved && item.severity === 'CRITICAL').length,
    resolved: violations.filter((item) => item.resolved).length,
  }), [violations]);

  async function resolveViolation(violationId: string) {
    setResolvingId(violationId);
    setNotice('');
    setError('');
    try {
      const response = await fetch('/api/admin/violations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ violationId, resolved: true }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'This review could not be updated.');
      setNotice('Review marked resolved and added to the admin audit log. The stored rule evidence remains available.');
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'This review could not be updated.');
    } finally {
      setResolvingId(null);
    }
  }

  async function confirmFailure(violation: Violation) {
    if (!window.confirm(`Confirm this ${label(violation.severity).toLowerCase()} finding and fail the evaluation? A customer email will be sent or queued. Their MT5 password reveal will be disabled, but terminal access must be stopped or reset in MT5 separately.`)) return;
    setResolvingId(violation.id);
    setFailureReviewError('');
    setNotice('');
    setError('');
    try {
      const response = await fetch('/api/admin/violations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ action: 'confirm_failure', violationId: violation.id, decisionNote }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'The evaluation could not be failed after review.');
      setFailureReviewFor(null);
      setDecisionNote('');
      const emailState = data.emailDelivery === 'sent' ? 'sent' : data.emailDelivery === 'pending' ? 'queued for delivery' : 'already being handled';
      setNotice(`Evaluation marked failed after review. The customer email is ${emailState}; the account remains assigned and its MT5 terminal access must be managed separately.`);
      await load();
    } catch (caught) {
      setFailureReviewError(caught instanceof Error ? caught.message : 'The evaluation could not be failed after review.');
    } finally {
      setResolvingId(null);
    }
  }

  return <div className="mx-auto max-w-6xl space-y-10 py-3 sm:py-6">
    <header className="flex flex-col gap-7 border-b border-vornix-border pb-10 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="font-display text-5xl font-medium tracking-tight">Risk reviews</h1>
        <p className="mt-5 max-w-2xl leading-8 text-vornix-text-secondary">Every recorded rule event includes its stated reason, account, trader, timestamp and evidence. A monitoring gap alone is never a breach.</p>
      </div>
      <div className="flex gap-3">
        <label>
          <span className="sr-only">Filter risk reviews</span>
          <select value={filter} onChange={(event) => setFilter(event.target.value as typeof filter)} className="h-11 border border-vornix-border bg-vornix-surface px-3 text-sm">
            <option value="false">Open reviews</option><option value="true">Resolved reviews</option><option value="all">All reviews</option>
          </select>
        </label>
        <Button type="button" variant="outline" onClick={() => void load()} disabled={loading} className="min-h-11 px-5"><RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />Refresh</Button>
      </div>
    </header>

    <section className="grid grid-cols-3 border-l border-t border-vornix-border" aria-label="Risk review totals">
      {[['In this view', violations.length], ['Open', counts.open], ['Open critical', counts.critical]].map(([title, count]) => <div key={title} className="border-b border-r border-vornix-border p-6 sm:p-7"><p className="text-[10px] font-semibold uppercase tracking-wide text-vornix-text-tertiary">{title}</p><p className="mt-2 font-display text-3xl font-semibold tabular-nums">{count}</p></div>)}
    </section>

    {notice && <p role="status" className="border-y border-vornix-success/40 py-4 text-sm text-vornix-success">{notice}</p>}
    {error && <p role="alert" className="flex items-start gap-2 border-y border-vornix-error/40 py-5 text-sm text-vornix-error"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{error}</p>}

    <section aria-label="Recorded rule reviews" className="border-y border-vornix-border">
      {loading ? <p role="status" className="flex items-center gap-3 py-10 text-sm text-vornix-text-secondary"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Loading stored rule evidence…</p> : violations.length === 0 ? <p className="py-10 text-sm text-vornix-text-secondary">No {filter === 'true' ? 'resolved' : filter === 'false' ? 'open' : ''} risk reviews in this view.</p> : <div className="divide-y divide-vornix-border">
        {violations.map((violation) => {
          const trader = violation.evaluation.customer.name || violation.evaluation.customer.email;
          return <article key={violation.id} className="grid gap-6 py-8 lg:grid-cols-[1fr_1.2fr_auto] lg:items-start">
            <div>
              <div className="flex flex-wrap items-center gap-3"><h2 className="flex items-center gap-2 font-semibold"><ShieldAlert className="h-4 w-4 text-vornix-accent" aria-hidden="true" />{label(violation.type)}</h2><span className={`border px-2.5 py-1 text-xs ${tone(violation.severity)}`}>{label(violation.severity)}</span>{violation.resolved && <span className="text-xs text-vornix-text-tertiary">Resolved</span>}</div>
              <p className="mt-3 text-sm">{trader}</p><p className="mt-1 break-all text-xs text-vornix-text-tertiary">{violation.evaluation.customer.email}</p>
              <p className="mt-2 text-xs text-vornix-text-tertiary">{violation.evaluation.product.name} · Evaluation {violation.evaluationId.slice(-8)}</p>
              <p className="mt-2 text-xs text-vornix-text-tertiary">Detected · {new Date(violation.detectedAt).toLocaleString()}</p>
              {violation.resolvedAt && <p className="mt-1 text-xs text-vornix-text-tertiary">Resolved · {new Date(violation.resolvedAt).toLocaleString()}</p>}
            </div>
            <div className="border-y border-vornix-border py-4 lg:border-y-0 lg:py-0">
              <p className="text-sm leading-7 text-vornix-text-primary">{violation.reason}</p>
              {violation.evidence !== null && violation.evidence !== undefined ? <details className="mt-4"><summary className="cursor-pointer text-xs font-medium text-vornix-accent">Show rule evidence</summary><pre className="mt-3 max-h-60 overflow-auto border border-vornix-border bg-vornix-bg-secondary p-3 text-xs leading-6 text-vornix-text-secondary">{JSON.stringify(violation.evidence, null, 2)}</pre></details> : <p className="mt-3 text-xs text-vornix-warning">No structured evidence was saved with this record. Review the case before taking action.</p>}
            </div>
            <div className="flex flex-wrap gap-3 lg:justify-end">
              <Link href={`/admin/evaluations?search=${encodeURIComponent(violation.evaluationId)}`} className="inline-flex h-10 items-center border border-vornix-border rounded-lg px-3 text-xs font-medium text-vornix-text-secondary hover:bg-white/[0.02]">Open evaluation</Link>
              {!violation.resolved && <Button variant="outline" size="sm" onClick={() => void resolveViolation(violation.id)} disabled={resolvingId === violation.id}>{resolvingId === violation.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="mr-2 h-4 w-4" aria-hidden="true" />}Mark reviewed</Button>}
              {!violation.resolved && ['HIGH', 'CRITICAL'].includes(violation.severity) && violation.evidence !== null && violation.evidence !== undefined && ['ACTIVE', 'SUSPENDED'].includes(violation.evaluation.status) && <Button variant="outline" size="sm" className="border-vornix-error/60 text-vornix-error hover:bg-vornix-error/10" onClick={() => { setFailureReviewFor(failureReviewFor === violation.id ? null : violation.id); setDecisionNote(''); setFailureReviewError(''); }}>Confirm breach &amp; fail</Button>}
            </div>
            {failureReviewFor === violation.id && <form className="space-y-3 border-t border-vornix-border pt-5 lg:col-span-3" onSubmit={(event) => { event.preventDefault(); void confirmFailure(violation); }}>
              <div><p className="text-sm font-semibold">Final administrator decision</p><p className="mt-1 text-xs leading-6 text-vornix-text-tertiary">Explain why the saved evidence confirms the breach. This decision is permanent in the review record and sends the reason to the customer.</p></div>
              <label className="block text-sm font-medium">Decision note<textarea value={decisionNote} onChange={(event) => setDecisionNote(event.target.value)} required minLength={10} maxLength={500} rows={3} className="mt-2 w-full rounded-lg border border-vornix-border bg-vornix-surface p-3 text-sm leading-7" placeholder="Summarize how the evidence supports this decision." /></label>
              {failureReviewError && <p role="alert" className="text-sm text-vornix-error">{failureReviewError}</p>}
              <div className="flex flex-wrap gap-3"><Button type="submit" size="sm" variant="outline" className="border-vornix-error/60 text-vornix-error hover:bg-vornix-error/10" disabled={resolvingId === violation.id}>{resolvingId === violation.id ? 'Applying decision…' : 'Confirm & fail evaluation'}</Button><Button type="button" size="sm" variant="outline" onClick={() => { setFailureReviewFor(null); setDecisionNote(''); setFailureReviewError(''); }}>Cancel</Button></div>
            </form>}
          </article>;
        })}
      </div>}
    </section>
    <p className="text-xs leading-6 text-vornix-text-tertiary">Marking a review as resolved keeps the evaluation status unchanged. A separate, evidence-backed high-severity decision can fail an active or suspended evaluation, send the customer the recorded reason and disable password reveal. MT5 terminal access still requires separate operational control.</p>
  </div>;
}
