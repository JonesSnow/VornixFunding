import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight, Check, Users } from 'lucide-react';
import { Container } from '@/components/layout/Container';
import { getActiveAnnouncements } from '@/lib/announcements/active';
import { getPublicReferralProgramme } from '@/lib/promotions/public';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Referral Programme',
  description: 'Learn how VORNIX Funding referrals work, track verified signups and review community reward requirements.',
  alternates: { canonical: '/public/offers' },
};

export default async function ReferralProgramPage() {
  const [referral, announcements] = await Promise.all([
    getPublicReferralProgramme(),
    getActiveAnnouncements('ALL', 6),
  ]);

  return (
    <main className="vx-referral-page">
      <Container>
        <header className="vx-referral-intro">
          <p className="vx-referral-eyebrow">VORNIX / TRADER COMMUNITY</p>
          <h1>Progress is stronger when it is shared.</h1>
          <p>{referral.signupEnabled
            ? 'Invite people who take trading seriously. A website referral counts when the new member creates an account and verifies their email. They do not need to make a purchase.'
            : 'Website referral tracking is paused by VORNIX. You can still create a profile, but invite signups will not be attributed until tracking resumes.'}</p>
          <div className="vx-referral-actions">
            <Link href="/public/register" className="vx-referral-primary">Create a profile <ArrowRight size={16} aria-hidden="true" /></Link>
            <Link href="/customer/referrals" className="vx-referral-secondary">Open my referral dashboard <ArrowUpRight size={15} aria-hidden="true" /></Link>
          </div>
        </header>

        <section className="vx-referral-paths" aria-label="How VORNIX referrals work">
          <article className="vx-referral-path">
            <span className="vx-referral-number">01 / WEBSITE INVITES</span>
            <h2>Share your personal link.</h2>
            <p>Find your link in the trader dashboard and share it with someone who may want to join VORNIX.</p>
            <div className="vx-referral-detail">{referral.signupEnabled ? <Check size={16} aria-hidden="true" /> : <span aria-hidden="true">—</span>}<span>{referral.signupEnabled ? 'Counts after email verification' : 'Referral tracking is paused'}</span></div>
            <div className="vx-referral-detail"><Check size={16} aria-hidden="true" /><span>No purchase required</span></div>
            <p className="vx-referral-fineprint">Website invites currently track verified registrations; no cash commission is configured for this path.</p>
          </article>

          <article className="vx-referral-path vx-referral-community">
            <span className="vx-referral-number">02 / TELEGRAM COMMUNITY</span>
            <h2>Help the community grow.</h2>
            <p>Invite unique members using the personal Telegram link in your dashboard. VORNIX counts only joins verified by its community bot.</p>
            <div className="vx-referral-target"><Users size={19} aria-hidden="true" /><strong>{referral.telegramTarget}</strong><span>verified members per milestone</span></div>
            <p className="vx-referral-fineprint">
              {referral.telegramEnabled
                ? 'After the verified milestone, an admin reviews the reward and grants your 5K account order. You can track preparation, assignment and evaluation status in your dashboard.'
                : 'The community reward is not active yet. The bot and group must be connected by an admin before verified invites can count.'}
            </p>
          </article>
        </section>

        <section className="vx-referral-steps" aria-labelledby="referral-steps-title">
          <div><p className="vx-referral-eyebrow">CLEAR FROM THE START</p><h2 id="referral-steps-title">Three steps. No purchase condition.</h2></div>
          <ol>
            <li><span>01</span><p>Create your VORNIX profile and copy your personal referral link.</p></li>
            <li><span>02</span><p>Your invitee registers and verifies their email, or joins through your verified Telegram invite.</p></li>
            <li><span>03</span><p>Track verified website signups and community progress in your referral dashboard.</p></li>
          </ol>
        </section>

        {announcements.length > 0 && <section className="vx-referral-updates" aria-labelledby="referral-updates-title">
          <div className="vx-referral-section-head"><div><p className="vx-referral-eyebrow">VORNIX / UPDATES</p><h2 id="referral-updates-title">Community notices</h2></div><Link href="/">Back to VORNIX <ArrowUpRight size={15} aria-hidden="true" /></Link></div>
          <div className="vx-referral-notices">{announcements.map((item) => <article key={item.id}><h3>{item.title}</h3><p>{item.body}</p>{item.ctaHref && item.ctaLabel && <Link href={item.ctaHref}>{item.ctaLabel} <ArrowUpRight size={14} aria-hidden="true" /></Link>}</article>)}</div>
        </section>}
      </Container>
    </main>
  );
}
