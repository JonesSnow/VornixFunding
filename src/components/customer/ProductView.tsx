'use client';

import Link from 'next/link';
import { ArrowRight, LoaderCircle } from 'lucide-react';
import { allEnabledOptions, cryptoOption } from '@/lib/payments/crypto-options';
import { networkConfig } from '@/lib/payments/network-config';

type Stage = { id: string; name: string; stage: string; target: number; dailyLoss: number; overallLoss: number; overallLossType: string; tradingDays: number };
type Product = {
  id: string; name: string; description: string | null; category: string; size: string; currency: string; price: number;
  profitTarget: number | null; dailyDrawdown: number; maxLoss: number; overallLossType?: string; stages: Stage[];
};
type CheckoutData = {
  product: Product; cryptoEnabled: boolean; providerConfigured: boolean;
  returnOffer: { evaluationId: string; percent: number; baseAmount: number; amount: number; expiresAt: string; existingOrderId: string | null; existingOrderStatus: string | null; newEvaluationId: string | null } | null;
  currencies: string[]; paymentMode: 'disabled' | 'live';
};
type DiscountPreview = { code: string; currency: string; baseAmount: string; discountAmount: string; finalAmount: string };

interface ProductViewProps {
  product: Product;
  data: CheckoutData | null;
  appliedDiscount: DiscountPreview | null;
  complimentary: boolean;
  existingReturnLink: string | null;
  existingReturnLabel: string;
  discountCode: string;
  discountPreview: DiscountPreview | null;
  discountError: string;
  checkingDiscount: boolean;
  submitting: boolean;
  checkDiscount: () => Promise<void>;
  setDiscountCode: (code: string) => void;
  setDiscountPreview: (preview: DiscountPreview | null) => void;
  setDiscountError: (error: string) => void;
  selectedCurrency: string;
  setSelectedCurrency: (currency: string) => void;
  paymentOption: ReturnType<typeof cryptoOption> | undefined;
  network: ReturnType<typeof networkConfig> | undefined;
  tokenSymbol: string;
  formatMoney: (value: number, currency?: string) => string;
  idempotencyKey: React.MutableRefObject<string | null>;
  createPayment: () => Promise<void>;
}

function formatMoney(value: number, currency = 'USD') {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 }).format(value);
}

