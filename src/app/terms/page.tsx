import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Container } from '@/components/layout/Container';
import { PublicShell } from '@/components/layout/PublicShell';
import { PageHeader, Eyebrow } from '@/components/design/editorial';

export const metadata: Metadata = {
  title: 'Programme Terms and Service Details',
  description: 'Review current VORNIX Funding programme, payment, account assignment and evaluation service details.',
  alternates: { canonical: '/terms' },
};

const limits = [
  'Published programmes use direct-wallet checkout in the supported USDC and USDT token/network combinations shown at checkout. A paid order waits for preparation if no matching verified trading account is ready.',
  'Each checkout shows the exact token amount to two decimal places, network, receiving address and expiry. Send that amount using the exact token and network shown before expiry; late, partial or wrong-token transfers need manual review. Your wallet charges network gas separately. An optional sending-wallet address can help with payment review.',
  'Programme fees are intended to be final after payment. No self-service refund request is offered. Contact Support for a payment or delivery error, or a right under applicable law. Complete customer terms must be reviewed before public launch.',
  'VORNIX confirms an eligible on-chain transfer after the required confirmations for its selected network. It then assigns a matching verified trading account or prepares one for the paid order. Monitoring begins on assignment, and the first verified report activates the evaluation when checks pass.',
  'Trading accounts use simulated funds. No live capital is provided.',
  'Risk checks and stage progression use verified MT5 monitoring records; prohibited-strategy findings require evidence and review.',
  'The published reward schedule is not active in this release. Reward calculations, approvals and transfers are not enabled.',
];

export default function TermsPage() {
  return (
    <PublicShell>
      <Container>
        <section className="py-24 sm:py-32">
          <PageHeader
            eyebrow="Programme terms"
            title="Know what the app does today."
            intro="Program prices and trading rules are finalized in the VORNIX rulebook. This page describes the current app and is not a complete customer contract or legal terms of service."
            rule={false}
          />

          <div className="mt-16 grid gap-12 lg:grid-cols-[0.7fr_1fr] lg:gap-20">
            <div>
              <Eyebrow className="mb-4">Current limits</Eyebrow>
              <h2 className="font-display text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">What is available now</h2>
            </div>
            <ul className="max-w-2xl divide-y divide-vornix-border border-y border-vornix-border">
              {limits.map((item) => (
                <li key={item.slice(0, 24)} className="py-6 text-sm leading-7 text-vornix-text-secondary">{item}</li>
              ))}
            </ul>
          </div>

          <Link href="/public/legal" className="mt-10 group inline-flex min-h-12 items-center gap-2 text-sm font-semibold text-vornix-accent underline-offset-4 hover:underline">
            Review legal status <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </Link>
        </section>
      </Container>
    </PublicShell>
  );
}
