import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import HomePage from '@/app/page';
import { getProducts } from '@/lib/products/management';
import { AccountSize, ProductCategory } from '@/types';

vi.mock('@/components/layout/Navbar', () => ({ Navbar: () => null }));
vi.mock('@/lib/products/management', () => ({ getProducts: vi.fn() }));

describe('public homepage', () => {
  it('keeps all reference sizes and the market hero available when the catalogue cannot load', async () => {
    vi.mocked(getProducts).mockRejectedValueOnce(new Error('Unavailable'));
    const html = renderToStaticMarkup(await HomePage());
    expect(html).toContain('These programmes are coming soon');
    expect(html).toContain('Starting fee');
    expect(html).toContain('$7');
    expect(html.match(/href="\/public\/products\?productId=/g)).toHaveLength(17);
    expect(html).toContain('href="/public/products">Explore programmes');
    expect(html).toContain('id="programs-title">Choose your path');
    expect(html).toContain('%2Fimages%2Fvornix-market-plate.png');
    expect(html).toContain('8% trailing overall');
    expect(html).toContain('Direct-Funded');
  });

  it('uses published prices and rules even when cheaper reference sizes exist', async () => {
    vi.mocked(getProducts).mockResolvedValueOnce([{
      id: 'live/size', name: 'Beginner $25K', category: ProductCategory.BEGINNER,
      tier: 'beginner', size: AccountSize.K25, currency: 'EUR', price: 23.75,
      profitTarget: 5, dailyDrawdown: 3, maxLoss: 10, rewardShare: 80,
      isPublished: true, stages: [],
    }]);
    const html = renderToStaticMarkup(await HomePage());
    expect(html).toContain('Starting fee');
    expect(html).toContain('€23.75');
    expect(html).not.toContain('Starting fee</span> <strong>From $7');
    expect(html).not.toContain('These programmes are coming soon');
    expect(html).toContain('Varies by size');
    expect(html).toContain('3% daily');
    expect(html).toContain('Coming soon</small>');
    expect(html).toContain('/public/products?productId=live%2Fsize');
  });
});
