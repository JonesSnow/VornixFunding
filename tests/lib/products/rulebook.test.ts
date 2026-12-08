import { describe, expect, it } from 'vitest';
import { getRulebookCatalogue, getRulebookProduct } from '@/lib/products/rulebook';
import { AccountSize, ProductCategory } from '@/types';

describe('current VORNIX product rulebook', () => {
  it('defines the exact 17 account and fee combinations', () => {
    const products = getRulebookCatalogue();
    expect(products).toHaveLength(17);
    expect(products.filter((product) => product.category !== ProductCategory.DIRECT_FUNDED)).toHaveLength(13);
    expect(products.filter((product) => product.category === ProductCategory.DIRECT_FUNDED)).toHaveLength(4);
    expect(products.reduce((sum, product) => sum + product.stages.length, 0)).toBe(27);
    expect(products.map(({ category, size, price }) => [category, size, price])).toEqual([
      [ProductCategory.BEGINNER, AccountSize.K5, 7],
      [ProductCategory.BEGINNER, AccountSize.K10, 12],
      [ProductCategory.BEGINNER, AccountSize.K25, 25],
      [ProductCategory.BEGINNER, AccountSize.K50, 45],
      [ProductCategory.BEGINNER, AccountSize.K60, 55],
      [ProductCategory.PRO, AccountSize.K10, 19],
      [ProductCategory.PRO, AccountSize.K25, 39],
      [ProductCategory.PRO, AccountSize.K50, 69],
      [ProductCategory.PRO, AccountSize.K60, 79],
      [ProductCategory.EXPERT, AccountSize.K10, 29],
      [ProductCategory.EXPERT, AccountSize.K25, 59],
      [ProductCategory.EXPERT, AccountSize.K50, 99],
      [ProductCategory.EXPERT, AccountSize.K100, 179],
      [ProductCategory.DIRECT_FUNDED, AccountSize.K10, 99],
      [ProductCategory.DIRECT_FUNDED, AccountSize.K25, 199],
      [ProductCategory.DIRECT_FUNDED, AccountSize.K50, 349],
      [ProductCategory.DIRECT_FUNDED, AccountSize.K100, 599],
    ]);
  });

  it('keeps Direct-Funded no-stage and exposes its non-evaluation terms', () => {
    const product = getRulebookProduct(ProductCategory.DIRECT_FUNDED, AccountSize.K10);
    expect(product).toMatchObject({
      profitTarget: null,
      stages: [],
      dailyDrawdown: 4,
      maxLoss: 8,
      rewardShare: 80,
      terms: {
        maxRiskPerTradePercent: 1,
        maxCombinedOpenRiskPercent: 2,
        minimumTradingDaysBeforePayout: 5,
        overallLossType: 'TRAILING',
        bestDayConsistencyPercent: 30,
        payoutIntervalCalendarDays: 14,
        minimumPayoutAmount: 50,
        evaluationReset: { eligibleAfterFailure: false, automatic: false, exceptionalAdministrativeResetRequiresAudit: true },
      },
    });
  });

  it('defines the finalized payout terms for evaluation funded accounts', () => {
    const standardProducts = getRulebookCatalogue().filter(
      (product) => product.category !== ProductCategory.DIRECT_FUNDED,
    );

    expect(standardProducts).toHaveLength(13);
    for (const product of standardProducts) {
      expect(product.rewardShare).toBe({ BEGINNER: 80, PRO: 85, EXPERT: 90 }[product.category]);
      expect(product.terms).toMatchObject({
        payout: {
          firstPayoutAfterCalendarDays: 14,
          intervalCalendarDays: 14,
          minimumAmount: 50,
          kycRequiredBeforeFirstPayout: true,
        },
        payoutEligibility: {
          requiresActiveAccount: true,
          noUnresolvedHardBreach: true,
          tradingDataReconciled: true,
          verifiedPayoutDetails: true,
          rewardCalculationAuditable: true,
        },
        payoutIntervalCalendarDays: 14,
        minimumPayoutAmount: 50,
      });
    }
  });

  it('records the finalized 14-day first payout rule for Direct-Funded accounts', () => {
    const product = getRulebookProduct(ProductCategory.DIRECT_FUNDED, AccountSize.K10);

    expect(product?.terms).toMatchObject({
      payout: {
        firstPayoutAfterCalendarDays: 14,
        minimumTradingDaysBeforeFirstPayout: 5,
        intervalCalendarDays: 14,
        minimumAmount: 50,
        bestDayConsistencyLimitPercent: 30,
      },
    });
  });

  it('keeps the approved 2026-11-18 risk and strategy decisions on every new offer', () => {
    for (const product of getRulebookCatalogue()) {
      const direct = product.category === ProductCategory.DIRECT_FUNDED;
      const trailing = direct || product.category === ProductCategory.EXPERT;
      expect(product.terms).toMatchObject({
        version: '2026-11-18',
        overallLossType: trailing ? 'TRAILING' : 'STATIC',
        overallLossRisesWithProfit: trailing,
        manualMartingaleAllowed: trailing,
        dailyLossCalculation: { method: 'OPENING_EQUITY_FIXED_ALLOWANCE', captureWindowMinutesAfterUtcMidnight: 30 },
        inactivityFailureAfterCalendarDays: 30,
        qualifyingTradeMinimumHoldSeconds: 60,
        evaluationStageBestDayConsistencyPercent: 30,
        tradingPermissions: { expertAdvisors: false, vpsTrading: false, gridTrading: false, copyTrading: false },
      });
      expect(product.stages.every((stage) => stage.overallLossType === (trailing ? 'TRAILING' : 'STATIC'))).toBe(true);
    }
  });
});
