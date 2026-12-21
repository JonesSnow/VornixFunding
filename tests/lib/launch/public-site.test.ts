import { afterEach, describe, expect, it, vi } from 'vitest';
import { publicLaunchUrl } from '@/lib/launch/public-site';
import robots from '@/app/robots';
import sitemap from '@/app/sitemap';

afterEach(() => vi.unstubAllEnvs());

describe('public launch indexing', () => {
  it('keeps local and temporary preview sites out of search results', () => {
    expect(publicLaunchUrl({ VORNIX_PUBLIC_LAUNCH: 'true', NEXT_PUBLIC_APP_URL: 'http://localhost:3002' } as NodeJS.ProcessEnv)).toBeNull();
    expect(publicLaunchUrl({ VORNIX_PUBLIC_LAUNCH: 'true', NEXT_PUBLIC_APP_URL: 'https://vornix-preview.vercel.app' } as NodeJS.ProcessEnv)).toBeNull();
    vi.stubEnv('VORNIX_PUBLIC_LAUNCH', '');
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'http://localhost:3002');
    expect(robots().rules).toEqual({ userAgent: '*', disallow: '/' });
    expect(sitemap()).toEqual([]);
  });

  it('lists only public pages after an explicit HTTPS launch', () => {
    vi.stubEnv('VORNIX_PUBLIC_LAUNCH', 'true');
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://vornix.example');
    expect(sitemap().map((page) => page.url)).toContain('https://vornix.example/public/products');
    expect(sitemap().map((page) => page.url)).toContain('https://vornix.example/public/risk');
    expect(sitemap().map((page) => page.url)).toContain('https://vornix.example/public/refund');
    expect(sitemap().some((page) => page.url.includes('/customer/'))).toBe(false);
    expect(robots().sitemap).toBe('https://vornix.example/sitemap.xml');
  });
});
