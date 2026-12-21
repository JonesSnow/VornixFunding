import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { Container } from '@/components/layout/Container';
import { PublicShell } from '@/components/layout/PublicShell';

export const metadata: Metadata = {
  title: 'About the Firm',
  description: 'Learn about VORNIX Funding, a trading evaluation firm built around skill, discipline, transparent rules and consistent performance.',
  alternates: { canonical: '/about' },
};

export default function AboutPage() {
  return (
    <PublicShell>
      <section className="vx-paper about-market-intro">
        <Container className="grid gap-10 py-16 sm:py-24 lg:grid-cols-[0.86fr_1fr] lg:gap-20">
          <div><p className="vx-kicker">Our vision</p><h1 className="vx-content-title mt-5">Opportunity through skill.</h1></div>
          <div className="max-w-xl space-y-6 text-base leading-8 sm:text-lg">
            <p>At VORNIX, we envision a future where trading opportunities are defined by skill, discipline and consistency rather than the size of an individual’s personal capital.</p>
            <p>We aim to build a globally recognised trading evaluation ecosystem that empowers ambitious traders through accessible challenges, transparent rules, advanced technology and performance-based rewards.</p>
            <p>By combining innovation, accountability and a commitment to fairness, we aspire to redefine how trading talent is discovered, evaluated and rewarded.</p>
          </div>
        </Container>
      </section>
      <section className="vx-vision">
        <Container className="py-16 sm:py-24">
          <blockquote className="vx-content-title max-w-4xl">VORNIX is not just about reaching targets. It is about building traders, recognising potential and creating opportunities without limits.</blockquote>
        </Container>
      </section>
      <Container className="grid gap-8 py-16 sm:py-24 lg:grid-cols-2">
        <h2 className="vx-content-title">How we evaluate today</h2>
        <div className="max-w-xl space-y-5 leading-7 text-vornix-text-secondary">
          <p>Traders follow published objectives and loss limits. Recorded trading activity supports automated checks and evidence reviews.</p>
          <p>Live capital and reward transfers are inactive in the current demo release.</p>
          <Link href="/public/trading-rules" className="vx-text-link">Read the trading rules <ArrowUpRight size={16} aria-hidden="true" /></Link>
        </div>
      </Container>
    </PublicShell>
  );
}
