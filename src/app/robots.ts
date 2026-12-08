import type { MetadataRoute } from 'next';
import { publicLaunchUrl } from '@/lib/launch/public-site';

export default function robots(): MetadataRoute.Robots {
  const site = publicLaunchUrl();
  if (!site) return { rules: { userAgent: '*', disallow: '/' } };
  return {
    rules: {
      userAgent: '*', allow: '/',
      disallow: ['/admin/', '/customer/', '/api/', '/trader/', '/unauthorized/', '/public/login', '/public/register', '/public/forgot-password'],
    },
    sitemap: new URL('/sitemap.xml', site).toString(),
    host: site.origin,
  };
}
