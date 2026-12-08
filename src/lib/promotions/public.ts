import { getPrisma } from '@/lib/prisma';

export type PublicPromotion = {
  id: string;
  code: string;
  kind: 'PERCENTAGE' | 'FIXED';
  value: string;
  category: string | null;
  expiresAt: string | null;
};

export async function getPublicPromotions(limit: number | null = 8): Promise<PublicPromotion[]> {
  const prisma = getPrisma();
  if (!prisma) return [];
  const now = new Date();
  try {
    const codes = await prisma.discountCode.findMany({
      where: {
        isActive: true, showPublicly: true, archivedAt: null,
        OR: [{ startsAt: null }, { startsAt: { lte: now } }],
        AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }],
      },
      select: { id: true, code: true, kind: true, value: true, productCategory: true, expiresAt: true, maxRedemptions: true, redeemedCount: true },
      orderBy: [{ createdAt: 'desc' }],
    });
    const promotions = codes.filter((code) => code.maxRedemptions === null || code.redeemedCount < code.maxRedemptions).map((code) => ({
      id: code.id, code: code.code, kind: code.kind, value: code.value.toString(),
      category: code.productCategory, expiresAt: code.expiresAt?.toISOString() ?? null,
    }));
    return limit === null ? promotions : promotions.slice(0, limit);
  } catch { return []; }
}

export async function getPublicReferralProgramme(): Promise<{ signupEnabled: boolean; telegramEnabled: boolean; telegramTarget: number }> {
  const prisma = getPrisma();
  if (!prisma) return { signupEnabled: false, telegramEnabled: false, telegramTarget: 10 };
  try {
    const campaign = await prisma.referralCampaign.findUnique({
      where: { id: 'default' },
      select: { signupEnabled: true, telegramEnabled: true, telegramTarget: true },
    });
    return {
      signupEnabled: campaign?.signupEnabled ?? true,
      telegramEnabled: campaign?.telegramEnabled ?? false,
      telegramTarget: campaign?.telegramTarget ?? 10,
    };
  } catch { return { signupEnabled: false, telegramEnabled: false, telegramTarget: 10 }; }
}
