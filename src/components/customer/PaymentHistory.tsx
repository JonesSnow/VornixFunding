'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, RefreshCw, WalletCards } from 'lucide-react';

type PaymentOrder = {
  id: string;
  status: string;
  amount: number;
  currency: string;
  createdAt: string;
  product: { name: string; size: string; category: string };
  payment: null | {
    id: string;
    provider: string;
    status: string;
    payAmount: string | null;
    payCurrency: string | null;
    network: string | null;
    onchainTransferId: string | null;
    hasAddress: boolean;
    createdAt: string;
    expiresAt: string | null;
  };
  evaluation: null | { id: string; status: string };
};

function money(amount: number, currency: string) {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 }).format(amount);
}

function canResumePayment(order: PaymentOrder, now = Date.now()) {
  if (order.status !== 'PENDING' || !order.payment?.hasAddress) return false;
  const paymentCreatedAt = Date.parse(order.payment.createdAt || order.createdAt);
  if (!Number.isFinite(paymentCreatedAt)) return false;
  const twoHourLimit = paymentCreatedAt + 2 * 60 * 60 * 1000;
  const quoteExpiry = order.payment.expiresAt ? Date.parse(order.payment.expiresAt) : Number.POSITIVE_INFINITY;
  return now < Math.min(twoHourLimit, quoteExpiry);
}

export default function PaymentHistory() {
  const [orders, setOrders] = useState<PaymentOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/customer/payments', { credentials: 'include', cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Payment history could not be loaded.');
      setOrders(result.orders);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Payment history could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  return <div className="mx-auto max-w-6xl space-y-9 pb-12">
    <header className="flex flex-col gap-5 border-b border-vornix-border pb-7 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-vornix-accent">Account · Billing</p>
        <h1 className="mt-3 font-display text-4xl font-medium tracking-[-0.035em] sm:text-5xl">Purchases & payments</h1>
        <p className="mt-3 max-w-2xl leading-7 text-vornix-text-secondary">Review your orders, complimentary codes, and any unfinished wallet payment.</p>
      </div>
      <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex min-h-11 items-center justify-center gap-2 border border-vornix-border px-4 text-sm font-semibold hover:bg-vornix-surface disabled:opacity-50">
        <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />Refresh
      </button>
    </header>
    {error && <p role="alert" className="border-l-2 border-vornix-error pl-4 text-sm text-vornix-error">{error}</p>}
    {loading ? <p role="status" className="py-10 text-sm text-vornix-text-secondary">Loading your purchases…</p>
      : orders.length === 0 ? <section className="border-y border-vornix-border py-12">
        <WalletCards className="h-6 w-6 text-vornix-accent" aria-hidden="true" />
        <h2 className="mt-4 font-display text-2xl">No purchases yet</h2>
        <p className="mt-2 max-w-xl text-sm leading-6 text-vornix-text-secondary">Published offers show their account size, rules and price before checkout. Your trading account is verified before assignment.</p>
        <Link href="/public/products" className="mt-6 inline-flex min-h-11 items-center gap-2 border-b border-vornix-foreground text-sm font-semibold">Browse account offers <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
      </section> : <section className="border-y border-vornix-border" aria-label="Purchase history">
        <div className="hidden grid-cols-[1.2fr_0.7fr_0.7fr_0.7fr] gap-4 py-3 text-xs font-semibold uppercase tracking-[0.12em] text-vornix-text-tertiary md:grid">
          <span>Offer</span><span>Order status</span><span>Payment method</span><span>Total</span>
        </div>
        <div className="divide-y divide-vornix-border">{orders.map((order) => <article key={order.id} className="grid gap-3 py-5 md:grid-cols-[1.2fr_0.7fr_0.7fr_0.7fr] md:items-start">
          <div>
            <p className="font-semibold">{order.product.name}</p>
            <p className="mt-1 text-xs text-vornix-text-tertiary">{order.product.size} · {new Date(order.createdAt).toLocaleString()}</p>
            <p className="mt-1 break-all text-[11px] text-vornix-text-tertiary">Order {order.id}</p>
          </div>
          <div>
            <span className="text-sm">{order.payment?.status === 'DISPUTED' ? 'Payment needs review' : order.status === 'PAID' ? 'Account preparation' : order.status.replaceAll('_', ' ').toLowerCase()}</span>
            {order.evaluation && <p className="mt-1 text-xs text-vornix-text-tertiary">Evaluation: {order.evaluation.status.toLowerCase()}</p>}
            <Link href={`/customer/support?orderId=${encodeURIComponent(order.id)}`} className="mt-2 inline-flex min-h-8 items-center text-xs font-semibold text-vornix-accent underline underline-offset-4">Get help</Link>
          </div>
          <div>
            <span className="text-sm">{order.payment?.provider === 'PROMO_CODE' ? 'Complimentary code' : order.payment?.status.toLowerCase() ?? 'not created'}</span>
            {order.payment?.payAmount && <p className="mt-1 text-xs text-vornix-text-tertiary">{order.payment.payAmount} {order.payment.provider === 'DIRECT_WALLET' ? order.payment.payCurrency?.split('-')[0]?.toUpperCase() : order.payment.payCurrency?.toUpperCase()} · {order.payment.network || 'network set in checkout'}</p>}
            {order.payment?.onchainTransferId && <p className="mt-1 break-all text-[11px] text-vornix-text-tertiary">Transfer {order.payment.onchainTransferId}</p>}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 md:block">
            <p className="font-semibold tabular-nums">{money(order.amount, order.currency)}</p>
            {canResumePayment(order, now) && <Link href={`/customer/checkout?orderId=${encodeURIComponent(order.id)}`} className="mt-2 inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-vornix-accent underline underline-offset-4">Resume payment <ArrowRight className="h-3 w-3" /></Link>}
            {order.status === 'PENDING' && order.payment?.hasAddress && !canResumePayment(order, now) && <p className="mt-2 max-w-36 text-xs text-vornix-text-tertiary">Payment window closed</p>}
            {order.status === 'FULFILLED' && <Link href="/customer/evaluations" className="mt-2 inline-flex min-h-9 items-center gap-1 text-xs font-semibold underline underline-offset-4">View evaluation <ArrowRight className="h-3 w-3" /></Link>}
          </div>
          {order.status === 'PAID' && <p className="md:col-span-4 border-l-2 border-vornix-accent pl-4 text-sm leading-6 text-vornix-text-secondary" role="status">{order.payment?.provider === 'PROMO_CODE' ? 'Your complimentary code was accepted. No payment is due. We are preparing a verified trading account and will email you when it is assigned.' : 'Payment confirmed. We are preparing a verified trading account for this offer and will email you when it is assigned. No second payment is needed.'}</p>}
        </article>)}</div>
      </section>}
  </div>;
}
