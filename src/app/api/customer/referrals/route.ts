import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { getPrisma, getUserIdFromSession, getUserRoleFromSession } from '@/lib/prisma';
import { createReferralCode } from '@/lib/referrals/code';

export async function GET(request: NextRequest) {
  const userId = await getUserIdFromSession(request);
  if (!userId) return NextResponse.json({ error: 'Sign in to view referrals.' }, { status: 401 });
  if (await getUserRoleFromSession(request) !== 'CUSTOMER') return NextResponse.json({ error: 'Customer access required.' }, { status: 403 });
  const prisma = getPrisma();
  if (!prisma) return NextResponse.json({ error: 'Referral records are unavailable.' }, { status: 503 });

  try {
    let user = await prisma.user.findUnique({ where: { id: userId }, select: { referralCode: true, emailVerified: true } });
    if (!user?.emailVerified) return NextResponse.json({ error: 'Verify your email to use referrals.' }, { status: 403 });
    for (let attempt = 0; !user.referralCode && attempt < 3; attempt++) {
      try {
        await prisma.user.updateMany({ where: { id: userId, referralCode: null }, data: { referralCode: createReferralCode() } });
      } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) throw error;
      }
      user = await prisma.user.findUnique({ where: { id: userId }, select: { referralCode: true, emailVerified: true } });
      if (!user) break;
    }
    if (!user?.referralCode) return NextResponse.json({ error: 'Your referral link could not be prepared. Try again.' }, { status: 503 });
    const [campaign, signupCount, invite, rewards] = await Promise.all([
      prisma.referralCampaign.findUnique({ where: { id: 'default' } }),
      prisma.user.count({ where: { referredById: userId, emailVerified: { not: null } } }),
      prisma.telegramInvite.findUnique({ where: { ownerId: userId }, include: { _count: { select: { joins: { where: { active: true } } } } } }),
      prisma.referralReward.findMany({ where: { ownerId: userId }, orderBy: { milestone: 'asc' }, select: { milestone: true, status: true, earnedAt: true, grantedAt: true, grantedOrderId: true } }),
    ]);
    const orderIds = rewards.flatMap((reward) => reward.grantedOrderId ? [reward.grantedOrderId] : []);
    const orders = orderIds.length ? await prisma.order.findMany({
      where: { id: { in: orderIds }, customerId: userId }, select: { id: true, status: true, evaluation: { select: { id: true } } },
    }) : [];
    const ordersById = new Map(orders.map((order) => [order.id, order]));
    return NextResponse.json({
      referralCode: user.referralCode,
      signupEnabled: campaign?.signupEnabled ?? true,
      signupCount,
      telegramEnabled: Boolean(campaign?.telegramEnabled),
      telegramTarget: campaign?.telegramTarget ?? 10,
      telegramInviteLink: invite?.inviteLink ?? null,
      telegramJoinCount: invite?._count.joins ?? 0,
      rewards: rewards.map(({ grantedOrderId, ...reward }) => {
        const order = grantedOrderId ? ordersById.get(grantedOrderId) : null;
        return { ...reward, order: order ? { id: order.id, status: order.status, evaluationId: order.evaluation?.id ?? null } : null };
      }),
    });
  } catch {
    return NextResponse.json({ error: 'Referral records could not be loaded.' }, { status: 503 });
  }
}
