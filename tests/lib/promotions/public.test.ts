import { beforeEach, describe, expect, it, vi } from 'vitest';

const { findMany, findCampaign } = vi.hoisted(() => ({ findMany: vi.fn(), findCampaign: vi.fn() }));
vi.mock('@/lib/prisma', () => ({ getPrisma: () => ({ discountCode: { findMany }, referralCampaign: { findUnique: findCampaign } }) }));

import { getPublicPromotions, getPublicReferralProgramme } from '@/lib/promotions/public';

describe('public promotions', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('asks for only public, active, unarchived and in-date codes and omits exhausted ones', async () => {
    findMany.mockResolvedValue([
      { id: 'full', code: 'FULL', kind: 'PERCENTAGE', value: { toString: () => '25' }, productCategory: null, expiresAt: null, maxRedemptions: 2, redeemedCount: 2 },
      { id: 'open', code: 'OPEN25', kind: 'PERCENTAGE', value: { toString: () => '25' }, productCategory: null, expiresAt: null, maxRedemptions: 10, redeemedCount: 2 },
    ]);
    const offers = await getPublicPromotions();
    expect(offers.map((offer) => offer.code)).toEqual(['OPEN25']);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ isActive: true, showPublicly: true, archivedAt: null }) }));
  });

  it('returns every live public code for the homepage notes, beyond the former 50-code cap', async () => {
    findMany.mockResolvedValue(Array.from({ length: 60 }, (_, index) => ({
      id: `offer-${index}`, code: `CODE${index}`, kind: 'PERCENTAGE', value: { toString: () => '20' },
      productCategory: null, expiresAt: null, maxRedemptions: null, redeemedCount: 0,
    })));

    const offers = await getPublicPromotions(null);

    expect(offers).toHaveLength(60);
    expect(findMany.mock.calls[0][0]).not.toHaveProperty('take');
  });

  it('returns the public referral and verified community milestone settings', async () => {
    findCampaign.mockResolvedValue({ signupEnabled: true, telegramEnabled: true, telegramTarget: 10 });

    await expect(getPublicReferralProgramme()).resolves.toEqual({ signupEnabled: true, telegramEnabled: true, telegramTarget: 10 });
    expect(findCampaign).toHaveBeenCalledWith({ where: { id: 'default' }, select: { signupEnabled: true, telegramEnabled: true, telegramTarget: true } });
  });
});
