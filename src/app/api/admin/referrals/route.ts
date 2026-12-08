import { NextRequest, NextResponse } from 'next/server';
import { getPrisma, getUserIdFromSession, getUserRoleFromSession } from '@/lib/prisma';
import { telegramCall } from '@/lib/referrals/telegram-api';
import { grantReferralReward, ReferralGrantError } from '@/lib/referrals/fulfillment';
import { WEBSITE_REFERRAL_PROGRESS_MILESTONES, REFERRAL_REWARD_TARGET } from '@/lib/referrals/milestones';

async function authorize(request: NextRequest) {
  const userId = await getUserIdFromSession(request);
  if (!userId) return { response: NextResponse.json({ error: 'Sign in required.' }, { status: 401 }) };
  const role = await getUserRoleFromSession(request);
  if (role !== 'ADMIN' && role !== 'SUPER_ADMIN') return { response: NextResponse.json({ error: 'Admin access required.' }, { status: 403 }) };
  const prisma = getPrisma();
  if (!prisma) return { response: NextResponse.json({ error: 'Database unavailable.' }, { status: 503 }) };
  return { userId, prisma };
}

export async function GET(request: NextRequest) {
  const auth = await authorize(request);
  if ('response' in auth) return auth.response;
  try {
    const [campaign, totalReferrals, recentSignups, invites, joins, rewards, products] = await Promise.all([
      auth.prisma.referralCampaign.findUnique({ where: { id: 'default' } }),
      auth.prisma.user.count({ where: { referredById: { not: null }, emailVerified: { not: null } } }),
      auth.prisma.user.findMany({ where: { referredById: { not: null }, emailVerified: { not: null } }, orderBy: { createdAt: 'desc' }, take: 50,
        select: { id: true, email: true, name: true, createdAt: true, referredBy: { select: { email: true, name: true } } } }),
      auth.prisma.telegramInvite.count(),
      auth.prisma.telegramJoin.count({ where: { active: true } }),
      auth.prisma.referralReward.findMany({ orderBy: { earnedAt: 'desc' }, take: 100, include: { owner: { select: { email: true, name: true } } } }),
      auth.prisma.product.findMany({ where: { size: 'K5', archivedAt: null }, select: { id: true, name: true, isPublished: true } }),
    ]);

    const [referrers, telegramReferrers] = await Promise.all([auth.prisma.user.findMany({
      where: { referredUsers: { some: { emailVerified: { not: null } } } },
      select: { id: true, name: true, email: true, createdAt: true, _count: { select: { referredUsers: { where: { emailVerified: { not: null } } } } } },
      orderBy: { referredUsers: { _count: 'desc' } },
    }), auth.prisma.telegramInvite.findMany({
      where: { joins: { some: { active: true } } },
      select: { ownerId: true, owner: { select: { id: true, name: true, email: true, createdAt: true } }, _count: { select: { joins: { where: { active: true } } } } },
    })]);

    const rewardRecords = await auth.prisma.referralReward.findMany({
      where: { milestone: REFERRAL_REWARD_TARGET },
      select: { id: true, ownerId: true, status: true },
    });
    const rewardByOwner = new Map(rewardRecords.map((r) => [r.ownerId, { rewardId: r.id, rewardStatus: r.status }]));

    const referrersWithCounts = new Map(referrers.map((r) => [r.id, {
      id: r.id,
      name: r.name,
      email: r.email,
      websiteCount: r._count.referredUsers,
      communityCount: 0,
      joinedAt: r.createdAt.toISOString(),
    }]));
    for (const invite of telegramReferrers) {
      const prior = referrersWithCounts.get(invite.ownerId);
      if (prior) prior.communityCount = invite._count.joins;
      else referrersWithCounts.set(invite.ownerId, {
        id: invite.owner.id, name: invite.owner.name, email: invite.owner.email,
        websiteCount: 0, communityCount: invite._count.joins, joinedAt: invite.owner.createdAt.toISOString(),
      });
    }
    const activityRows = [...referrersWithCounts.values()].map((r) => {
      const rewardInfo = rewardByOwner.get(r.id);
      return {
        ...r,
        rewardStatus: rewardInfo?.rewardStatus ?? null,
        rewardId: rewardInfo?.rewardId ?? null,
      };
    }).sort((a, b) => Math.max(b.websiteCount, b.communityCount) - Math.max(a.websiteCount, a.communityCount));

    const milestoneHistogram = WEBSITE_REFERRAL_PROGRESS_MILESTONES.map((milestone) => ({
      milestone,
      websiteUsers: activityRows.filter((r) => r.websiteCount >= milestone).length,
      communityUsers: activityRows.filter((r) => r.communityCount >= milestone).length,
    }));

    const orderIds = rewards.flatMap((reward) => reward.grantedOrderId ? [reward.grantedOrderId] : []);
    const orders = orderIds.length ? await auth.prisma.order.findMany({
      where: { id: { in: orderIds } }, select: { id: true, customerId: true, status: true, payments: { where: { provider: 'PROMO_CODE' }, select: { providerPayload: true } }, evaluation: { select: { id: true } } },
    }) : [];
    const ordersById = new Map(orders.map((order) => [order.id, order]));
    const rewardQueue = rewards.map((reward) => {
      const order = reward.grantedOrderId ? ordersById.get(reward.grantedOrderId) : null;
      const recordedSource = order?.payments.map((payment) => payment.providerPayload)
        .find((payload) => payload && typeof payload === 'object' && !Array.isArray(payload) &&
          ['WEBSITE_REFERRAL', 'TELEGRAM_REFERRAL'].includes(String((payload as Record<string, unknown>).source)));
      const activity = activityRows.find((row) => row.id === reward.ownerId);
      const source = recordedSource && typeof recordedSource === 'object' && !Array.isArray(recordedSource)
        ? String((recordedSource as Record<string, unknown>).source)
        : activity?.communityCount && activity.communityCount >= reward.milestone ? 'TELEGRAM_REFERRAL'
          : activity?.websiteCount && activity.websiteCount >= reward.milestone ? 'WEBSITE_REFERRAL' : null;
      return { ...reward, source, order: order && order.customerId === reward.ownerId
        ? { id: order.id, status: order.status, evaluationId: order.evaluation?.id ?? null } : null };
    });
    return NextResponse.json({
      campaign: campaign ?? { signupEnabled: true, telegramEnabled: false, telegramTarget: 10, telegramChatId: '', rewardProductId: '' },
      referrals: totalReferrals,
      recentSignups,
      invites,
      joins,
      rewards: rewardQueue,
      products,
      referrers: activityRows,
      milestoneHistogram,
      target: REFERRAL_REWARD_TARGET,
      botConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN),
      workerRequired: true,
    });
  } catch { return NextResponse.json({ error: 'Referral settings could not be loaded.' }, { status: 503 }); }
}

