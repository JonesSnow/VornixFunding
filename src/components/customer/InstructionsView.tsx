'use client';

import Link from 'next/link';
import { ArrowRight, Check, WalletCards, Clock3, Copy } from 'lucide-react';
import { cryptoOptionLabel, cryptoOption } from '@/lib/payments/crypto-options';
import { networkConfig } from '@/lib/payments/network-config';
import { CryptoAddressQr } from './CryptoAddressQr';

type CheckoutInstructions = {
  orderId: string; resetOfEvaluationId?: string | null; provider?: string; paymentId: string; status: string; amount: number; currency: string; payAmount: string; quoteDecimals?: number;
  payCurrency: string; network: string | null; address: string; payinExtraId: string | null;
  senderAddress?: string | null;
  payinExtraIdName: string | null; expiresAt: string | null; product: { id: string; name: string; size: string; category: string };
  reviewReason?: string | null;
};

interface InstructionsViewProps {
  instructions: CheckoutInstructions;
  status: string;
  fulfilled: boolean;
  refreshing: boolean;
  cancelling: boolean;
  currentStatus: { title: string; body: string };
  tokenSymbol: string;
  network: ReturnType<typeof networkConfig> | undefined;
  paymentOption: ReturnType<typeof cryptoOption> | undefined;
  copiedItem: 'address' | 'amount' | 'order' | null;
  copyAmount: () => Promise<void>;
  copyAddress: () => Promise<void>;
  copyOrderReference: () => Promise<void>;
  updatePaymentStatus: () => Promise<void>;
  cancelPayment: () => Promise<void>;
}

function formatMoney(value: number, currency = 'USD') {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 }).format(value);
}

