import { AccountStatus, MT5AccountMode, MonitoringStatus, NotificationType, PaymentStatus, Prisma } from '@prisma/client';
import { getPrisma } from '@/lib/prisma';
import { findCheckoutEligibleAccounts } from '@/lib/accounts/sale-eligibility';
import { paidOrdersAwaitingStock } from '@/lib/payments/sale-availability';
import { fulfillPaidOrder, PROMO_CODE_PROVIDER } from '@/lib/payments/purchase';
import { queueCustomerEmail } from '@/lib/email/outbox';
import { queueCustomerNotification } from '@/lib/notifications/queue';

export class ReferralGrantError extends Error {
  constructor(readonly code: string, message: string, readonly status: 404 | 409 | 503 = 409) {
    super(message);
    this.name = 'ReferralGrantError';
  }
}

export async function grantReferralReward(input: { rewardId: string; adminId: string }) {
  const prisma = getPrisma();
  if (!prisma) throw new ReferralGrantError('DATABASE_UNAVAILABLE', 'Database unavailable.', 503);

  const createGrant = () => prisma.$transaction(async (tx) => {
    // Serialize grant/review decisions on this reward; all issuance records commit together.
    await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "ReferralReward" WHERE "id" = ${input.rewardId} FOR UPDATE`);
    const reward = await tx.referralReward.findUnique({
      where: { id: input.rewardId },
      include: { owner: { select: { id: true, role: true, emailVerified: true, email: true, name: true } } },
    });
    if (!reward) throw new ReferralGrantError('REWARD_NOT_FOUND', 'Referral reward not found.', 404);
    const { owner, ...record } = reward;
    const checkoutKey = `referral_reward_${reward.id}`;
    if (reward.status === 'GRANTED') {
      const order = reward.grantedOrderId ? await tx.order.findUnique({
        where: { id: reward.grantedOrderId }, include: { payments: true },
      }) : null;
      const proof = order?.payments.some((payment) => {
        const payload = payment.providerPayload;
        return payment.provider === PROMO_CODE_PROVIDER && payment.status === PaymentStatus.COMPLETED &&
          payment.amount.equals(0) && payment.currency === order.currency &&
          payload && typeof payload === 'object' && !Array.isArray(payload) &&
          ['TELEGRAM_REFERRAL', 'WEBSITE_REFERRAL'].includes(String(payload.source)) &&
          payload.referralRewardId === reward.id && payload.noTransferRequired === true;
      });
      if (!order || !reward.grantedAt || order.customerId !== reward.ownerId || order.checkoutKey !== checkoutKey || !order.amount.equals(0) || !proof) {
        throw new ReferralGrantError('GRANT_CONFLICT', 'The recorded grant has no matching complimentary order. Review its records before proceeding.');
      }
      return { reward: record, orderId: order.id };
    }
    if (reward.grantedOrderId || reward.grantedAt) throw new ReferralGrantError('GRANT_CONFLICT', 'This reward already has grant records. Review its linked order.');
    if (reward.status !== 'ELIGIBLE') throw new ReferralGrantError('NOT_ELIGIBLE', 'Only an eligible, reviewed reward can be granted.');
    if (owner.role !== 'CUSTOMER' || !owner.emailVerified) throw new ReferralGrantError('INVALID_CUSTOMER', 'The reward owner must be an email-verified customer.');

    const campaign = await tx.referralCampaign.findUnique({ where: { id: 'default' } });
    const [websiteReferralCount, communityJoinCount] = await Promise.all([
      tx.user.count({ where: { referredById: reward.ownerId, emailVerified: { not: null } } }),
      tx.telegramJoin.count({ where: { active: true, invite: { ownerId: reward.ownerId } } }),
    ]);
    if (reward.milestone < 1) throw new ReferralGrantError('NOT_ELIGIBLE', 'This reward milestone is invalid.');
    const source = communityJoinCount >= reward.milestone ? 'TELEGRAM_REFERRAL'
      : websiteReferralCount >= reward.milestone ? 'WEBSITE_REFERRAL' : null;
    if (!source) throw new ReferralGrantError('NOT_ELIGIBLE', `Reach ${reward.milestone} verified website referrals or active community joins before approval.`);
    const referralCount = source === 'TELEGRAM_REFERRAL' ? communityJoinCount : websiteReferralCount;
    const product = campaign?.rewardProductId ? await tx.product.findUnique({
      where: { id: campaign.rewardProductId }, include: { stages: { orderBy: { stage: 'asc' } } },
    }) : null;
    if (!product || product.size !== 'K5' || !product.isPublished || product.archivedAt || product.currency !== 'USD' ||
        !product.terms || typeof product.terms !== 'object' || Array.isArray(product.terms) ||
        (product.category === 'DIRECT_FUNDED' ? product.stages.length !== 0 : product.stages.length === 0)) {
      throw new ReferralGrantError('INVALID_PRODUCT', 'Select a published, unarchived 5K USD reward programme with approved terms and valid stage rules.');
    }
    // Never adopt an order merely because a caller managed to use the same checkout key.
    if (await tx.order.findUnique({ where: { checkoutKey }, select: { id: true } })) {
      throw new ReferralGrantError('GRANT_CONFLICT', 'The reward checkout reference is already in use. Review its records.');
    }

    const candidates = await findCheckoutEligibleAccounts(tx, { category: product.category, size: product.size, currency: product.currency });
    const waiting = candidates.length ? await tx.order.count({ where: paidOrdersAwaitingStock(product) }) : 0;
    let reservedAccountId: string | null = null;
    for (const candidate of candidates.slice(waiting)) {
      const reserved = await tx.mT5Account.updateMany({
        where: { id: candidate.id, status: AccountStatus.AVAILABLE, customerId: null, accountMode: MT5AccountMode.DEMO,
          category: product.category, size: product.size, currency: product.currency, lastVerifiedAt: { not: null } },
        data: { status: AccountStatus.RESERVED, monitoringStatus: MonitoringStatus.DISABLED },
      });
      if (reserved.count === 1) { reservedAccountId = candidate.id; break; }
    }
    const grantedAt = new Date();
    const order = await tx.order.create({ data: {
      customerId: reward.ownerId, productId: product.id, checkoutKey, reservedAccountId,
      amount: '0.00', currency: product.currency, status: 'PAID',
    }, select: { id: true } });
    await tx.payment.create({ data: {
      orderId: order.id, provider: PROMO_CODE_PROVIDER, providerPaymentId: `promo:${order.id}`,
      status: PaymentStatus.COMPLETED, confirmedAt: grantedAt, amount: '0.00', currency: product.currency,
      providerPayload: {
        source, referralRewardId: reward.id, milestone: reward.milestone,
        grantedBy: input.adminId, noTransferRequired: true,
        termsSnapshot: {
          capturedAt: grantedAt.toISOString(), productId: product.id, name: product.name,
          category: product.category, size: product.size, currency: product.currency, price: product.price.toString(),
          profitTarget: product.profitTarget?.toString() ?? null, dailyDrawdown: product.dailyDrawdown.toString(),
          maxLoss: product.maxLoss.toString(), rewardShare: product.rewardShare, terms: product.terms,
          stages: product.stages.map((stage) => ({ name: stage.name, stage: stage.stage, target: stage.target.toString(),
            maxLoss: stage.maxLoss.toString(), dailyLoss: stage.dailyLoss.toString(), overallLoss: stage.overallLoss.toString(),
            overallLossType: stage.overallLossType, tradingDays: stage.tradingDays })),
        },
      },
    } });
    const claimed = await tx.referralReward.updateMany({
      where: { id: reward.id, status: 'ELIGIBLE', grantedOrderId: null, grantedAt: null },
      data: { status: 'GRANTED', grantedOrderId: order.id, grantedAt },
    });
    if (claimed.count !== 1) throw new ReferralGrantError('GRANT_BUSY', 'The reward changed during this decision. Refresh and try again.');
    await tx.auditLog.create({ data: {
      userId: input.adminId, actorType: 'ADMIN', action: 'GRANT_REFERRAL_REWARD', resource: 'ReferralReward', resourceId: reward.id,
      details: { ownerId: reward.ownerId, milestone: reward.milestone, source, referralCount,
        websiteReferralCount, communityJoinCount, orderId: order.id, productId: product.id, amount: '0.00' },
    } });
    const paragraphs = [
      `Your reward for ${reward.milestone} ${source === 'TELEGRAM_REFERRAL' ? 'verified community joins' : 'verified website referrals'} was approved: ${product.name}.`,
      `Complimentary order ${order.id} has a zero fee. No payment or transfer is required.`,
      'A verified matching demo account will be assigned from stock, or this order will wait in the account preparation queue. Trading begins only after monitoring and activation checks. The account uses simulated funds, not live capital.',
    ];
    await queueCustomerEmail(tx, { to: owner.email, name: owner.name, eventKey: `referral-reward:${reward.id}:granted:owner`,
      subject: 'Your VORNIX referral reward was granted', title: 'Your complimentary 5K reward was approved', paragraphs });
    await queueCustomerNotification(tx, { userId: reward.ownerId, eventKey: `referral-reward:${reward.id}:granted:owner`,
      type: NotificationType.SYSTEM_ANNOUNCEMENT, title: 'Referral reward granted', content: paragraphs.join(' ') });
    const administrators = await tx.user.findMany({
      where: { role: { in: ['ADMIN', 'SUPER_ADMIN'] } }, select: { id: true, email: true, name: true, emailVerified: true },
    });
    for (const administrator of administrators) {
      const eventKey = `referral-reward:${reward.id}:granted:admin:${administrator.id}`;
      const content = `Reward ${reward.id} for ${reward.milestone} ${source === 'TELEGRAM_REFERRAL' ? 'community joins' : 'website referrals'} created complimentary order ${order.id} for ${product.name}. No payment was collected. Track allocation in Admin → Payments; add and verify matching stock if needed. Activation follows the normal monitoring checks.`;
      await queueCustomerNotification(tx, { userId: administrator.id, eventKey, type: NotificationType.SYSTEM_ANNOUNCEMENT,
        title: 'Referral reward granted', content });
      if (administrator.emailVerified) await queueCustomerEmail(tx, { to: administrator.email, name: administrator.name, eventKey,
        subject: 'VORNIX referral reward granted', title: 'Complimentary referral order recorded', paragraphs: [content] });
    }
    return { reward: { ...record, status: 'GRANTED', grantedOrderId: order.id, grantedAt }, orderId: order.id };
  }, { isolationLevel: 'Serializable' });

  let grant: Awaited<ReturnType<typeof createGrant>> | undefined;
  for (let attempt = 0; attempt < 3; attempt++) {
    try { grant = await createGrant(); break; }
    catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') continue;
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ReferralGrantError('GRANT_CONFLICT', 'The reward or checkout reference changed. Refresh and review the recorded grant.');
      }
      throw error;
    }
  }
  if (!grant) throw new ReferralGrantError('GRANT_BUSY', 'Another operation is updating this reward or its stock. Try again.');
  try { await fulfillPaidOrder(grant.orderId); }
  catch {
    // The linked PAID order survives process/stock failures; purchase maintenance retries it.
  }
  const order = await prisma.order.findUnique({ where: { id: grant.orderId }, select: { id: true, status: true, evaluation: { select: { id: true } } } });
  if (!order) throw new ReferralGrantError('GRANT_CONFLICT', 'The granted order could not be loaded. Review the recorded grant before proceeding.');
  return { reward: grant.reward, order: { id: order.id, status: order.status, evaluationId: order.evaluation?.id ?? null } };
}
