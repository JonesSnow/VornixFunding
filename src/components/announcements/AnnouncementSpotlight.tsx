import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { getActiveAnnouncements } from '@/lib/announcements/active';

export async function AnnouncementSpotlight({ audience = 'ALL' }: { audience?: 'ALL' | 'CUSTOMER' }) {
  const announcements = await getActiveAnnouncements(audience);
  if (!announcements.length) return null;
  return <section className="vx-announcements" aria-label="VORNIX announcements">
    {announcements.map((item, index) => <article className="vx-announcement" key={item.id}>
      <div className="vx-announcement-orbit" aria-hidden="true"><i /><i /><i /></div>
      <div className="vx-announcement-copy"><span className="vx-announcement-index">BROADCAST / {String(index + 1).padStart(2, '0')}</span>
        <h2>{item.title}</h2><p>{item.body}</p>
        {item.ctaHref && item.ctaLabel && <Link href={item.ctaHref}>{item.ctaLabel}<ArrowUpRight size={17} aria-hidden="true" /></Link>}
      </div>
    </article>)}
  </section>;
}
