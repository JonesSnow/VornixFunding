import type { Metadata } from 'next';
import { ShieldAlert, Gauge, Lock } from 'lucide-react';
import { Container } from '@/components/layout/Container';
import { PageHeader, Eyebrow } from '@/components/design/editorial';

export const metadata: Metadata = {
  title: 'Trading Risk and Programme Information',
  description: 'Understand the risks, simulated trading environment and programme limits before joining a VORNIX Funding evaluation.',
  alternates: { canonical: '/public/risk' },
};

export default function RiskPage() {
  const risks = [
    {
      title: 'Simulated trading, not live markets',
      text: 'VORNIX evaluations use simulated trading accounts on MetaTrader 5. Prices, spreads, execution and slippage may differ from live markets. Results cannot predict live trading performance.',
      icon: Gauge,
    },
    {
      title: 'No guaranteed returns',
      text: 'Evaluation results are hypothetical. Passing an evaluation does not guarantee future trading success, and VORNIX does not promise any profit, payout or funded account outcome.',
      icon: ShieldAlert,
    },
    {
      title: 'Risk of loss',
      text: 'All trading involves risk of loss. Even in a simulated environment, violating daily loss limits, overall loss limits or prohibited strategy rules can result in failed evaluations or terminated accounts.',
      icon: Lock,
    },
  ];

  return (
    <Container>
      <section className="py-12 sm:py-20">
        <PageHeader
          eyebrow="Risk disclosure"
          title="Understand the risks before you buy."
          intro="Trading evaluations use simulated accounts. No live capital is provided and no returns are guaranteed. Read this disclosure before purchasing a programme."
          rule={false}
        />

        <div className="mt-16 grid gap-6 sm:grid-cols-1 lg:grid-cols-3">
          {risks.map((risk) => {
            const Icon = risk.icon;
            return (
              <div key={risk.title} className="vornix-card p-6 sm:p-8">
                <span aria-hidden="true" className="grid h-12 w-12 place-items-center rounded-md border border-vornix-accent/30 bg-vornix-accent/10">
                  <Icon className="h-5 w-5 text-vornix-accent" />
                </span>
                <h3 className="mt-6 text-base font-semibold text-vornix-foreground">{risk.title}</h3>
                <p className="mt-3 text-sm leading-7 text-vornix-text-secondary">{risk.text}</p>
              </div>
            );
          })}
        </div>

        <div className="mt-20 grid gap-12 border-t border-vornix-border pt-16 lg:grid-cols-[0.7fr_1fr] lg:gap-20">
          <div>
            <Eyebrow className="mb-4">Key points</Eyebrow>
            <h2 className="font-display text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">What to keep in mind</h2>
          </div>
          <ul className="max-w-2xl divide-y divide-vornix-border border-y border-vornix-border text-sm leading-7 text-vornix-text-secondary">
            <li className="py-6 flex gap-3">
              <span className="shrink-0 mt-1 h-2 w-2 rounded-full bg-vornix-accent" aria-hidden="true" />
              <span>Displayed account balances are simulated. They have no cash value and cannot be withdrawn.</span>
            </li>
            <li className="py-6 flex gap-3">
              <span className="shrink-0 mt-1 h-2 w-2 rounded-full bg-vornix-accent" aria-hidden="true" />
              <span>Profit-share schedules are stated in the rulebook, but reward transfers are not active yet.</span>
            </li>
            <li className="py-6 flex gap-3">
              <span className="shrink-0 mt-1 h-2 w-2 rounded-full bg-vornix-accent" aria-hidden="true" />
              <span>Verified account reports drive automated risk checks.</span>
            </li>
            <li className="py-6 flex gap-3">
              <span className="shrink-0 mt-1 h-2 w-2 rounded-full bg-vornix-accent" aria-hidden="true" />
              <span>Breaching daily or overall loss limits, or prohibited-strategy rules, can fail an evaluation or terminate an account.</span>
            </li>
          </ul>
        </div>

        <div className="mt-20 border-t border-vornix-border pt-12">
          <div className="vornix-surface rounded-lg border border-vornix-border p-6 sm:p-8">
            <Eyebrow className="mb-4 clean">Statutory-style warning</Eyebrow>
            <p className="text-sm leading-7 text-vornix-text-secondary italic">
              Trading financial derivatives involves significant risk of loss and is not suitable for all investors. VORNIX is not a broker, investment adviser or financial services provider. This application is in local development; simulated results are not indicative of future performance. Do not trade with money you cannot afford to lose.
            </p>
          </div>
        </div>
      </section>
    </Container>
  );
}