export function ProductView({
  product,
  data,
  appliedDiscount,
  complimentary,
  existingReturnLink,
  existingReturnLabel,
  discountCode,
  discountPreview,
  discountError,
  checkingDiscount,
  submitting,
  checkDiscount,
  setDiscountCode,
  setDiscountPreview,
  setDiscountError,
  selectedCurrency,
  setSelectedCurrency,
  paymentOption,
  network,
  formatMoney: formatMoneyProp,
  idempotencyKey,
  createPayment,
}: ProductViewProps) {
  const fm = formatMoneyProp || formatMoney;

  return (
    <section className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="space-y-7">
        <section className="border border-vornix-border bg-vornix-surface">
          <div className="flex flex-col gap-4 border-b border-vornix-border px-5 py-5 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-vornix-accent">{data?.returnOffer ? 'Fresh evaluation · personal offer' : 'Selected account'}</p>
              <h2 className="mt-2 font-display text-2xl">{product.name}</h2>
              <p className="mt-1 text-sm text-vornix-text-secondary">{product.size} · {product.category.replaceAll('_', ' ').toLowerCase()}</p>
            </div>
            <div className="text-right">
              {data?.returnOffer && <p className="text-sm text-vornix-text-tertiary line-through">{fm(data.returnOffer.baseAmount, product.currency)}</p>}
              <p className="font-display text-3xl tabular-nums">{fm(data?.returnOffer?.amount ?? (appliedDiscount ? Number(appliedDiscount.finalAmount) : product.price), product.currency)}</p>
            </div>
          </div>
          {data?.returnOffer && (
            <div className="border-b border-vornix-border px-5 py-4 text-sm leading-6 text-vornix-text-secondary">
              <p><strong className="text-vornix-foreground">{data.returnOffer.percent}% off your original programme fee.</strong> This offer expires {new Date(data.returnOffer.expiresAt).toLocaleString()}.</p>
              <p className="mt-1">Your failed evaluation and its recorded rule finding remain in your history. A successful new purchase assigns a different verified trading account.</p>
              <Link href={`/customer/evaluations/${data.returnOffer.evaluationId}`} className="mt-2 inline-block font-semibold text-vornix-accent hover:underline">Review previous evaluation</Link>
              {existingReturnLink && <p className="mt-2"><Link href={existingReturnLink} className="font-semibold text-vornix-accent hover:underline">{existingReturnLabel}</Link></p>}
            </div>
          )}
          <div className="grid gap-px bg-vornix-border sm:grid-cols-3">
            <div className="bg-vornix-surface p-4"><p className="text-xs text-vornix-text-tertiary">Daily loss limit</p><p className="mt-1 font-semibold">{product.stages[0]?.dailyLoss ?? product.dailyDrawdown}%</p></div>
            <div className="bg-vornix-surface p-4"><p className="text-xs text-vornix-text-tertiary">Overall loss limit</p><p className="mt-1 font-semibold">{product.stages[0]?.overallLoss ?? product.maxLoss}% · {(product.stages[0]?.overallLossType ?? product.overallLossType ?? 'STATIC').toLowerCase()}</p></div>
            <div className="bg-vornix-surface p-4"><p className="text-xs text-vornix-text-tertiary">Profit target</p><p className="mt-1 font-semibold">{product.stages[0]?.target ?? product.profitTarget ?? '—'}{product.stages[0]?.target !== undefined || product.profitTarget !== null ? '%' : ''}</p></div>
          </div>
          {product.stages.length > 0 && (
            <div className="divide-y divide-vornix-border border-t border-vornix-border px-5">
              <p className="py-4 text-xs font-semibold uppercase tracking-[0.14em] text-vornix-text-tertiary">Challenge stages</p>
              {product.stages.map((stage) => (
                <div key={stage.id} className="grid gap-2 py-3 text-sm sm:grid-cols-[minmax(8rem,0.7fr)_1fr] sm:items-baseline">
                  <span className="font-medium">{stage.name || `Stage ${stage.stage}`}</span>
                  <span className="text-xs leading-5 text-vornix-text-secondary">Target {stage.target}% · daily limit {stage.dailyLoss}% · overall {stage.overallLoss}% {stage.overallLossType.toLowerCase()} · {stage.tradingDays} minimum days</span>
                </div>
              ))}
            </div>
          )}
        </section>
        {!data?.returnOffer && (
          <form className="border border-vornix-border bg-vornix-panel p-5" onSubmit={(event) => { event.preventDefault(); void checkDiscount(); }}>
            <label htmlFor="discount-code" className="font-semibold">Discount code <span className="text-sm font-normal text-vornix-text-tertiary">(optional)</span></label>
            <div className="mt-3 flex gap-2">
              <input id="discount-code" value={discountCode} onChange={(event) => {
                idempotencyKey.current = null;
                setDiscountCode(event.target.value);
                setDiscountPreview(null);
                setDiscountError('');
              }} maxLength={32} autoComplete="off" autoCapitalize="characters" spellCheck={false}
                disabled={checkingDiscount || submitting} aria-invalid={Boolean(discountError)}
                aria-describedby={discountError ? 'discount-error' : 'discount-note'}
                className="h-12 min-w-0 flex-1 border border-vornix-border-strong bg-vornix-background px-3 text-sm"
                placeholder="Enter code" />
              <button type="submit" disabled={!discountCode.trim() || checkingDiscount || submitting} className="vx-action disabled:opacity-50">
                {checkingDiscount ? 'Checking…' : 'Apply'}
              </button>
            </div>
            {discountError
              ? <p id="discount-error" role="alert" className="mt-3 text-sm text-vornix-error">{discountError}</p>
              : <p id="discount-note" role="status" className="mt-3 text-sm text-vornix-text-secondary">{appliedDiscount
                ? appliedDiscount.code + ' applied. You save ' + fm(Number(appliedDiscount.discountAmount), appliedDiscount.currency) + '.'
                : 'A code that covers the full fee requires no wallet payment.'}</p>}
          </form>
        )}
        <section className="space-y-5 border-y border-vornix-border py-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-vornix-text-tertiary">Payment method</p>
            <h2 className="mt-2 font-display text-2xl">{complimentary ? 'Use your complimentary code' : 'Pay with crypto'}</h2>
            <p className="mt-2 text-sm leading-6 text-vornix-text-secondary">{complimentary ? 'Your applied code covers the full programme fee. No wallet or transfer is needed.' : 'Choose a token and network, then show your VORNIX payment address and QR. The next screen gives the exact amount and one-hour payment window. You can send from any compatible wallet; do not transfer until those instructions appear.'}</p>
          </div>
          
          {!complimentary && (
            !data?.cryptoEnabled ? (
              <div className="border-l-2 border-vornix-warning pl-4 text-sm leading-6 text-vornix-text-secondary">
                Payment options are temporarily unavailable. Please try again later or contact Support.
              </div>
            ) : (
              <div className="space-y-3">
              <label className="block space-y-2 text-xs font-semibold uppercase tracking-[0.1em] text-vornix-text-tertiary">
                <span>Token & network</span>
                <select value={selectedCurrency} onChange={(event) => { idempotencyKey.current = null; setSelectedCurrency(event.target.value); }} className="h-12 w-full border border-vornix-border bg-vornix-background px-3 text-sm font-medium normal-case tracking-normal text-vornix-foreground">
                    {allEnabledOptions().filter((o) => data.currencies.includes(o.code)).map((option) =>
                      <option key={option.code} value={option.code}>{option.label}</option>
                    )}
                   </select>
              </label>
              <p className="text-xs text-vornix-text-secondary">Confirm the token and network match the payment instructions before sending.</p>
              {paymentOption?.code === 'usdt-bsc' && (
                <p className="border-l-2 border-vornix-warning bg-vornix-background px-4 py-3 text-xs leading-5 text-vornix-text-secondary" role="note">
                  BNB Smart Chain uses Binance-Peg BSC-USD (18 decimals), not a direct Tether-issued token. Send only on BNB Smart Chain and confirm the token contract shown in your payment instructions.
                </p>
              )}
              <div className="border-l-2 border-vornix-warning bg-vornix-background px-4 py-3" role="note">
                <p className="text-sm font-semibold text-vornix-foreground">Network gas is extra</p>
                <p className="mt-1 text-xs leading-5 text-vornix-text-secondary">Keep enough {network?.nativeAsset ?? 'ETH'} in your wallet for the separate network fee. Check it in your wallet before confirming.</p>
              </div>
            </div>
            ))}
          <div className="flex flex-col gap-4 border-t border-vornix-border pt-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="max-w-lg text-xs leading-5 text-vornix-text-tertiary">{complimentary ? 'Confirm your order with no payment. We will email your account details when it is ready.' : 'The next screen shows your exact amount, wallet address and QR code. Your payment window lasts one hour. Check the token and network before sending.'}</p>
            {existingReturnLink ? (
              <Link href={existingReturnLink} className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 bg-vornix-accent px-5 text-sm font-semibold text-vornix-ink transition-colors hover:bg-vornix-accent-hover">
                {existingReturnLabel}<ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <button onClick={() => void createPayment()} disabled={submitting || (!data?.returnOffer && Boolean(discountCode.trim()) && !appliedDiscount) || (!complimentary && (!data?.cryptoEnabled || !selectedCurrency))} className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 bg-vornix-accent px-5 text-sm font-semibold text-vornix-ink transition-colors hover:bg-vornix-accent-hover disabled:cursor-not-allowed disabled:opacity-45">
                {submitting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
                {submitting ? 'Preparing instructions…' : !data?.returnOffer && Boolean(discountCode.trim()) && discountPreview?.code !== discountCode.trim().toUpperCase() ? 'Apply discount first' : complimentary ? 'Confirm complimentary order' : 'Show payment address & QR'}
                <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>
        </section>
      </div>
      <aside className="h-fit space-y-5 border-y border-vornix-border py-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-vornix-text-tertiary">Account delivery</p>
          <p className="mt-3 font-display text-2xl">Your trading account</p>
          <p className="mt-2 text-xs leading-5 text-vornix-text-secondary">After payment confirmation, we assign and verify a matching trading account. Follow its status in Purchases &amp; payments. Access begins after activation; preparation time may vary.</p>
        </div>
        <div className="border-t border-vornix-border pt-5">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-vornix-text-tertiary">{data?.returnOffer ? 'Your return offer' : 'Published fee'}</p>
          {data?.returnOffer ? (
            <>
              <p className="mt-2 text-sm text-vornix-text-tertiary line-through">{fm(data.returnOffer.baseAmount, product.currency)}</p>
              <p className="mt-1 font-display text-3xl tabular-nums">{fm(data.returnOffer.amount, product.currency)}</p>
              <p className="mt-1 text-xs text-vornix-success">{data.returnOffer.percent}% off · saved for this evaluation</p>
            </>
          ) : appliedDiscount ? (
            <>
              <p className="mt-2 text-sm text-vornix-text-tertiary line-through">{fm(Number(appliedDiscount.baseAmount), product.currency)}</p>
              <p className="mt-1 font-display text-3xl tabular-nums">{fm(Number(appliedDiscount.finalAmount), product.currency)}</p>
              <p className="mt-1 text-xs text-vornix-success">You save {fm(Number(appliedDiscount.discountAmount), product.currency)}</p>
            </>
          ) : (
            <p className="mt-2 font-display text-3xl tabular-nums">{fm(product.price, product.currency)}</p>
          )}
          <p className="mt-2 text-xs leading-5 text-vornix-text-tertiary">{complimentary ? 'No crypto transfer is required for this code.' : 'The wallet amount is shown to two decimal places. Check the token, network and available gas balance before sending.'}</p>
        </div>
        <div className="border-t border-vornix-border pt-5 text-xs leading-5 text-vornix-text-secondary">
          <p className="font-semibold text-vornix-foreground">What happens next</p>
          <ol className="mt-3 space-y-2">
            {complimentary ? (
              <>
                <li>1. Confirm your $0 order.</li>
                <li>2. We prepare your trading account and email your login details.</li>
              </>
            ) : (
              <>
                <li>1. Your exact amount and receiving wallet are shown.</li>
                <li>2. After payment confirmation, we prepare your trading account and email your login details.</li>
              </>
            )}
            <li>3. Your progress appears in your dashboard after activation.</li>
          </ol>
        </div>
        <Link href="/terms" className="inline-block text-xs underline underline-offset-4">Review purchase terms</Link>
      </aside>
    </section>
  );
}
