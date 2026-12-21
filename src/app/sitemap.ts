import type { MetadataRoute } from 'next';
import { publicLaunchUrl } from '@/lib/launch/public-site';

const pages = [
  '/', '/public/products', '/public/pricing', '/public/trading-rules', '/how-it-works',
  '/public/offers', '/public/risk', '/public/refund', '/public/legal',
  '/about', '/faq', '/contact', '/terms', '/privacy',
];

export default function sitemap(): MetadataRoute.Sitemap {
  const site = publicLaunchUrl();
  return site ? pages.map((page) => ({ url: new URL(page, site).toString() })) : [];
}
