import Link from 'next/link';
import { ArrowRight, ShieldCheck } from 'lucide-react';

export function PurchaseAccountButton({ productId, baseFee, currency, isAuthenticated, checkoutConfigured }: { productId: string; baseFee: number; currency: string; isAuthenticated: boolean; checkoutConfigured: boolean }) {
  const checkoutUrl = `/customer/checkout?productId=${encodeURIComponent(productId)}`;
  const loginUrl = `/public/login?callbackUrl=${encodeURIComponent(checkoutUrl)}`;
  const registerUrl = `/public/register?callbackUrl=${encodeURIComponent(checkoutUrl)}`;
  const formattedFee = new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(baseFee);

  return <div className="flex w-full max-w-md flex-col items-stretch gap-3">
    {isAuthenticated ? <Link href={checkoutUrl} className="group inline-flex min-h-12 items-center justify-center gap-2 rounded-md bg-vornix-accent px-6 text-sm font-semibold text-vornix-ink shadow-[0_1px_0_rgba(255,255,255,0.15)_inset] transition-colors hover:bg-vornix-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vornix-accent focus-visible:ring-offset-2 focus-visible:ring-offset-vornix-background">
      Buy this account
      <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
    </Link> : <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <Link href={loginUrl} className="group inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-md bg-vornix-accent px-5 text-sm font-semibold text-vornix-ink shadow-[0_1px_0_rgba(255,255,255,0.15)_inset] transition-colors hover:bg-vornix-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vornix-accent focus-visible:ring-offset-2 focus-visible:ring-offset-vornix-background">
        Sign in to buy this account
        <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
      </Link>
      <Link href={registerUrl} className="inline-flex min-h-12 items-center justify-center rounded-md border border-vornix-border-strong px-5 text-sm font-semibold text-vornix-foreground transition-colors hover:border-vornix-accent hover:text-vornix-accent">
        Create an account
      </Link>
    </div>}
    <div className="rounded-md border border-vornix-border bg-vornix-bg-secondary px-3.5 py-3">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-vornix-foreground">
        <ShieldCheck className="h-3.5 w-3.5 text-vornix-accent" aria-hidden="true" />
        Program fee: <span className="tabular">{formattedFee}</span>
      </p>
      <p className="mt-1.5 text-[11px] leading-5 text-vornix-text-tertiary">
        Payment options and discount codes are shown at checkout. Account access begins after payment confirmation, assignment and verification.
        {!checkoutConfigured && ' Crypto payment setup is in progress; checkout will show its current status.'}
      </p>
    </div>
  </div>;
}
