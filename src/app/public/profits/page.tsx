import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Container } from '@/components/layout/Container';
import { PageHeader, Eyebrow } from '@/components/design/editorial';
import { getRulebookCatalogue } from '@/lib/products/rulebook';
import { ProductCategory } from '@/types';

function amount(value: unknown): string {
  return typeof value === 'number' ? String(value) : '—';
}

export default function ProfitsPage() {
  const products = getRulebookCatalogue();
  const paths = [ProductCategory.BEGINNER, ProductCategory.PRO, ProductCategory.EXPERT, ProductCategory.DIRECT_FUNDED]
    .map((category) => products.find((product) => product.category === category))
    .filter((product): product is NonNullable<typeof product> => Boolean(product));

  return (
    <Container>
      <section className="py-12 sm:py-20">
        <PageHeader
          eyebrow="Reward terms · finalized rulebook"
          title="Your share is clear before you begin."
          intro="These are the current programme reward terms. Reward calculations, approvals and transfers are not active yet."
        />

        <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {paths.map((product) => {
            const payout = product.terms.payout as Record<string, unknown>;
            return <div key={product.category} className="vornix-card p-6">
            <p className="text-xs font-semibold text-vornix-text-secondary">{product.category === ProductCategory.DIRECT_FUNDED ? 'Direct-Funded' : product.category.charAt(0) + product.category.slice(1).toLowerCase()}</p>
            <p className="mt-3 font-display text-4xl font-semibold tabular text-vornix-accent">{product.rewardShare}%</p>
            <p className="mt-2 text-sm text-vornix-text-secondary">Listed trader share</p>
            <p className="mt-5 border-t border-vornix-border pt-4 text-xs leading-6 text-vornix-text-secondary">First review after {amount(payout.firstPayoutAfterCalendarDays)} days{product.category === ProductCategory.DIRECT_FUNDED ? ` and ${amount(payout.minimumTradingDaysBeforeFirstPayout)} qualifying days` : ''}. Every {amount(payout.intervalCalendarDays)} days thereafter; ${amount(payout.minimumAmount)} minimum.</p>
          </div>;
          })}
        </div>

        <div className="mt-8 hidden overflow-hidden rounded-lg border border-vornix-border md:block">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[580px] text-left">
              <caption className="sr-only">VORNIX reward split and payout timing</caption>
              <thead className="bg-[#0A0E1A]/25 text-[10px] font-semibold uppercase tracking-[0.14em] text-vornix-text-tertiary">
                <tr>
                  <th scope="col" className="px-5 py-3.5 font-medium">Program path</th>
                  <th scope="col" className="px-5 py-3.5 font-medium">Trader share</th>
                  <th scope="col" className="px-5 py-3.5 font-medium">First eligibility review</th>
                  <th scope="col" className="px-5 py-3.5 font-medium">Listed interval</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-vornix-border text-sm">
                {paths.map((product) => {
                  const payout = product.terms.payout as Record<string, unknown>;
                  return <tr key={product.category} className="transition-colors hover:bg-white/[0.02]">
                    <th scope="row" className="px-5 py-5 font-semibold text-vornix-foreground">{product.category === ProductCategory.DIRECT_FUNDED ? 'Direct-Funded' : product.category.charAt(0) + product.category.slice(1).toLowerCase()}</th>
                    <td className="px-5 py-5 font-semibold tabular text-vornix-accent">{product.rewardShare}%</td>
                    <td className="px-5 py-5 text-vornix-text-secondary">After {amount(payout.firstPayoutAfterCalendarDays)} days{product.category === ProductCategory.DIRECT_FUNDED ? ` and ${amount(payout.minimumTradingDaysBeforeFirstPayout)} qualifying trading days` : ''}</td>
                    <td className="px-5 py-5 text-vornix-text-secondary">Every {amount(payout.intervalCalendarDays)} days · ${amount(payout.minimumAmount)} minimum</td>
                  </tr>;
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="mt-14 grid gap-10 border-t border-vornix-border pt-12 lg:grid-cols-[0.7fr_1fr] lg:gap-16">
          <div>
            <Eyebrow className="mb-4">Payout eligibility</Eyebrow>
            <h2 className="font-display text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">What must be true first.</h2>
          </div>
          <div className="max-w-2xl space-y-4 text-base leading-8 text-vornix-text-secondary">
            <p>The account must be active, its trading data reconciled, payout details verified, and the calculation auditable. There must be no unresolved hard breach. Identity verification is required before the first payout.</p>
            <p>Direct-Funded also has a 30% best-day condition. If one profitable day exceeds that share of total net profit, the account remains active; additional qualifying profit can restore payout eligibility.</p>
            <p>Reward shares describe the published model. VORNIX does not currently promise or process payouts through this app.</p>
            <Link href="/public/products" className="group inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-vornix-accent underline-offset-4 hover:underline">
              Compare programs and fees <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>
    </Container>
  );
}
