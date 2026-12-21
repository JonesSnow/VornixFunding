import type { Metadata } from 'next';
import { Container } from '@/components/layout/Container';
import { PublicShell } from '@/components/layout/PublicShell';
import { PageHeader, Eyebrow } from '@/components/design/editorial';

export const metadata: Metadata = {
  title: 'Privacy Information',
  description: 'Learn how VORNIX Funding handles account, purchase, support and trading records.',
  alternates: { canonical: '/privacy' },
};

const dataItems = [
  ['Account records', 'Name, email address and a password hash for registered accounts.'],
  ['Operational records', 'Support requests, audit events and session-related data created while using the application.'],
  ['Trading records', 'Assigned account details, positions, deals and account updates used to track evaluation progress.'],
  ['Purchase records', 'Order totals, discount use, payment token and network, public wallet addresses, on-chain transaction reference and payment status needed to complete and support a purchase.'],
];

export default function PrivacyPage() {
  return (
    <PublicShell>
      <Container>
        <section className="py-24 sm:py-32">
          <PageHeader
            eyebrow="Privacy · development notice"
            title="How your data is handled."
            intro="This describes the current development app. It is not a finalized privacy policy for a public service."
            rule={false}
          />

          <div className="mt-16 grid gap-12 lg:grid-cols-[0.7fr_1fr] lg:gap-20">
            <div>
              <Eyebrow className="mb-4">Data in this service</Eyebrow>
              <h2 className="font-display text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">Data categories</h2>
            </div>
            <ul className="max-w-2xl divide-y divide-vornix-border border-y border-vornix-border">
              {dataItems.map(([title, detail]) => (
                <li key={title} className="py-6">
                  <h3 className="font-semibold text-vornix-foreground">{title}</h3>
                  <p className="mt-2 text-sm leading-7 text-vornix-text-secondary">{detail}</p>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-20 max-w-3xl border-t border-vornix-border pt-12">
            <Eyebrow className="mb-4">Storage and delivery</Eyebrow>
            <h2 className="font-display text-3xl font-semibold tracking-[-0.03em]">How records are handled</h2>
            <p className="mt-4 text-sm leading-7 text-vornix-text-secondary">The current development service stores records in PostgreSQL hosted by Neon; local backups may also contain copies. Account passwords are stored as hashes, while trading account passwords are encrypted in the application database. Trading account login details are sent to the verified customer by email.</p>
            <p className="mt-6 text-sm leading-7 text-vornix-text-secondary">Supported USDC and USDT payments go directly to the VORNIX receiving wallet on the selected network. Public blockchain transfers can be viewed by anyone. VORNIX does not store wallet private keys or recovery phrases. Identity-document collection is not available in this build; do not send identity documents through Support.</p>
          </div>
        </section>
      </Container>
    </PublicShell>
  );
}
