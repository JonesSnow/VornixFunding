import type { CSSProperties } from 'react';
import type { Announcement } from '@prisma/client';
import Link from 'next/link';
import type { PublicPromotion } from '@/lib/promotions/public';
import { CopyOfferCode } from './CopyOfferCode';

type HomeAnnouncement = Pick<Announcement, 'id' | 'title' | 'body' | 'ctaHref' | 'ctaLabel'>;

function discountLabel(offer: PublicPromotion) {
  return offer.kind === 'PERCENTAGE' ? `${Number(offer.value)}% OFF` : `$${Number(offer.value).toFixed(2)} OFF`;
}

export function AnnouncementRibbon({ announcements, offers, referralEnabled }: { announcements: HomeAnnouncement[]; offers: PublicPromotion[]; referralEnabled: boolean }) {
  const itemCount = announcements.length + offers.length + Number(referralEnabled);
  if (!itemCount) return null;

  const renderRun = (duplicate: boolean) => <div className="vx-promo-run" aria-hidden={duplicate ? true : undefined}>
    {offers.map((offer) => <div className="vx-promo-item" key={`offer-${offer.id}`}>
      <span className="vx-promo-kind">OFFER</span>
      <strong>{discountLabel(offer)}</strong>
      <code>{offer.code}</code>
      {duplicate ? <span className="vx-offer-copy vx-promo-copy-placeholder">Copy code</span> : <CopyOfferCode code={offer.code} />}
    </div>)}
    {announcements.map((item) => <div className="vx-promo-item vx-promo-announcement" key={`announcement-${item.id}`}>
      <span className="vx-promo-kind">UPDATE</span>
      <span className="vx-promo-title" title={item.body}>{item.title}</span>
      {item.ctaHref && item.ctaLabel
        ? duplicate ? <span className="vx-promo-link">{item.ctaLabel} ↗</span> : <Link className="vx-promo-link" href={item.ctaHref}>{item.ctaLabel} ↗</Link>
        : null}
    </div>)}
    {referralEnabled && <div className="vx-promo-item vx-promo-announcement" key="referral-programme">
      <span className="vx-promo-kind">REFERRALS</span>
      <span className="vx-promo-title">Invite traders. Build your circle.</span>
      {duplicate ? <span className="vx-promo-link">Explore ↗</span> : <Link className="vx-promo-link" href="/public/offers">Explore ↗</Link>}
    </div>}
  </div>;

  return <section className="vx-promo-ticker" aria-label="Current VORNIX offers and announcements"
    style={{ '--vx-promo-duration': `${Math.max(18, itemCount * 10)}s` } as CSSProperties}>
    <div className="vx-promo-label"><span className="vx-promo-live-dot" aria-hidden="true" /> VORNIX / NOW</div>
    <div className="vx-promo-viewport"><div className="vx-promo-track">{renderRun(false)}{renderRun(true)}</div></div>
  </section>;
}
