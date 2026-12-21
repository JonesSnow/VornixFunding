import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Container } from '@/components/layout/Container';
import { PageHeader, Eyebrow } from '@/components/design/editorial';

export const metadata: Metadata = {
  title: 'Refund Policy and Payment Support',
  description: 'Review VORNIX Funding’s fee policy and find out how to contact Support about payment or account delivery errors.',
  alternates: { canonical: '/public/refund' },
};

export default function RefundPage() {
  return (
    <Container>
      <section className="py-12 sm:py-20">
        <PageHeader
          eyebrow="Refund policy"
          title="Refunds are not self-service."
          intro="Programme fees are intended to be final after payment. Contact Support for a payment or delivery error, or for any right under applicable law."
          rule={false}
        />

        <div className="mt-16 grid gap-12 lg:grid-cols-[0.7fr_1fr] lg:gap-20">
          <div>
            <Eyebrow className="mb-4">Current policy</Eyebrow>
            <h2 className="font-display text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">What is available now</h2>
          </div>
          <ul className="max-w-2xl divide-y divide-vornix-border border-y border-vornix-border">
            <li className="py-6 text-sm leading-7 text-vornix-text-secondary">
              Fees are intended to be final once payment is confirmed on-chain. There is no self-service refund button in this development release.
            </li>
            <li className="py-6 text-sm leading-7 text-vornix-text-secondary">
              If a paid order cannot be fulfilled immediately because no matching verified trading account is available, the order waits in the preparation queue rather than being cancelled automatically.
            </li>
            <li className="py-6 text-sm leading-7 text-vornix-text-secondary">
              For a payment or delivery error — or any refund right under applicable law — contact Support. Complete customer terms must be reviewed before public launch.
            </li>
            <li className="py-6 text-sm leading-7 text-vornix-text-secondary">
              Account balances are simulated and are not purchased or transferred to the trader. Programme fees cover access to the evaluation service.
            </li>
          </ul>
        </div>

        <div className="mt-20 border-t border-vornix-border pt-12">
          <div className="vornix-surface rounded-lg border border-vornix-border p-6 sm:p-8">
            <Eyebrow className="mb-4 clean">Need help</Eyebrow>
            <h3 className="font-display text-xl font-semibold text-vornix-foreground">Contact Support</h3>
            <p className="mt-3 text-sm leading-7 text-vornix-text-secondary">
              If you believe a payment was sent in error or your order was not fulfilled, reach out to Support with your on-chain transaction reference and receiving wallet address.
            </p>
            <Link href="/customer/support" className="mt-6 inline-flex min-h-12 items-center gap-2 text-sm font-semibold text-vornix-accent underline-offset-4 hover:underline">
              Open a support ticket
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>
    </Container>
  );
}