export function InstructionsView({
  instructions,
  status,
  fulfilled,
  refreshing,
  cancelling,
  currentStatus,
  tokenSymbol,
  network,
  paymentOption,
  copiedItem,
  copyAmount,
  copyAddress,
  copyOrderReference,
  updatePaymentStatus,
  cancelPayment,
}: InstructionsViewProps) {
  const renderFulfilled = () => (
    <div className="flex flex-wrap gap-3">
      <Link href="/customer/evaluations" className="inline-flex min-h-12 items-center gap-2 bg-vornix-accent px-5 text-sm font-semibold text-vornix-ink">Open your evaluation <ArrowRight className="h-4 w-4" /></Link>
      <Link href="/customer/account" className="inline-flex min-h-12 items-center border border-vornix-border px-5 text-sm">Trading account</Link>
    </div>
  );

  const renderPaidOrTerminal = () => (
    <Link href={status === 'EXPIRED' || status === 'FAILED' ? '/public/products' : '/customer/payments'} className="inline-flex min-h-12 items-center gap-2 border border-vornix-border px-5 text-sm font-semibold">
      {status === 'EXPIRED' || status === 'FAILED' ? 'Browse account offers' : 'View purchase status'} <ArrowRight className="h-4 w-4" />
    </Link>
  );

  const renderTransferDetails = () => (
    <div className="border border-vornix-border bg-vornix-surface">
      <div className="flex items-center justify-between border-b border-vornix-border px-5 py-4">
        <div><p className="text-xs font-semibold uppercase tracking-[0.14em] text-vornix-text-tertiary">Transfer details</p><h2 className="mt-1 font-display text-xl">Send this amount</h2></div>
        <WalletCards className="h-5 w-5 text-vornix-accent" aria-hidden="true" />
      </div>
      <div className="space-y-5 p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="border border-vornix-border p-4">
            <p className="text-xs text-vornix-text-tertiary">Amount to send · programme fee {formatMoney(instructions.amount, instructions.currency)}</p>
            <p className="mt-2 break-all font-display text-2xl tabular-nums">{instructions.payAmount} <span className="text-base text-vornix-accent">{tokenSymbol}</span></p>
            <button onClick={() => void copyAmount()} className="mt-3 inline-flex min-h-10 items-center gap-2 border border-vornix-border px-3 text-sm font-semibold hover:bg-vornix-secondary-bg" aria-live="polite">
              {copiedItem === 'amount' ? <Check className="h-3.5 w-3.5 text-vornix-success" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedItem === 'amount' ? 'Amount copied' : 'Copy exact amount'}
            </button>
            <p className="mt-3 text-xs leading-5 text-vornix-text-secondary">
              {instructions.quoteDecimals === 2 ? 'Send exactly this amount. Checkout quotes are shown to cents; do not change or round it.' : 'This earlier payment request has a precise quoted amount. Send every digit shown; do not round it.'}
            </p>
          </div>
          <div className="border border-vornix-border p-4">
            <p className="text-xs text-vornix-text-tertiary">Token and network</p>
            <p className="mt-2 font-semibold">{tokenSymbol} · {instructions.network || cryptoOptionLabel(instructions.payCurrency)}</p>
            <p className="mt-1 text-xs text-vornix-text-secondary">Use this exact token and network. A transfer on another network cannot be matched automatically.</p>
            {paymentOption && paymentOption.token.contract && (
              <details className="mt-3 text-xs">
                <summary className="cursor-pointer font-medium text-vornix-text-secondary">Show token contract</summary>
                <code className="mt-2 block break-all text-[11px] text-vornix-text-tertiary">{paymentOption.token.contract}</code>
              </details>
            )}
          </div>
        </div>
        <div className="border-l-2 border-vornix-warning bg-vornix-background px-4 py-3" role="note">
          <p className="text-sm font-semibold text-vornix-foreground">Add network gas separately</p>
          <p className="mt-1 text-xs leading-5 text-vornix-text-secondary">Keep enough {network?.nativeAsset ?? 'ETH'} in your wallet for the network fee. Your wallet charges this separately on top of the amount above; the fee is not sent to VORNIX. Check it in your wallet before confirming.</p>
        </div>
        <CryptoAddressQr address={instructions.address} payinExtraId={instructions.payinExtraId} />
        <div className="space-y-3">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-vornix-text-tertiary">Receiving address</p>
              <button onClick={() => void copyAddress()} className="inline-flex min-h-10 items-center gap-2 border border-vornix-border px-3 text-sm font-semibold hover:bg-vornix-secondary-bg" aria-live="polite">
                {copiedItem === 'address' ? <Check className="h-3.5 w-3.5 text-vornix-success" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedItem === 'address' ? 'Address copied' : 'Copy address'}
              </button>
            </div>
            <code className="block break-all border border-vornix-border bg-vornix-background px-3 py-3 text-xs leading-5 text-vornix-foreground">{instructions.address}</code>
          </div>
          {instructions.payinExtraId && (
            <div className="mt-3">
              <p className="mb-1 text-xs text-vornix-text-tertiary">{instructions.payinExtraIdName || 'Payment memo / destination tag'}</p>
              <code className="block break-all border border-vornix-border bg-vornix-background px-3 py-3 text-sm">{instructions.payinExtraId}</code>
            </div>
          )}
          <button onClick={() => void copyOrderReference()} className="inline-flex min-h-10 items-center gap-2 border border-vornix-border px-3 text-sm font-semibold hover:bg-vornix-secondary-bg" aria-live="polite">
            {copiedItem === 'order' ? <Check className="h-3.5 w-3.5 text-vornix-success" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedItem === 'order' ? 'Order reference copied' : 'Copy order reference'}
          </button>
        </div>
        <div className="flex flex-col gap-2 border-t border-vornix-border pt-4 text-xs leading-5 text-vornix-text-secondary sm:flex-row sm:items-center sm:justify-between">
          <span className="inline-flex items-center gap-2"><Clock3 className="h-4 w-4" />{instructions.expiresAt ? `Send before ${new Date(instructions.expiresAt).toLocaleString()}` : 'Check the payment window before sending'}</span>
          <span>Order {instructions.orderId}</span>
        </div>
        <p className="mt-4 border-l-2 border-vornix-accent bg-vornix-background px-4 py-3 text-xs leading-5 text-vornix-text-secondary"><strong className="text-vornix-foreground">Network gas is extra.</strong> Keep {network?.nativeAsset ?? 'the network’s native coin'} in your wallet for its gas charge; send the quoted amount separately.</p>
        <p className="mt-3 text-xs leading-5 text-vornix-text-secondary">This order is paid directly to the VORNIX wallet. The same receiving address is used for orders; VORNIX checks the asset, network, amount, and payment time. Send once before expiry. If another open order has the same amount, we&apos;ll review it before assigning an account. If anything differs, contact Support before sending again. Trading accounts use simulated funds; no live capital is provided.</p>
      </div>
    </div>
  );

  return (
    <section className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_19rem]">
      <div className="space-y-7">
        <div className={`border-l-2 ${fulfilled ? 'border-vornix-success' : status === 'DISPUTED' ? 'border-vornix-error' : 'border-vornix-accent'} bg-vornix-surface px-5 py-5`}>
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-[0.14em] text-vornix-text-tertiary">{fulfilled ? 'Fulfilled' : 'Order status'}</p>
              <h2 className="mt-2 font-display text-2xl">{currentStatus.title}</h2>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-vornix-text-secondary">{currentStatus.body}</p>
            </div>
            <button onClick={() => void updatePaymentStatus()} disabled={refreshing} className="inline-flex min-h-10 shrink-0 items-center gap-2 border border-vornix-border px-3 text-xs font-semibold hover:bg-vornix-secondary-bg disabled:opacity-60">
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />Check status
            </button>
          </div>
          {!fulfilled && !['EXPIRED','FAILED','PAID','COMPLETED','DISPUTED','CANCELLED'].includes(status) && (
            <button onClick={() => void cancelPayment()} disabled={cancelling} className="inline-flex min-h-10 shrink-0 items-center gap-2 border border-red-500/60 px-3 text-xs font-semibold text-red-400 hover:bg-red-500/10 disabled:opacity-60">Cancel payment</button>
          )}
        </div>
        {instructions.reviewReason && ['PENDING', 'DISPUTED'].includes(status) && (
          <p role="alert" className="border-l-2 border-vornix-warning bg-vornix-surface px-4 py-3 text-sm leading-6 text-vornix-warning">{instructions.reviewReason}</p>
        )}
        {fulfilled ? renderFulfilled() : ['PAID', 'COMPLETED', 'EXPIRED', 'FAILED', 'DISPUTED', 'CANCELLED'].includes(status) ? renderPaidOrTerminal() : renderTransferDetails()}
      </div>
      <aside className="h-fit border-y border-vornix-border py-5">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-vornix-text-tertiary">Purchase summary</p>
        <p className="mt-4 font-display text-xl">{instructions.product.name}</p>
        <p className="mt-1 text-sm text-vornix-text-secondary">{instructions.product.size} · {instructions.product.category.replaceAll('_', ' ').toLowerCase()}</p>
        <div className="mt-6 flex justify-between gap-4 border-t border-vornix-border pt-4 text-sm">
          <span className="text-vornix-text-secondary">{instructions.resetOfEvaluationId ? 'Return offer fee' : 'Published fee'}</span>
          <strong className="tabular-nums">{formatMoney(instructions.amount, instructions.currency)}</strong>
        </div>
        {instructions.resetOfEvaluationId && (
          <Link href={`/customer/evaluations/${instructions.resetOfEvaluationId}`} className="mt-3 inline-block text-xs font-semibold text-vornix-accent hover:underline">Review previous evaluation</Link>
        )}
        <p className="mt-5 text-xs leading-5 text-vornix-text-tertiary">Trading accounts use simulated funds; no live capital is provided.</p>
        <Link href="/customer/support" className="mt-5 inline-block text-xs font-semibold underline underline-offset-4">Need help with this payment?</Link>
      </aside>
    </section>
  );
}

import { RefreshCw } from 'lucide-react';
