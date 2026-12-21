import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { BackgroundCanvas } from '@/components/layout/BackgroundCanvas';
import { OpeningSequence } from '@/components/layout/OpeningSequence';
import { AnnouncementRibbon } from '@/components/promotions/AnnouncementRibbon';
import { Container } from '@/components/layout/Container';
import { PublicShell } from '@/components/layout/PublicShell';
import { buildCatalogueFramework } from '@/lib/products/public-framework';
import { entryFee, ProgramRow } from '@/components/products/ProgramFees';
import { getProducts } from '@/lib/products/management';
import { getActiveAnnouncements } from '@/lib/announcements/active';
import { getPublicPromotions, getPublicReferralProgramme } from '@/lib/promotions/public';

export const metadata: Metadata = {
  title: { absolute: 'VORNIX Funding | Prop Firm Trading Evaluations' },
  description: 'Explore VORNIX Funding prop firm trading evaluations. Compare account sizes, programme fees, stage targets and risk rules before you start.',
  alternates: { canonical: '/' },
};

const structuredData = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      name: 'VORNIX Funding',
      alternateName: 'VORNIX',
      url: 'https://www.vornixfunding.bond/',
      logo: 'https://www.vornixfunding.bond/brand/vornix-logo.svg',
    },
    {
      '@type': 'WebSite',
      name: 'VORNIX Funding',
      url: 'https://www.vornixfunding.bond/',
      inLanguage: 'en',
    },
  ],
};

export const dynamic = 'force-dynamic';

const steps = [
  ['Choose your account', 'Compare the fee, stage objectives and loss limits for the account size you want.'],
  ['Receive your account details', 'After payment confirmation, a matching verified trading account is assigned or prepared.'],
  ['Trade within the rules', 'Your dashboard shows recorded activity and your progress against the rules for your account.'],
];

export default async function HomePage() {
  const products = await getProducts().catch(() => []);
  const programs = buildCatalogueFramework(products);
  const accounts = programs.flatMap((program) => program.accounts);
  const entry = entryFee(accounts);
  const currencies = [...new Set(accounts.map((account) => account.currency))].join(', ');
  const hasPublished = accounts.some((account) => account.isPublished);
  const [announcements, offers, referral] = await Promise.all([getActiveAnnouncements('ALL', null), getPublicPromotions(null), getPublicReferralProgramme()]);

  return (
    <div className="vx-home">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, '\\u003c') }} />
      <OpeningSequence />
      <PublicShell>
        <section className="home-hero" aria-labelledby="home-title">
          <BackgroundCanvas />
          <Container className="home-hero-content">
            <div className="home-intro">
              <h1 id="home-title">Make trading<br />your profession<span className="home-title-stop">.</span></h1>
              <p className="home-lede">The size of your own account should not define your opportunity. Show your skill on MT5, trade to clear rules, and build a record that speaks for itself.</p>
              <div className="home-actions">
                <Link className="home-primary" href="/public/products">Explore programmes <ArrowRight size={17} aria-hidden="true" /></Link>
                <Link className="home-secondary" href="/how-it-works">How VORNIX works <ArrowUpRight size={16} aria-hidden="true" /></Link>
              </div>
              <p className="home-entry"><span>{entry.label}</span> <strong>{entry.value}</strong><span>· Clear rules at every stage</span></p>
              <AnnouncementRibbon announcements={announcements} offers={offers} referralEnabled={referral.signupEnabled || referral.telegramEnabled} />
            </div>
            <div className="home-hero-caption" aria-hidden="true"><span>VORNIX / TRADING EVALUATIONS</span><span>SKILL · DISCIPLINE · CONSISTENCY</span></div>
          </Container>
        </section>

        <section className="home-proof" aria-label="The VORNIX approach">
          <Container className="home-proof-grid">
            <p><strong>Choose deliberately</strong><span>Compare the fee, stage objectives, and loss limits before committing.</span></p>
            <p><strong>Trade with clarity</strong><span>Each programme has published terms and monitored progress.</span></p>
            <p><strong>Build your record</strong><span>See your trading activity, risk status, and next objective in one place.</span></p>
          </Container>
        </section>

        <section id="programs" className="home-catalogue" data-program-showcase aria-labelledby="programs-title">
          <Container>
            <div className="home-catalogue-heading">
              <div><h2 id="programs-title">Choose your path.</h2><p>Four ways to start. Open a programme, compare sizes, and read its full terms.</p></div>
              <span className="home-currency">Fees in {currencies}</span>
            </div>
            {!hasPublished && <p className="home-catalogue-note" role="status">These programmes are coming soon. Review the account sizes, starting fees and rules before launch.</p>}
            <div className="home-programs">{programs.map((program) => <ProgramRow key={program.id} program={program} />)}</div>
            <Link href="/public/trading-rules" className="home-rulebook">Read the trading rules <ArrowUpRight size={16} aria-hidden="true" /></Link>
          </Container>
        </section>

        <section className="home-process" aria-labelledby="process-title">
          <Container className="home-process-grid">
            <div className="home-process-lead"><p className="home-section-index">02 / THE JOURNEY</p><h2 id="process-title">A clear route from the first decision.</h2><p>Every stage is visible before you begin. Your account and dashboard carry the same rules through the journey.</p><Link href="/how-it-works" className="home-secondary">Explore the process <ArrowUpRight size={15} aria-hidden="true" /></Link></div>
            <div className="home-process-panel"><ol>{steps.map(([title, description], index) => <li key={title}><span aria-hidden="true">{String(index + 1).padStart(2, '0')}</span><div><h3>{title}</h3><p>{description}</p></div></li>)}</ol></div>
          </Container>
        </section>

        <section className="home-vision" aria-labelledby="vision-title">
          <Container className="home-vision-grid">
            <div><p className="home-section-index">03 / WHY VORNIX</p><h2 id="vision-title">Opportunity through skill.</h2></div>
            <div><p>We want traders around the world to have a fair way to show their skill, discipline and consistency as they pursue trading as a profession.</p>
              <Link href="/about" className="home-secondary">Our vision <ArrowUpRight size={15} aria-hidden="true" /></Link></div>
          </Container>
        </section>
      </PublicShell>
    </div>
  );
}
