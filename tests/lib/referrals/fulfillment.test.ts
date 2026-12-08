import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@prisma/client';

const mocks = vi.hoisted(() => {
  const tx = {
    $queryRaw: vi.fn(),
    referralReward: { findUnique: vi.fn(), updateMany: vi.fn() },
    referralCampaign: { findUnique: vi.fn() },
    telegramJoin: { count: vi.fn() },
    user: { count: vi.fn(), findMany: vi.fn() },
    product: { findUnique: vi.fn() },
    order: { create: vi.fn(), count: vi.fn(), findUnique: vi.fn() },
    payment: { create: vi.fn() },
    mT5Account: { updateMany: vi.fn() },
    auditLog: { create: vi.fn() },
    notification: { upsert: vi.fn() },
  };
  return { tx, prisma: { $transaction: vi.fn(), order: { findUnique: vi.fn() } },
    getPrisma: vi.fn(), findCheckoutEligibleAccounts: vi.fn(), fulfillPaidOrder: vi.fn(), queueCustomerEmail: vi.fn() };
});
vi.mock('@/lib/prisma', () => ({ getPrisma: mocks.getPrisma }));
vi.mock('@/lib/accounts/sale-eligibility', () => ({ findCheckoutEligibleAccounts: mocks.findCheckoutEligibleAccounts }));
vi.mock('@/lib/payments/purchase', () => ({ PROMO_CODE_PROVIDER: 'PROMO_CODE', fulfillPaidOrder: mocks.fulfillPaidOrder }));
vi.mock('@/lib/email/outbox', () => ({ queueCustomerEmail: mocks.queueCustomerEmail }));

import { grantReferralReward } from '@/lib/referrals/fulfillment';

const input = { rewardId: 'reward-1', adminId: 'admin-1' };
const reward = () => ({ id: 'reward-1', ownerId: 'customer-1', milestone: 10, status: 'ELIGIBLE',
  grantedOrderId: null, grantedAt: null, earnedAt: new Date(),
  owner: { id: 'customer-1', role: 'CUSTOMER', emailVerified: new Date(), email: 'trader@example.invalid', name: 'Trader' } });
const product = () => ({ id: 'product-1', name: 'Foundation 5K', category: 'BEGINNER', size: 'K5', currency: 'USD',
  price: new Prisma.Decimal(39), profitTarget: new Prisma.Decimal(5), dailyDrawdown: new Prisma.Decimal(5),
  maxLoss: new Prisma.Decimal(10), rewardShare: 80, isPublished: true, archivedAt: null,
  terms: { rulebookVersion: '2026-11-18', simulatedFunds: true },
  stages: [{ id: 'stage-1', name: 'Foundation', stage: 'ONE', target: new Prisma.Decimal(5), maxLoss: new Prisma.Decimal(10),
    dailyLoss: new Prisma.Decimal(5), overallLoss: new Prisma.Decimal(10), overallLossType: 'STATIC', tradingDays: 3 }] });
const order = () => ({ id: 'order-1', customerId: 'customer-1', productId: 'product-1', checkoutKey: 'referral_reward_reward-1',
  amount: new Prisma.Decimal(0), currency: 'USD', status: 'PAID', evaluation: null,
  payments: [{ provider: 'PROMO_CODE', status: 'COMPLETED', amount: new Prisma.Decimal(0), currency: 'USD',
    providerPayload: { source: 'TELEGRAM_REFERRAL', referralRewardId: 'reward-1', noTransferRequired: true } }] });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getPrisma.mockReturnValue(mocks.prisma);
  mocks.prisma.$transaction.mockImplementation((callback) => callback(mocks.tx));
  mocks.tx.referralReward.findUnique.mockResolvedValue(reward());
  mocks.tx.referralReward.updateMany.mockResolvedValue({ count: 1 });
  mocks.tx.referralCampaign.findUnique.mockResolvedValue({ rewardProductId: 'product-1', telegramTarget: 10 });
  mocks.tx.telegramJoin.count.mockResolvedValue(10);
  mocks.tx.user.count.mockResolvedValue(0);
  mocks.tx.product.findUnique.mockResolvedValue(product());
  mocks.tx.user.findMany.mockResolvedValue([{ id: 'admin-1', email: 'admin@example.invalid', name: 'Admin', emailVerified: new Date() }]);
  mocks.tx.order.findUnique.mockResolvedValue(null);
  mocks.tx.order.create.mockResolvedValue({ id: 'order-1' });
  mocks.tx.order.count.mockResolvedValue(0);
  mocks.tx.mT5Account.updateMany.mockResolvedValue({ count: 1 });
  mocks.findCheckoutEligibleAccounts.mockResolvedValue([]);
  mocks.fulfillPaidOrder.mockResolvedValue({ status: 'PAID', fulfilled: false });
  mocks.prisma.order.findUnique.mockResolvedValue(order());
  mocks.queueCustomerEmail.mockResolvedValue('mail-1');
});