export async function PATCH(request: NextRequest) {
  const auth = await authorize(request);
  if ('response' in auth) return auth.response;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 }); }
  if (typeof body.signupEnabled !== 'boolean' || typeof body.telegramEnabled !== 'boolean') return NextResponse.json({ error: 'Choose valid campaign settings.' }, { status: 400 });
  const telegramTarget = Number(body.telegramTarget);
  if (!Number.isInteger(telegramTarget) || telegramTarget < 2 || telegramTarget > 100) return NextResponse.json({ error: 'Telegram target must be 2–100.' }, { status: 400 });
  const telegramChatId = typeof body.telegramChatId === 'string' ? body.telegramChatId.trim() : '';
  const rewardProductId = typeof body.rewardProductId === 'string' ? body.rewardProductId.trim() : '';
  if (telegramChatId && !/^-?\d{5,20}$/.test(telegramChatId)) return NextResponse.json({ error: 'Enter a numeric Telegram chat ID.' }, { status: 400 });
  if (body.telegramEnabled && (!process.env.TELEGRAM_BOT_TOKEN || !telegramChatId || !rewardProductId)) return NextResponse.json({ error: 'Set the bot token, Telegram chat ID, and 5K reward programme before enabling.' }, { status: 400 });
  if (body.telegramEnabled) {
    try {
      const bot = await telegramCall<{ id: number }>('getMe', {});
      const membership = await telegramCall<{ status: string; can_invite_users?: boolean }>('getChatMember', { chat_id: telegramChatId, user_id: bot.id });
      if (!['administrator', 'creator'].includes(membership.status) || membership.can_invite_users === false) throw new Error('Bot permissions missing.');
    } catch { return NextResponse.json({ error: 'The Telegram bot must be a group admin with invite permissions before referrals can be enabled.' }, { status: 400 }); }
  }
  if (rewardProductId) {
    const product = await auth.prisma.product.findFirst({ where: { id: rewardProductId, size: 'K5', archivedAt: null }, select: { id: true } });
    if (!product) return NextResponse.json({ error: 'Select an available 5K programme.' }, { status: 400 });
  }
  const existingCampaign = await auth.prisma.referralCampaign.findUnique({ where: { id: 'default' }, select: { telegramTarget: true } });
  if (existingCampaign && existingCampaign.telegramTarget !== telegramTarget) {
    const earned = await auth.prisma.referralReward.count();
    if (earned) return NextResponse.json({ error: 'The target cannot change after community rewards have been earned.' }, { status: 409 });
  }
  try {
    const campaign = await auth.prisma.$transaction(async (tx) => {
      const updated = await tx.referralCampaign.upsert({ where: { id: 'default' }, create: { id: 'default', signupEnabled: body.signupEnabled as boolean, telegramEnabled: body.telegramEnabled as boolean, telegramTarget, telegramChatId: telegramChatId || null, rewardProductId: rewardProductId || null }, update: { signupEnabled: body.signupEnabled as boolean, telegramEnabled: body.telegramEnabled as boolean, telegramTarget, telegramChatId: telegramChatId || null, rewardProductId: rewardProductId || null } });
      await tx.auditLog.create({ data: { userId: auth.userId, actorType: 'ADMIN', action: 'UPDATE_REFERRAL_CAMPAIGN', resource: 'ReferralCampaign', resourceId: updated.id, details: { signupEnabled: updated.signupEnabled, telegramEnabled: updated.telegramEnabled, telegramTarget: updated.telegramTarget, rewardProductId: updated.rewardProductId } } });
      return updated;
    });
    return NextResponse.json({ campaign });
  } catch { return NextResponse.json({ error: 'Referral settings could not be saved.' }, { status: 503 }); }
}

