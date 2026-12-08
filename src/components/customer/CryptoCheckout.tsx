'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, Check, Clock3, ShieldCheck } from 'lucide-react';
import { allEnabledOptions, cryptoOption } from '@/lib/payments/crypto-options';
import { networkConfig } from '@/lib/payments/network-config';
import { InstructionsView } from './InstructionsView';
import { ProductView } from './ProductView';

type Stage = { id: string; name: string; stage: string; target: number; dailyLoss: number; overallLoss: number; overallLossType: string; tradingDays: number };
type Product = {
  id: string; name: string; description: string | null; category: string; size: string; currency: string; price: number;
  profitTarget: number | null; dailyDrawdown: number; maxLoss: number; overallLossType?: string; stages: Stage[];
};
type CheckoutInstructions = {
  orderId: string; resetOfEvaluationId?: string | null; provider?: string; paymentId: string; status: string; amount: number; currency: string; payAmount: string; quoteDecimals?: number;
  payCurrency: string; network: string | null; address: string; payinExtraId: string | null;
  senderAddress?: string | null;
  payinExtraIdName: string | null; expiresAt: string | null; product: { id: string; name: string; size: string; category: string };
  reviewReason?: string | null;
};
type CheckoutData = {
  product: Product; stockCount: number; cryptoEnabled: boolean; providerConfigured: boolean;
  returnOffer: { evaluationId: string; percent: number; baseAmount: number; amount: number; expiresAt: string; existingOrderId: string | null; existingOrderStatus: string | null; newEvaluationId: string | null } | null;
  currencies: string[]; paymentMode: 'disabled' | 'live'; checkout?: CheckoutInstructions;
};
type DiscountPreview = { code: string; currency: string; baseAmount: string; discountAmount: string; finalAmount: string };
type ComplimentaryReceipt = { orderId: string; fulfilled: boolean };

function createCheckoutKey(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function formatMoney(value: number, currency = 'USD') {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 }).format(value);
}

function statusCopy(status: string, fulfilled: boolean, directWallet: boolean, networkName?: string) {
  if (fulfilled) return { title: 'Account assigned', body: 'Your payment is confirmed. We have emailed your trading account details. Your progress will appear in your dashboard after activation.' };
  if (status === 'PAID' || status === 'COMPLETED') return { title: 'Payment confirmed · account preparation', body: 'Your payment is confirmed. We are preparing and verifying your trading account. We will email you when it is assigned; you do not need to pay again.' };
  if (status === 'CONFIRMED') return { title: 'Payment is confirming', body: 'The transfer has been seen. VORNIX will assign or prepare the account after final confirmation.' };
  if (status === 'UNDERPAID') return { title: 'Payment amount is short', body: 'The amount received is less than the quoted amount. Contact support before sending more.' };
  if (status === 'OVERPAID' || status === 'DISPUTED') return { title: 'Payment needs review', body: 'This payment does not match the expected order amount. Contact support before making another transfer.' };
  if (status === 'CANCELLED') return { title: 'Payment cancelled', body: 'This checkout is closed and no account will be assigned from it. If you already sent a transfer, VORNIX will review it through the original payment window; contact support from your payment history.' };
  if (status === 'EXPIRED' || status === 'FAILED') return { title: 'Payment window closed', body: 'This payment was not completed. Return to the offer page to start a new checkout.' };
  return directWallet
    ? { title: `Waiting for payment on ${networkName || 'the selected network'}`, body: 'Send the exact amount to the address shown. We will email you after payment is confirmed and your account is ready.' }
    : { title: 'Waiting for crypto payment', body: 'Follow the amount, asset, network and address shown for this earlier payment request. The payment service confirms its status before assignment.' };
}