describe('Telegram referral reward fulfillment (no database)', () => {
  it('atomically links one zero-cost order with proof, a terms snapshot, audit and durable notifications', async () => {
    const result = await grantReferralReward(input);
    expect(result).toMatchObject({ reward: { status: 'GRANTED', grantedOrderId: 'order-1', grantedAt: expect.any(Date) },
      order: { id: 'order-1', status: 'PAID', evaluationId: null } });
    expect(mocks.prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: 'Serializable' });
    expect(mocks.tx.order.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      customerId: 'customer-1', productId: 'product-1', checkoutKey: 'referral_reward_reward-1', amount: '0.00', status: 'PAID',
    }) }));
    const proof = mocks.tx.payment.create.mock.calls[0][0].data;
    expect(proof).toMatchObject({ orderId: 'order-1', provider: 'PROMO_CODE', providerPaymentId: 'promo:order-1',
      status: 'COMPLETED', amount: '0.00', confirmedAt: expect.any(Date), providerPayload: {
        source: 'TELEGRAM_REFERRAL', referralRewardId: 'reward-1', noTransferRequired: true,
        termsSnapshot: { productId: 'product-1', size: 'K5', price: '39', terms: { rulebookVersion: '2026-11-18' },
          stages: [{ stage: 'ONE', dailyLoss: '5', overallLoss: '10', overallLossType: 'STATIC', tradingDays: 3 }] },
      } });
    expect(mocks.tx.referralReward.updateMany).toHaveBeenCalledWith({
      where: { id: 'reward-1', status: 'ELIGIBLE', grantedOrderId: null, grantedAt: null },
      data: { status: 'GRANTED', grantedOrderId: 'order-1', grantedAt: expect.any(Date) },
    });
    expect(mocks.tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      userId: 'admin-1', action: 'GRANT_REFERRAL_REWARD', resourceId: 'reward-1', details: expect.objectContaining({ orderId: 'order-1', amount: '0.00' }),
    }) }));
    expect(mocks.queueCustomerEmail.mock.calls.map(([, email]) => email.to)).toEqual(['trader@example.invalid', 'admin@example.invalid']);
    expect(mocks.tx.notification.upsert.mock.calls.map(([query]) => query.create.userId)).toEqual(['customer-1', 'admin-1']);
    expect(mocks.fulfillPaidOrder).toHaveBeenCalledWith('order-1');
  });

  it('approves a reward earned through verified website registrations too', async () => {
    mocks.tx.user.count.mockResolvedValue(10);
    mocks.tx.telegramJoin.count.mockResolvedValue(0);
    await grantReferralReward(input);
    expect(mocks.tx.payment.create.mock.calls[0][0].data.providerPayload).toMatchObject({
      source: 'WEBSITE_REFERRAL', referralRewardId: 'reward-1', noTransferRequired: true,
    });
    expect(mocks.queueCustomerEmail).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      paragraphs: expect.arrayContaining([expect.stringContaining('verified website referrals')]),
    }));
  });

  it('reserves eligible stock without starting monitoring and delegates allocation to the purchase pipeline', async () => {
    mocks.findCheckoutEligibleAccounts.mockResolvedValue([{ id: 'stock-1' }]);
    mocks.prisma.order.findUnique.mockResolvedValue({ ...order(), status: 'FULFILLED', evaluation: { id: 'evaluation-1' } });
    const result = await grantReferralReward(input);
    expect(result.order).toEqual({ id: 'order-1', status: 'FULFILLED', evaluationId: 'evaluation-1' });
    expect(mocks.tx.mT5Account.updateMany).toHaveBeenCalledWith({ where: expect.objectContaining({
      id: 'stock-1', status: 'AVAILABLE', accountMode: 'DEMO', customerId: null, category: 'BEGINNER', size: 'K5', currency: 'USD',
    }), data: { status: 'RESERVED', monitoringStatus: 'DISABLED' } });
  });

  it('leaves stock owed to older confirmed orders in the existing queue', async () => {
    mocks.findCheckoutEligibleAccounts.mockResolvedValue([{ id: 'older-stock' }]);
    mocks.tx.order.count.mockResolvedValue(1);
    await grantReferralReward(input);
    expect(mocks.tx.mT5Account.updateMany).not.toHaveBeenCalled();
    expect(mocks.tx.order.create.mock.calls[0][0].data.reservedAccountId).toBeNull();
    expect(mocks.tx.order.count.mock.calls[0][0].where.payments.some.provider.in).toContain('PROMO_CODE');
  });

  it('returns the original linked order on retry even after campaign configuration or membership changes', async () => {
    mocks.tx.referralReward.findUnique.mockResolvedValue({ ...reward(), status: 'GRANTED', grantedOrderId: 'order-1', grantedAt: new Date() });
    mocks.tx.order.findUnique.mockResolvedValue(order());
    await grantReferralReward(input);
    expect(mocks.tx.order.create).not.toHaveBeenCalled();
    expect(mocks.tx.payment.create).not.toHaveBeenCalled();
    expect(mocks.tx.referralCampaign.findUnique).not.toHaveBeenCalled();
    expect(mocks.tx.telegramJoin.count).not.toHaveBeenCalled();
    expect(mocks.queueCustomerEmail).not.toHaveBeenCalled();
    expect(mocks.fulfillPaidOrder).toHaveBeenCalledWith('order-1');
  });

  it.each(['REJECTED', 'ON_HOLD'])('refuses a %s reward before creating an order', async (status) => {
    mocks.tx.referralReward.findUnique.mockResolvedValue({ ...reward(), status });
    await expect(grantReferralReward(input)).rejects.toMatchObject({ code: 'NOT_ELIGIBLE', status: 409 });
    expect(mocks.tx.order.create).not.toHaveBeenCalled();
  });

  it('rechecks active unique joins instead of trusting an ELIGIBLE label or a restored review', async () => {
    mocks.tx.telegramJoin.count.mockResolvedValue(9);
    await expect(grantReferralReward(input)).rejects.toMatchObject({ code: 'NOT_ELIGIBLE' });
    expect(mocks.tx.order.create).not.toHaveBeenCalled();
    expect(mocks.tx.telegramJoin.count).toHaveBeenCalledWith({ where: { active: true, invite: { ownerId: 'customer-1' } } });
  });

  it.each([{ size: 'K10' }, { isPublished: false }, { archivedAt: new Date() }, { currency: 'INR' }, { stages: [] }, { terms: null }])(
    'refuses an invalid or unavailable reward programme: %j', async (change) => {
      mocks.tx.product.findUnique.mockResolvedValue({ ...product(), ...change });
      await expect(grantReferralReward(input)).rejects.toMatchObject({ code: 'INVALID_PRODUCT', status: 409 });
      expect(mocks.tx.order.create).not.toHaveBeenCalled();
    });

  it.each([{ emailVerified: null }, { role: 'ADMIN' }])('requires a verified customer owner: %j', async (change) => {
    mocks.tx.referralReward.findUnique.mockResolvedValue({ ...reward(), owner: { ...reward().owner, ...change } });
    await expect(grantReferralReward(input)).rejects.toMatchObject({ code: 'INVALID_CUSTOMER' });
    expect(mocks.tx.order.create).not.toHaveBeenCalled();
  });

  it('fails closed if a granted reward has no durable order link', async () => {
    mocks.tx.referralReward.findUnique.mockResolvedValue({ ...reward(), status: 'GRANTED' });
    await expect(grantReferralReward(input)).rejects.toMatchObject({ code: 'GRANT_CONFLICT', status: 409 });
    expect(mocks.tx.order.create).not.toHaveBeenCalled();
  });

  it.each([{ customerId: 'other-customer' }, { amount: new Prisma.Decimal(39) }, { payments: [] },
    { payments: [{ ...order().payments[0], providerPayload: { referralRewardId: 'other-reward' } }] }])(
    'refuses to resume a mismatched order: %j', async (change) => {
      mocks.tx.referralReward.findUnique.mockResolvedValue({ ...reward(), status: 'GRANTED', grantedOrderId: 'order-1', grantedAt: new Date() });
      mocks.tx.order.findUnique.mockResolvedValue({ ...order(), ...change });
      await expect(grantReferralReward(input)).rejects.toMatchObject({ code: 'GRANT_CONFLICT' });
      expect(mocks.fulfillPaidOrder).not.toHaveBeenCalled();
    });

  it('rejects a checkout-key collision rather than adopting another order', async () => {
    mocks.tx.order.findUnique.mockResolvedValue(order());
    await expect(grantReferralReward(input)).rejects.toMatchObject({ code: 'GRANT_CONFLICT' });
    expect(mocks.tx.order.create).not.toHaveBeenCalled();
  });

  it('retries a serialization conflict and observes the winning grant without issuing again', async () => {
    mocks.prisma.$transaction.mockRejectedValueOnce(new Prisma.PrismaClientKnownRequestError('write conflict', { code: 'P2034', clientVersion: '6' }));
    mocks.tx.referralReward.findUnique.mockResolvedValue({ ...reward(), status: 'GRANTED', grantedOrderId: 'order-1', grantedAt: new Date() });
    mocks.tx.order.findUnique.mockResolvedValue(order());
    const result = await grantReferralReward(input);
    expect(result.reward.grantedOrderId).toBe('order-1');
    expect(mocks.prisma.$transaction).toHaveBeenCalledTimes(2);
    expect(mocks.tx.order.create).not.toHaveBeenCalled();
  });

  it('bounds conflict retries and reports a retryable error', async () => {
    mocks.prisma.$transaction.mockRejectedValue(new Prisma.PrismaClientKnownRequestError('write conflict', { code: 'P2034', clientVersion: '6' }));
    await expect(grantReferralReward(input)).rejects.toMatchObject({ code: 'GRANT_BUSY', status: 409 });
    expect(mocks.prisma.$transaction).toHaveBeenCalledTimes(3);
  });

  it('keeps a committed grant recoverable if allocation fails after commit', async () => {
    mocks.fulfillPaidOrder.mockRejectedValue(new Error('temporary allocation failure'));
    const result = await grantReferralReward(input);
    expect(result).toMatchObject({ reward: { status: 'GRANTED', grantedOrderId: 'order-1' }, order: { status: 'PAID' } });
    expect(mocks.tx.order.create).toHaveBeenCalledTimes(1);
  });
});
