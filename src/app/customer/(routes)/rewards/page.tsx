'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Gift, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

type Reward = {
  id: string;
  status: 'PENDING' | 'APPROVED' | 'PAID' | 'REJECTED' | 'CANCELLED';
  amount: number;
  requestedAt: string;
  paidAt: string | null;
  evaluationId: string | null;
};

const currency = (value: number) => new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' }).format(value);

export default function RewardsPage() {
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadRewards = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/customer/rewards', { credentials: 'include', cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Reward history could not be loaded.');
      setRewards(result.rewards);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Reward history could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadRewards(); }, [loadRewards]);

  const paid = rewards.filter((reward) => reward.status === 'PAID');
  const totalPaid = paid.reduce((sum, reward) => sum + reward.amount, 0);
  const pending = rewards.filter((reward) => reward.status === 'PENDING').length;

  return <div className="mx-auto max-w-5xl space-y-10 py-5 sm:py-8">
    <header className="flex flex-col gap-7 border-b border-vornix-border pb-10 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-vornix-accent">Account history</p>
        <h1 className="mt-3 font-display text-5xl font-medium tracking-tight">Rewards</h1>
        <p className="mt-4 max-w-xl leading-8 text-vornix-text-secondary">View reward records associated with your evaluations.</p>
      </div>
      <Button type="button" variant="outline" onClick={() => void loadRewards()} disabled={loading} className="min-h-12 px-6">
        <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />Refresh
      </Button>
    </header>

    <section className="grid gap-8 border-b border-vornix-border pb-10 sm:grid-cols-2" aria-label="Reward summary">
      <div className="rounded-lg border border-vornix-border bg-vornix-surface p-6">
        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-vornix-text-tertiary">Recorded as paid</p>
        <p className="mt-3 font-display text-3xl tabular-nums">{currency(totalPaid)}</p>
      </div>
      <div className="rounded-lg border border-vornix-border bg-vornix-surface p-6">
        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-vornix-text-tertiary">Awaiting review</p>
        <p className="mt-3 font-display text-3xl tabular-nums">{pending}</p>
      </div>
    </section>

    <section className="border-l-2 border-vornix-accent rounded-lg pl-6 py-6 bg-vornix-surface" role="note">
      <h2 className="font-semibold">Reward requests are not open.</h2>
      <p className="mt-2 max-w-2xl text-sm leading-7 text-vornix-text-secondary">The finalized programme terms describe reward shares and eligibility. This development app does not collect payout details or transfer funds; live-capital reward operations are not enabled.</p>
    </section>

    <section aria-labelledby="history-heading">
      <div className="mb-6 flex items-center gap-3"><Gift className="h-5 w-5 text-vornix-accent" aria-hidden="true" /><h2 id="history-heading" className="font-display text-3xl font-medium">Reward history</h2></div>
      {loading ? <p className="border-y border-vornix-border py-10 text-sm text-vornix-text-secondary" role="status">Loading reward records…</p> : error ? <p className="border-y border-vornix-border py-10 text-sm text-vornix-error" role="alert">{error}</p> : rewards.length === 0 ? <div className="border-y border-vornix-border py-12">
        <h3 className="font-medium">No reward records yet.</h3><p className="mt-3 max-w-xl text-sm leading-7 text-vornix-text-secondary">Reviewed reward records will appear here when operations records them. This page does not initiate or confirm a transfer.</p><Link className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-vornix-accent hover:underline" href="/customer/evaluations">Review evaluations <ArrowUpRight className="h-4 w-4" aria-hidden="true" /></Link>
      </div> : <div className="overflow-x-auto border-y border-vornix-border">
        <table className="w-full min-w-[620px] text-left text-sm"><thead className="text-xs text-vornix-text-tertiary"><tr><th className="py-4 pr-5 font-medium">Request</th><th className="py-4 pr-5 font-medium">Evaluation</th><th className="py-4 pr-5 font-medium">Status</th><th className="py-4 text-right font-medium">Amount</th></tr></thead>
          <tbody className="divide-y divide-vornix-border">{rewards.map((reward) => <tr key={reward.id}>
            <td className="py-4 pr-5">{new Date(reward.requestedAt).toLocaleDateString()}</td><td className="py-4 pr-5">{reward.evaluationId ? `#${reward.evaluationId.slice(-8)}` : '—'}</td><td className="py-4 pr-5">{reward.status.toLowerCase()}</td><td className="py-4 text-right tabular-nums">{currency(reward.amount)}</td>
          </tr>)}</tbody>
        </table>
      </div>}
    </section>
  </div>;
}