export async function POST(request: NextRequest) {
  const auth = await authorize(request);
  if ('response' in auth) return auth.response;
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return NextResponse.json({ error: 'Choose a valid reward decision.' }, { status: 400 });
    body = parsed as Record<string, unknown>;
  } catch { return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 }); }
  const grant = body.action === 'GRANT' && body.status === undefined;
  const review = body.action === undefined && (body.status === 'ELIGIBLE' || body.status === 'REJECTED');
  if (typeof body.rewardId !== 'string' || !body.rewardId.trim() || body.rewardId.length > 100 || (!grant && !review)) return NextResponse.json({ error: 'Choose a valid reward decision.' }, { status: 400 });
  const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
  if (body.status === 'REJECTED' && (reason.length < 10 || reason.length > 300)) return NextResponse.json({ error: 'Give a 10–300 character reason for rejection.' }, { status: 400 });
  try {
    if (grant) return NextResponse.json(await grantReferralReward({ rewardId: body.rewardId, adminId: auth.userId }));
    const reward = await auth.prisma.$transaction(async (tx) => {
      const existing = await tx.referralReward.findUnique({ where: { id: body.rewardId as string } });
      if (!existing) throw new ReferralGrantError('REWARD_NOT_FOUND', 'Referral reward not found.', 404);
      if (existing.status === 'GRANTED' || existing.grantedOrderId || existing.grantedAt) throw new ReferralGrantError('NOT_REVIEWABLE', 'A granted reward cannot be rejected or restored.');
      const changed = await tx.referralReward.updateMany({
        where: { id: existing.id, status: existing.status, grantedOrderId: null, grantedAt: null },
        data: { status: body.status as string },
      });
      if (changed.count !== 1) throw new ReferralGrantError('GRANT_BUSY', 'This reward changed during review. Refresh and try again.');
      const updated = { ...existing, status: body.status as string };
      await tx.auditLog.create({ data: { userId: auth.userId, actorType: 'ADMIN', action: 'REVIEW_REFERRAL_REWARD', resource: 'ReferralReward', resourceId: updated.id, details: { previousStatus: existing.status, status: updated.status, reason } } });
      return updated;
    }, { isolationLevel: 'Serializable' });
    return NextResponse.json({ reward });
  } catch (error) {
    if (error instanceof ReferralGrantError) return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    return NextResponse.json({ error: 'Reward decision could not be saved. Refresh to check its recorded status before retrying.' }, { status: 503 });
  }
}
