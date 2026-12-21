import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Container } from '@/components/layout/Container';
import { PageHeader } from '@/components/design/editorial';

export const metadata: Metadata = {
  title: 'Legal and Programme Notices',
  description: 'Read VORNIX Funding programme notices, privacy information, terms and published trading rules.',
  alternates: { canonical: '/public/legal' },
};

const documents = [
  { href: '/terms', label: 'Terms notice', description: 'Current programme and enrollment status.' },
  { href: '/privacy', label: 'Privacy notice', description: 'Data handled by the current development service.' },
  { href: '/public/trading-rules', label: 'Trading rules', description: 'Published programme rules and examples.' },
];

export default function LegalPage() {
  return (
    <Container>
      <section className="py-12 sm:py-20">
        <PageHeader
          eyebrow="Governance"
          title="Legal review comes before public release."
          intro="VORNIX is still in local development. The notices below describe the current application and are not a substitute for finalized legal terms or jurisdiction-specific advice."
        />

        <ul className="mt-2">
          {documents.map((document) => (
            <li key={document.href} className="border-b border-vornix-border">
              <Link href={document.href} className="group grid gap-3 py-6 transition-colors hover:bg-white/[0.02] sm:grid-cols-[0.65fr_1fr_auto] sm:items-center sm:px-2">
                <span className="font-semibold text-vornix-foreground group-hover:text-vornix-accent">{document.label}</span>
                <span className="text-sm leading-7 text-vornix-text-secondary">{document.description}</span>
                <ArrowRight className="h-4 w-4 text-vornix-accent transition-transform group-hover:translate-x-1" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-8 max-w-2xl text-sm leading-7 text-vornix-text-tertiary">Development checkout and evaluations are available. Reward transfers and live-capital arrangements are not enabled. Public launch requires separate approval and legal review.</p>
      </section>
    </Container>
  );
}
