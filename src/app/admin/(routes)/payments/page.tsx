'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, Copy, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

type PaymentRecord = {
  id: string; status: string; amount: number; currency: string; provider: string; providerPaymentId: string | null; onchainTransferId: string | null;
  payAmount: string | null; payCurrency: string | null; address: string | null; network: string | null; senderAddress: string | null; createdAt: string; confirmedAt: string | null;
  refundedAt: string | null; expiresAt: string | null;
  reviewReason: string | null;
  chainId: number | null; tokenContract: string | null; tokenDecimals: number | null; networkId: string | null;
  order: { id: string; status: string; reservedAccountId: string | null; product: { name: string; size: string; category: string } };
  customer: { id: string; name: string | null; email: string };
};

export default function AdminPaymentsPage() {
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [preparationCount, setPreparationCount] = useState(0);
  const [filter, setFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const loadVersion = useRef(0);
  const [copied, setCopied] = useState<string | null>(null);

  const copyAddress = async (address: string) => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(address);
      window.setTimeout(() => setCopied(null), 1800);
    } catch {
      setError('Clipboard access was unavailable. Select and copy the address manually.');
    }
  };

  const load = useCallback(async (cursor?: string) => {
    const version = ++loadVersion.current;
    setLoading(true); setError('');
    if (!cursor) { setPayments([]); setNextCursor(null); }
    try {
      const params = new URLSearchParams();
      if (cursor) params.set('cursor', cursor);
      if (filter !== 'ALL') params.set('status', filter);
      const response = await fetch(`/api/admin/payments?${params}`, { credentials: 'include', cache: 'no-store' });
      const result = await response.json();
      if (version !== loadVersion.current) return;
      if (!response.ok) throw new Error(result.error || 'Payment records could not be loaded.');
      setPayments((current) => cursor ? Array.from(new Map([...current, ...result.payments].map((payment: PaymentRecord) => [payment.id, payment])).values()) : result.payments);
      setNextCursor(result.hasMore ? result.nextCursor : null);
      setPreparationCount(result.preparationCount ?? 0);
    } catch (caught) { if (version === loadVersion.current) setError(caught instanceof Error ? caught.message : 'Payment records could not be loaded.'); }
    finally { if (version === loadVersion.current) setLoading(false); }
  }, [filter]);

  useEffect(() => { void load(); return () => { loadVersion.current += 1; }; }, [load]);
  const statuses = ['CREATED', 'PENDING', 'CONFIRMED', 'UNDERPAID', 'OVERPAID', 'COMPLETED', 'EXPIRED', 'FAILED', 'REFUNDED', 'DISPUTED'];

  const money = (amount: number, currency: string) => new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount);
  const dateTime = (value: string | null) => value ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';

  return <div className="mx-auto max-w-7xl space-y-10 py-3 sm:py-6">
    <header className="flex flex-col gap-7 border-b border-vornix-border pb-10 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-vornix-accent">Operations · Commerce</p>
        <h1 className="mt-3 font-display text-5xl font-medium tracking-tight">Orders &amp; payment ledger</h1>
        <p className="mt-5 max-w-2xl leading-8 text-vornix-text-secondary">Confirmed wallet transfers, complimentary codes, orders and fulfillment. Payment status cannot be changed manually.</p>
      </div>
      <Button variant="outline" onClick={() => void load()} disabled={loading} className="min-h-11 px-5"><RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />Refresh</Button>
    </header>
    <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
      <p className="max-w-2xl border-l-2 border-vornix-accent pl-5 text-sm leading-7 text-vornix-text-secondary">Confirmed orders wait for an exact matching verified MT5 demo account. Add and verify stock in Admin → Accounts; the oldest matching confirmed order is then assigned and starts monitoring.</p>
      <label className="flex items-center gap-3 text-sm">
        <span className="text-vornix-text-secondary">Status</span>
        <select aria-label="Status" value={filter} onChange={(event) => setFilter(event.target.value)} className="h-11 min-w-[200px] rounded-lg border border-vornix-border bg-vornix-surface px-3">
          <option value="ALL">All payment states</option>
          <option value="PREPARATION">Account preparation ({preparationCount})</option>
          {statuses.map((status) => <option key={status} value={status}>{status.toLowerCase()}</option>)}
        </select>
      </label>
    </div>
    {preparationCount > 0 && <button type="button" onClick={() => setFilter('PREPARATION')} className="w-full border-l-2 border-vornix-warning bg-vornix-surface px-5 py-5 text-left leading-7 hover:bg-white/[0.02]"><strong>{preparationCount} confirmed {preparationCount === 1 ? 'order needs' : 'orders need'} an account.</strong> Open the preparation queue and add matching verified demo stock promptly.</button>}
    <section id="payment-history" className="border-y border-vornix-border" aria-label="Orders &amp; payment ledger" aria-busy={loading}>
      {loading && !payments.length ? <p className="py-10 text-sm text-vornix-text-secondary" role="status">Loading payment records…</p> : error && !payments.length ? <p className="flex items-center gap-2 py-10 text-sm text-vornix-error" role="alert"><AlertCircle className="h-4 w-4" aria-hidden="true" />{error}</p> : payments.length === 0 ? <p className="py-10 text-sm text-vornix-text-secondary">No order or payment records match this filter.</p> : <div className="divide-y divide-vornix-border">{payments.map((payment) => <article key={payment.id} className="grid gap-5 py-8 lg:grid-cols-[1.2fr_1fr_0.8fr_1fr]">
        <div>
          <p className="font-semibold">{payment.order.product.name} · {payment.order.product.size}</p>
          <p className="mt-1 text-sm text-vornix-text-secondary">{payment.customer.name || payment.customer.email}</p>
          <p className="mt-1 break-all text-[11px] text-vornix-text-tertiary">Order {payment.order.id}</p>
          <p className="mt-1 text-[11px] text-vornix-text-tertiary">{payment.customer.email}</p>
        </div>
        <div>
          <p className="text-sm font-medium">{payment.provider === 'PROMO_CODE' ? 'Complimentary code' : payment.provider} · {payment.status.toLowerCase()}</p>
          <p className="mt-1 text-xs text-vornix-text-secondary">{payment.order.status === 'PAID' ? 'Account preparation' : `Order ${payment.order.status.toLowerCase()}`}</p>
          {payment.order.status === 'PAID' && <p className="mt-1 text-xs text-vornix-warning">{payment.order.reservedAccountId ? 'Reserved account needs review' : 'Add matching verified stock'} · {payment.order.product.category.replaceAll('_', ' ')} / {payment.order.product.size}</p>}
          <p className="mt-1 break-all text-[11px] text-vornix-text-tertiary">Reference: {payment.providerPaymentId || 'not issued'}</p>
          {payment.chainId && <p className="mt-1 break-all text-[11px] text-vornix-text-tertiary">Chain {payment.chainId} · {payment.networkId || payment.network}</p>}
          {payment.tokenContract && <p className="mt-1 break-all text-[11px] text-vornix-text-tertiary">Contract: {payment.tokenContract}</p>}
          {payment.reviewReason && <p className="mt-2 border-l-2 border-vornix-warning pl-3 text-xs leading-6 text-vornix-warning" role="alert">{payment.reviewReason}</p>}
          {payment.onchainTransferId && <p className="mt-1 break-all text-[11px] text-vornix-accent">On-chain transfer: {payment.onchainTransferId}</p>}
          {payment.address && <div className="mt-3 flex items-center gap-2"><p className="mt-0 text-xs text-vornix-text-tertiary">Receiving address</p><code className="flex-1 break-all text-[11px] text-vornix-text-tertiary">{payment.address}</code><button onClick={() => { if (payment.address) void copyAddress(payment.address); }} className="shrink-0 p-1.5 text-xs text-vornix-text-secondary hover:text-vornix-foreground" title="Copy address">{copied === payment.address ? <Check className="h-3 w-3 text-vornix-success" /> : <Copy className="h-3 w-3" />}</button></div>}
          {payment.senderAddress && <p className="mt-1 break-all text-[11px] text-vornix-text-tertiary">Sender: {payment.senderAddress}</p>}
        </div>
        <div>
          <p className="text-xs text-vornix-text-tertiary">Amount</p>
          <p className="mt-1 font-semibold tabular-nums">{money(Number(payment.amount), payment.currency)}</p>
          {payment.payAmount && <p className="mt-1 break-all text-xs text-vornix-text-secondary">{payment.payAmount} {payment.provider === 'DIRECT_WALLET' ? payment.payCurrency?.split('-')[0]?.toUpperCase() : payment.payCurrency?.toUpperCase()} · {payment.network}</p>}
          <p className="mt-1 text-xs text-vornix-text-tertiary">{dateTime(payment.confirmedAt)}</p>
        </div>
        <div className="text-right">
          <p className="text-xs font-semibold uppercase tracking-wide text-vornix-text-tertiary">Status</p>
          <p className="mt-1 text-sm capitalize">{payment.status.toLowerCase().replace('_', ' ')}</p>
        </div>
      </article>)}</div>}
    </section>
    {error && payments.length > 0 && <p className="text-sm text-vornix-error" role="alert">{error}</p>}
    <nav aria-label="Payment history pagination" className="flex flex-wrap items-center justify-between gap-4">
      <p role="status" className="text-sm text-vornix-text-secondary">{loading && payments.length > 0 ? 'Loading older payments…' : `${payments.length} payments loaded`}</p>
      {error ? <Button type="button" variant="outline" disabled={loading} onClick={() => void load(nextCursor ?? undefined)}>Retry</Button> : nextCursor && <Button type="button" variant="outline" aria-controls="payment-history" disabled={loading} onClick={() => void load(nextCursor)}>{loading ? 'Loading older payments…' : 'Load older payments'}</Button>}
    </nav>
  </div>;
}
