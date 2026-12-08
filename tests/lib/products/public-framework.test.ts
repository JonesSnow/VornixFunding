import { describe, expect, it } from 'vitest';
import { buildCatalogueFramework } from '@/lib/products/public-framework';
import { AccountSize, ProductCategory } from '@/types';

describe('public finalized catalogue', () => {
  it('shows all 17 finalized size and price combinations from the canonical rulebook', () => {
    const programs = buildCatalogueFramework([]);
    const accounts = programs.flatMap((program) => program.accounts);

    expect(accounts).toHaveLength(17);
    expect(accounts.filter((account) => account.isPublished)).toHaveLength(0);
    expect(programs.find((program) => program.id === ProductCategory.BEGINNER)?.accounts.map((account) => account.fee)).toEqual([7, 12, 25, 45, 55]);
    expect(programs.find((program) => program.id === ProductCategory.DIRECT_FUNDED)?.accounts).toHaveLength(4);
  });

  it('marks a published offer as purchasable without implying stock or provider readiness', () => {
    const programs = buildCatalogueFramework([{
      id: 'published-beginner-5k',
      name: 'Beginner $5K',
      category: ProductCategory.BEGINNER,
      tier: 'beginner',
      size: AccountSize.K5,
      currency: 'USD',
      price: 7,
      profitTarget: 5,
      dailyDrawdown: 5,
      maxLoss: 10,
      rewardShare: 80,
      isPublished: true,
      stages: [],
    }]);
    const account = programs.find((program) => program.id === ProductCategory.BEGINNER)?.accounts[0];

    expect(account).toMatchObject({ id: 'published-beginner-5k', isPublished: true });
  });

  it('shows the newest published product terms without replacing them with a draft or older version', () => {
    const base = {
      id: 'old', name: 'Beginner $5K', category: ProductCategory.BEGINNER, tier: 'beginner',
      size: AccountSize.K5, currency: 'USD', price: 7, profitTarget: 5,
      dailyDrawdown: 5, maxLoss: 10, rewardShare: 80,
      terms: { version: 'old' }, isPublished: true,
      stages: [{ name: 'Stage 1', stage: 'ONE', target: 5, dailyLoss: 5, overallLoss: 10, overallLossType: 'STATIC', tradingDays: 3 }],
    };
    const newest = { ...base, id: 'new', price: 9, rewardShare: 85, terms: { version: 'new' } };
    const draft = { ...newest, id: 'draft', price: 11, isPublished: false };
    const published = buildCatalogueFramework([draft, newest, base] as never[])
      .find((program) => program.id === ProductCategory.BEGINNER)?.accounts[0];
    expect(published).toMatchObject({ id: 'new', fee: 9, rewardShare: 85, terms: { version: 'new' } });
  });

  it('attaches eligible stock counts only to the matching program and size', () => {
    const programs = buildCatalogueFramework([], new Map([[`${ProductCategory.BEGINNER}:${AccountSize.K5}`, 2]]));
    const beginner5k = programs.find((program) => program.id === ProductCategory.BEGINNER)?.accounts[0];
    const beginner10k = programs.find((program) => program.id === ProductCategory.BEGINNER)?.accounts[1];
    const pro5k = programs.find((program) => program.id === ProductCategory.PRO)?.accounts[0];

    expect(beginner5k?.availableAccountCount).toBe(2);
    expect(beginner10k?.availableAccountCount).toBe(0);
    expect(pro5k?.availableAccountCount).toBe(0);
  });

  it('keeps Direct-Funded distinct from staged evaluations', () => {
    const direct = buildCatalogueFramework([]).find((program) => program.id === ProductCategory.DIRECT_FUNDED)?.accounts[0];
    expect(direct).toMatchObject({
      id: `${ProductCategory.DIRECT_FUNDED}-${AccountSize.K10}`,
      size: '$10K',
      fee: 99,
      profitTarget: null,
      dailyLoss: 4,
      overallLoss: 8,
      rewardShare: 80,
      stages: [],
    });
    expect(direct?.terms).toMatchObject({ payoutIntervalCalendarDays: 14, minimumPayoutAmount: 50, minimumTradingDaysBeforePayout: 5, overallLossType: 'TRAILING' });
  });
});