export default function CryptoCheckout({ productId, orderId, resetEvaluationId }: { productId: string | null; orderId: string | null; resetEvaluationId: string | null }) {
  const [data, setData] = useState<CheckoutData | null>(null);
  const [selectedCurrency, setSelectedCurrency] = useState('');
  const [discountCode, setDiscountCode] = useState('');
  const [discountPreview, setDiscountPreview] = useState<DiscountPreview | null>(null);
  const [checkingDiscount, setCheckingDiscount] = useState(false);
  const [discountError, setDiscountError] = useState('');
  const [receipt, setReceipt] = useState<ComplimentaryReceipt | null>(null);
  const [instructions, setInstructions] = useState<CheckoutInstructions | null>(null);
  const [status, setStatus] = useState('CREATED');
  const [fulfilled, setFulfilled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const router = useRouter();
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState('');
  const cancelPayment = async () => {
    if (!instructions?.orderId || !confirm('Cancel this payment?')) return;
    setCancelling(true);
    setError('');
    try {
      const res = await fetch(`/api/customer/checkout/${instructions.orderId}`, { method: 'DELETE' });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof result.error === 'string' ? result.error : 'Payment could not be cancelled. Refresh and try again.');
      router.push('/customer/payments');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Payment could not be cancelled. Refresh and try again.');
      setCancelling(false);
    }
  };
  const [copiedItem, setCopiedItem] = useState<'address' | 'amount' | 'order' | null>(null);
  const idempotencyKey = useRef<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (orderId) {
        const response = await fetch(`/api/customer/checkout?orderId=${encodeURIComponent(orderId)}`, { credentials: 'include', cache: 'no-store' });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Payment instructions could not be loaded.');
        const quote = result.checkout as CheckoutInstructions;
        setInstructions(quote);
        setStatus(quote.status);
        return;
      }
      if (!productId) throw new Error('Choose a published account offer before checkout.');
      const query = new URLSearchParams({ productId });
      if (resetEvaluationId) query.set('resetEvaluationId', resetEvaluationId);
      const response = await fetch(`/api/customer/checkout?${query}`, { credentials: 'include', cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'The account offer could not be loaded.');
      const checkoutData = result as CheckoutData;
      setData(checkoutData);
      const available = allEnabledOptions();
      const first = checkoutData.currencies.find((c) => available.some((o) => o.code === c)) || checkoutData.currencies[0] || '';
      setSelectedCurrency(first);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Checkout could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [orderId, productId, resetEvaluationId]);

  useEffect(() => { void load(); }, [load]);

  const updatePaymentStatus = useCallback(async () => {
    if (!instructions) return;
    setRefreshing(true);
    try {
      const response = await fetch(`/api/customer/checkout/${encodeURIComponent(instructions.orderId)}`, { credentials: 'include', cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Payment status could not be checked.');
      if (result.instructions) setInstructions(result.instructions);
      setStatus(result.status);
      setFulfilled(Boolean(result.fulfilled));
      setError('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Payment status could not be checked.');
    } finally {
      setRefreshing(false);
    }
  }, [instructions]);

  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (!instructions || fulfilled || ['EXPIRED', 'FAILED', 'CANCELLED'].includes(status)) return;
    const timer = window.setInterval(() => { void updatePaymentStatus(); }, 12_000);
    return () => window.clearInterval(timer);
  }, [instructions, fulfilled, status, updatePaymentStatus]);

  async function createPayment() {
    const complimentary = Boolean(data && !data.returnOffer && discountPreview?.code === discountCode.trim().toUpperCase() && Number(discountPreview.finalAmount) === 0);
    if (!data || (!complimentary && !selectedCurrency)) return;
    setSubmitting(true);
    setError('');
    try {
      idempotencyKey.current ??= createCheckoutKey();
      const response = await fetch('/api/customer/checkout', {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(complimentary
          ? { productId: data.product.id, discountCode: discountPreview?.code, paymentMethod: 'PROMO_CODE', idempotencyKey: idempotencyKey.current }
          : { productId: data.product.id, resetEvaluationId: data.returnOffer?.evaluationId ?? undefined, payCurrency: selectedCurrency, discountCode: data.returnOffer ? undefined : discountCode.trim() || undefined, idempotencyKey: idempotencyKey.current }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 400 || response.status === 409 || response.status === 422 || (!complimentary && response.status >= 500)) idempotencyKey.current = null;
        throw new Error(result.error || 'Crypto payment could not be created.');
      }
      if (complimentary) {
        setReceipt(result.complimentaryOrder as ComplimentaryReceipt);
        return;
      }
      const quote = result.checkout as CheckoutInstructions;
      setInstructions(quote);
      setStatus(quote.status);
      window.history.replaceState(null, '', `/customer/checkout?orderId=${encodeURIComponent(quote.orderId)}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Crypto payment could not be created.');
    } finally {
      setSubmitting(false);
    }
  }

  async function checkDiscount() {
    if (!data || !discountCode.trim() || checkingDiscount || submitting) return;
    setCheckingDiscount(true);
    setDiscountError('');
    setDiscountPreview(null);
    try {
      const response = await fetch('/api/customer/checkout/discount', {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId: data.product.id, code: discountCode.trim() }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Discount code is unavailable.');
      setDiscountPreview(result as DiscountPreview);
    } catch (caught) {
      setDiscountError(caught instanceof Error ? caught.message : 'Discount code is unavailable.');
    } finally {
      setCheckingDiscount(false);
    }
  }

  async function copyAddress() {
    if (!instructions) return;
    try {
      await navigator.clipboard.writeText(instructions.address);
      setCopiedItem('address');
      window.setTimeout(() => setCopiedItem(null), 1800);
    } catch {
      setError('Clipboard access was unavailable. Select and copy the address manually.');
    }
  }

  async function copyAmount() {
    if (!instructions) return;
    try {
      await navigator.clipboard.writeText(instructions.payAmount);
      setCopiedItem('amount');
      window.setTimeout(() => setCopiedItem(null), 1800);
    } catch {
      setError('Clipboard access was unavailable. Select and copy the amount manually.');
    }
  }

  async function copyOrderReference() {
    if (!instructions) return;
    try {
      await navigator.clipboard.writeText(instructions.orderId);
      setCopiedItem('order');
      window.setTimeout(() => setCopiedItem(null), 1800);
    } catch {
      setError('Clipboard access was unavailable. Select and copy the order reference manually.');
    }
  }

  if (loading) return <div className="mx-auto max-w-6xl py-16 text-sm text-vornix-text-secondary" role="status">Preparing secure checkout…</div>;

  if (receipt) return <section className="mx-auto max-w-2xl border-t-2 border-vornix-success bg-vornix-surface p-6 sm:p-10" aria-labelledby="complimentary-receipt">
    <Check className="mb-5 h-7 w-7 text-vornix-success" aria-hidden="true" />
    <h1 id="complimentary-receipt" className="font-display text-3xl font-semibold">Complimentary order confirmed</h1>
    <p className="mt-3 text-sm leading-7 text-vornix-text-secondary">
      {receipt.fulfilled
        ? 'Your account has been assigned. Check your email for the login details.'
        : 'We are preparing your account and will email you when it is ready.'}
    </p>
    <dl className="my-6 grid gap-3 border-y border-vornix-border py-4 text-sm">
      <div>
        <dt className="text-vornix-text-tertiary">Order reference</dt>
        <dd className="break-all font-mono">{receipt.orderId}</dd>
      </div>
      <div>
        <dt className="text-vornix-text-tertiary">Total</dt>
        <dd>{formatMoney(0, data?.product.currency)}</dd>
      </div>
    </dl>
    <Link className="vx-action" href="/customer/payments">View purchases <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
  </section>;

  if (error && !data && !instructions) return (
    <main className="mx-auto max-w-5xl py-12">
      <Link href="/public/products" className="inline-flex items-center gap-2 text-sm text-vornix-text-secondary hover:text-vornix-foreground">
        <ArrowLeft className="h-4 w-4" />Back to offers
      </Link>
      <p role="alert" className="mt-8 border-l-2 border-vornix-error pl-4 text-vornix-error">{error}</p>
    </main>
  );

  const product = data?.product;
  const existingReturnLink = data?.returnOffer?.existingOrderId
    ? data.returnOffer.existingOrderStatus === 'FULFILLED' && data.returnOffer.newEvaluationId
      ? `/customer/evaluations/${data.returnOffer.newEvaluationId}`
      : `/customer/checkout?orderId=${encodeURIComponent(data.returnOffer.existingOrderId)}`
    : null;
  const existingReturnLabel = data?.returnOffer?.existingOrderStatus === 'FULFILLED' ? 'View your new evaluation'
    : data?.returnOffer?.existingOrderStatus === 'PAID' ? 'View account preparation' : 'Continue your existing checkout';

  const paymentOption = instructions ? cryptoOption(instructions.payCurrency) : (selectedCurrency ? cryptoOption(selectedCurrency) : undefined);
  const network = paymentOption ? networkConfig(paymentOption.network) : undefined;
  const isDirectWallet = Boolean(instructions && (instructions.provider === 'DIRECT_WALLET' || (!instructions.provider && cryptoOption(instructions.payCurrency))));
  const tokenSymbol = paymentOption ? paymentOption.token.symbol : instructions?.payCurrency?.toUpperCase() ?? 'USDC';
  const currentStatus = instructions?.reviewReason && ['PENDING', 'DISPUTED'].includes(status)
    ? { title: 'Transfer needs review', body: instructions.reviewReason }
    : statusCopy(status, fulfilled, isDirectWallet, network?.name);
  const appliedDiscount = discountPreview?.code === discountCode.trim().toUpperCase() ? discountPreview : null;
  const complimentary = Boolean(!data?.returnOffer && appliedDiscount && Number(appliedDiscount.finalAmount) === 0);

  return <main className="mx-auto max-w-6xl space-y-9 pb-12">
    <Link href={product ? '/public/products' : '/customer/payments'} className="inline-flex min-h-10 items-center gap-2 text-sm text-vornix-text-secondary hover:text-vornix-foreground"><ArrowLeft className="h-4 w-4" />{product ? 'Back to account offers' : 'Payment history'}</Link>
    <header className="flex flex-col gap-4 border-b border-vornix-border pb-7 md:flex-row md:items-end md:justify-between">
      <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-vornix-accent">{instructions?.resetOfEvaluationId || data?.returnOffer ? 'Personal return offer' : complimentary ? 'Complimentary offer' : 'Account checkout'}</p><h1 className="mt-3 font-display text-4xl font-medium tracking-[-0.04em] sm:text-5xl">{instructions ? 'Complete your payment' : data?.returnOffer ? 'Start a fresh evaluation' : 'Purchase your account'}</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-vornix-text-secondary">After your order is confirmed, we assign or prepare your trading account. We email your login details when it is ready, and you can follow progress in your dashboard.</p></div>
      <div className={`inline-flex w-fit items-center gap-2 border border-vornix-border px-3 py-2 text-xs uppercase tracking-[0.12em] ${instructions || complimentary || data?.cryptoEnabled ? 'text-vornix-accent' : 'text-vornix-warning'}`}>
        {instructions || complimentary || data?.cryptoEnabled ? <ShieldCheck className="h-4 w-4" aria-hidden="true" /> : <Clock3 className="h-4 w-4" aria-hidden="true" />}
        {instructions ? 'Payment instructions ready' : complimentary ? 'Complimentary order ready' : !data?.cryptoEnabled ? 'Payment temporarily unavailable' : 'Choose a payment network'}
      </div>
    </header>

    {error && <p role="alert" className="border-l-2 border-vornix-error pl-4 text-sm text-vornix-error">{error}</p>}

    {instructions && (
      <InstructionsView
        instructions={instructions}
        status={status}
        fulfilled={fulfilled}
        refreshing={refreshing}
        cancelling={cancelling}
        currentStatus={currentStatus}
        tokenSymbol={tokenSymbol}
        network={network}
        paymentOption={paymentOption}
        copiedItem={copiedItem}
        copyAmount={copyAmount}
        copyAddress={copyAddress}
        copyOrderReference={copyOrderReference}
        updatePaymentStatus={updatePaymentStatus}
        cancelPayment={cancelPayment}
      />
    )}
    {product && !instructions && (
      <ProductView
        product={product}
        data={data}
        appliedDiscount={appliedDiscount}
        complimentary={complimentary}
        existingReturnLink={existingReturnLink}
        existingReturnLabel={existingReturnLabel}
        discountCode={discountCode}
        discountPreview={discountPreview}
        discountError={discountError}
        setDiscountCode={setDiscountCode}
        setDiscountPreview={setDiscountPreview}
        setDiscountError={setDiscountError}
        checkingDiscount={checkingDiscount}
        submitting={submitting}
        checkDiscount={checkDiscount}
        selectedCurrency={selectedCurrency}
        setSelectedCurrency={setSelectedCurrency}
        paymentOption={paymentOption}
        network={network}
        tokenSymbol={tokenSymbol}
        formatMoney={formatMoney}
        idempotencyKey={idempotencyKey}
        createPayment={createPayment}
      />
    )}
  </main>;
}
