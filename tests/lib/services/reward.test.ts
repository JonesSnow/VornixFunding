import { describe, expect, it } from 'vitest';
import { calculateReward, canRequestReward, MIN_REWARD_AMOUNT, REWARD_SHARES } from '@/lib/services/reward';
import { ProductCategory } from '@/types';

describe('finalized reward terms', () => {
  it('uses the approved 80/85/90/80 reward shares', () => {
    expect(REWARD_SHARES).toEqual({
      [ProductCategory.BEGINNER]: 0.8,
      [ProductCategory.PRO]: 0.85,
      [ProductCategory.EXPERT]: 0.9,
      [ProductCategory.DIRECT_FUNDED]: 0.8,
    });
  });

  it('uses the $50 net reward minimum rather than a $100 profit hurdle', () => {
    expect(MIN_REWARD_AMOUNT).toBe(50);
    expect(calculateReward(62.5, ProductCategory.BEGINNER)).toMatchObject({ rewardShare: 0.8, rewardAmount: 50, eligible: true });
    expect(calculateReward(60, ProductCategory.DIRECT_FUNDED)).toMatchObject({ rewardShare: 0.8, rewardAmount: 48, eligible: false });
    expect(calculateReward(62.5, ProductCategory.DIRECT_FUNDED)).toMatchObject({ rewardShare: 0.8, rewardAmount: 50, eligible: true });
  });

  it('waits 14 UTC calendar days between reward requests', () => {
    const last = new Date('2026-01-01T23:30:00.000Z');
    expect(canRequestReward(last, new Date('2026-01-14T23:59:59.000Z'))).toBe(false);
    expect(canRequestReward(last, new Date('2026-01-15T00:00:00.000Z'))).toBe(true);
  });
});
