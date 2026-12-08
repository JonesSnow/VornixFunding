'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Check, Clock3, X } from 'lucide-react';
import { Button } from '@/components/ui/button';

type Reward = {
  id: string;
  amount: number;
  status: 'PENDING' | 'APPROVED' | 'PAID' | 'REJECTED' | 'CANCELLED';
  requestedAt: string;
  reviewedAt: string | null;
  paidAt: string | null;
  customerId: string;
  evaluationId: string | null;
  customer: { id: string; name: string | null; email: string };
};

export default function AdminRewardsPage() {
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionId, setActionId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/admin/rewards', { credentials: 'include', cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Reward records could not be loaded.');
      setRewards(result.rewards);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Reward records could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function review(rewardId: string, status: 'APPROVED' | 'REJECTED') {
    setActionId(rewardId);
    setError('');
    try {
      const response = await fetch('/api/admin/rewards', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify({ rewardId, status }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Reward request could not be reviewed.');
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Reward request could not be reviewed.');
    } finally {
      setActionId(null);
    }
  }

  const pending = rewards.filter((reward) => reward.status === 'PENDING').length;
  const approved = rewards.filter((reward) => reward.status === 'APPROVED').length;
  const rejected = rewards.filter((reward) => reward.status === 'REJECTED').length;

  const currency = (value: number) => new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' }).format(value);
  const dateTime = (value: string | null) => value ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';

  return <div className="mx-auto max-w-6xl space-y-10 py-3 sm:py-6">
    <header className="border-b border-vornix-border pb-10">
      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-vornix-accent">Operations</p>
      <h1 className="mt-3 font-display text-5xl font-medium tracking-tight">Reward review</h1>
      <p className="mt-5 max-w-2xl leading-8 text-vornix-text-secondary">Review reward records and their current status.</p>
    </header>

    <section className="border-l-2 border-vornix-warning rounded-lg pl-6 py-6 bg-vornix-surface" role="note">
      <h2 className="font-semibold">Payout processing is not configured.</h2>
      <p className="mt-2 text-sm leading-7 text-vornix-text-secondary">Approving a record here only completes its review. This page cannot send money or mark a reward as paid.</p>
    </section>

    <section className="grid grid-cols-3 border-l border-t border-vornix-border" aria-label="Reward request counts">
      {[['Pending review', pending], ['Approved', approved], ['Rejected', rejected]].map(([label, count]) => <div key={label} className="border-b border-r border-vornix-border p-6 sm:p-7"><p className="text-[10px] font-semibold uppercase tracking-wide text-vornix-text-tertiary">{label}</p><p className="mt-2 font-display text-3xl font-semibold tabular-nums">{count}</p></div>)}
    </section>

    <section aria-label="Reward records" className="border-y border-vornix-border">
      {loading ? <p className="py-10 text-sm text-vornix-text-secondary" role="status">Loading reward records…</p> : error ? <p className="flex items-center gap-2 py-10 text-sm text-vornix-error" role="alert"><AlertCircle className="h-4 w-4" aria-hidden="true" />{error}</p> : rewards.length === 0 ? <p className="py-10 text-sm text-vornix-text-secondary">No reward records are stored.</p> : <div className="divide-y divide-vornix-border">
        {rewards.map((reward) => <article key={reward.id} className="grid gap-5 py-8 md:grid-cols-[1.2fr_0.8fr_0.7fr_auto] md:items-center">
          <div>
            <p className="font-semibold">{reward.customer.name || reward.customer.email}</p>
            <p className="mt-1 break-all text-xs text-vornix-text-tertiary">{reward.customer.email}</p>
          </div>
          <div>
            <p className="text-xs text-vornix-text-tertiary">Request</p>
            <p className="mt-1 text-sm">{dateTime(reward.requestedAt)} · {reward.evaluationId ? `Evaluation ${reward.evaluationId.slice(-8)}` : 'No linked evaluation'}</p>
          </div>
          <div>
            <p className="text-xs text-vornix-text-tertiary">Recorded amount</p>
            <p className="mt-1 tabular-nums">{currency(reward.amount)}</p>
            <p className="mt-1 flex items-center gap-1 text-xs capitalize text-vornix-text-tertiary"><Clock3 className="h-3 w-3" aria-hidden="true" />{reward.status.toLowerCase()}</p>
          </div>
          {reward.status === 'PENDING' ? <div className="flex gap-3"><Button size="sm" variant="outline" onClick={() => void review(reward.id, 'REJECTED')} disabled={actionId === reward.id}><X className="mr-1 h-4 w-4" aria-hidden="true" />Reject</Button><Button size="sm" onClick={() => void review(reward.id, 'APPROVED')} disabled={actionId === reward.id}><Check className="mr-1 h-4 w-4" aria-hidden="true" />Approve</Button></div> : <p className="text-xs text-vornix-text-tertiary">{reward.reviewedAt ? `Reviewed ${dateTime(reward.reviewedAt)}` : reward.paidAt ? `Recorded ${dateTime(reward.paidAt)}` : 'No further action'}</p>}
        </article>)}
      </div>}
    </section>
  </div>;
}
