import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { Container } from '@/components/layout/Container';
import { PageHeader } from '@/components/design/editorial';
import { ProgramRow } from '@/components/products/ProgramFees';
import { getProducts } from '@/lib/products/management';
import { buildCatalogueFramework } from '@/lib/products/public-framework';

export const metadata: Metadata = {
  title: 'Prop Firm Challenge Fees and Prices',
  description: 'Review VORNIX Funding evaluation account fees, sizes, stages and discount eligibility before checkout.',
  alternates: { canonical: '/public/pricing' },
};

export const dynamic = 'force-dynamic';

export default async function PricingPage() {
  const products = await getProducts().catch(() => []);
  const programs = buildCatalogueFramework(products);
  const published = programs.flatMap(program => program.accounts).filter(account => account.isPublished);
  return <>
    <Container className="py-10 sm:py-16">
      <PageHeader eyebrow="Evaluation fees" title="Account sizes and entry fees."
        intro="Choose a size to review the trading objectives and start checkout. The fee is paid once per evaluation. A full discount brings it to zero." />
    </Container>
    <section className="home-catalogue" aria-label="Evaluation fee schedule">
      <Container>
        <div className="home-catalogue-heading">
          <div><h2>Compare programme fees</h2><p>{published.length ? published.length + ' published account options. Each fee is listed in its offer currency.' : 'These programmes are coming soon. Starting fees are shown below.'}</p></div>
        </div>
        <div className="home-programs">{programs.map(program => <ProgramRow key={program.id} program={program} expanded />)}</div>
        <Link className="home-rulebook" href="/public/trading-rules">Read the full rulebook <ArrowUpRight size={16} aria-hidden="true" /></Link>
      </Container>
    </section>
    <Container className="py-10 text-sm leading-7 text-vornix-text-secondary">
      <p className="max-w-3xl">Once your order is confirmed, VORNIX assigns a matching verified trading account. If matching stock needs preparation, you can follow the order in your dashboard. Reward transfers are currently inactive.</p>
    </Container>
  </>;
}
