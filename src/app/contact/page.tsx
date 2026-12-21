import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Container } from '@/components/layout/Container';
import { PublicShell } from '@/components/layout/PublicShell';
import { PageHeader, Eyebrow } from '@/components/design/editorial';

export const metadata: Metadata = {
  title: 'Contact Support',
  description: 'Contact VORNIX Funding for help with account access, orders, payment status or trading evaluation questions.',
  alternates: { canonical: '/contact' },
};

export default function ContactPage() {
  return (
    <PublicShell>
      <Container>
        <section className="py-24 sm:py-32">
          <PageHeader
            eyebrow="Support"
            title="Support for the work in progress."
            intro="VORNIX is in local development. There is no staffed 24-hour support desk or published response-time guarantee."
            rule={false}
          />

          <div className="mt-16 grid gap-12 lg:grid-cols-[0.7fr_1fr] lg:gap-20">
            <div>
              <Eyebrow className="mb-4">For signed-in testers</Eyebrow>
              <h2 className="font-display text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">Getting help</h2>
            </div>
            <div className="max-w-2xl space-y-6 text-base leading-8 text-vornix-text-secondary">
              <p>Customer accounts can submit and review support requests from the dashboard. Access requires a registered customer account.</p>
              <Link href="/public/login" className="mt-4 inline-flex min-h-12 items-center gap-2 text-sm font-semibold text-vornix-accent underline-offset-4 hover:underline">
                Sign in to open support <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </Link>
              <div className="mt-6 rounded-lg border border-vornix-border bg-vornix-surface p-6">
                <p className="text-sm leading-7 text-vornix-text-secondary">
                  Do not send real broker passwords, payment details or identity documents through this development application. MT5 credentials, when used, must belong to demo accounts only.
                </p>
              </div>
            </div>
          </div>
        </section>
      </Container>
    </PublicShell>
  );
}
