import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const mail = vi.hoisted(() => ({
  queueCustomerEmail: vi.fn().mockResolvedValue('test-email'),
  deliverEmailOutboxMessage: vi.fn().mockResolvedValue('sent'),
}));
vi.mock('@/lib/email/outbox', () => mail);

describe.skipIf(process.env.VORNIX_INTEGRATION_TESTS !== 'true')('complimentary order on local PostgreSQL', () => {
  let prisma: NonNullable<ReturnType<typeof import('@/lib/prisma').getPrisma>>;
  let customerId = '';
  let productId = '';
  let codeId = '';
  let accountId = '';
  let orderId = '';

  beforeAll(async () => {
    const { ensureLocalDatabase } = await import('../../scripts/local-postgres.mjs');
    const localUrl = ensureLocalDatabase();
    const target = new URL(localUrl);
    if (target.hostname !== '127.0.0.1' || target.port !== '55432' || target.pathname !== '/vornix_dev') {
      throw new Error('Complimentary order test may only use local VORNIX development PostgreSQL');
    }
    process.env.VORNIX_DATABASE_MODE = 'local';
    process.env.DATABASE_URL = localUrl;
    process.env.DATABASE_URL_UNPOOLED = localUrl;
    process.env.CREDENTIAL_ENCRYPTION_KEY ||= randomBytes(32).toString('hex');
    process.env.VORNIX_MOCK_DATA = '';
    prisma = (await import('@/lib/prisma')).getPrisma()!;
    await prisma.$connect();
  });

  afterAll(async () => {
    if (!prisma) return;
    if (orderId) {
      const evaluation = await prisma.evaluation.findUnique({ where: { orderId }, select: { id: true } });
      const ids = [orderId, accountId, evaluation?.id].filter((id): id is string => Boolean(id));
      await prisma.auditLog.deleteMany({ where: { OR: [{ userId: customerId }, { resourceId: { in: ids } }] } });
      await prisma.notification.deleteMany({ where: { userId: customerId } });
      await prisma.evaluation.deleteMany({ where: { orderId } });
      await prisma.discountRedemption.deleteMany({ where: { orderId } });
      await prisma.payment.deleteMany({ where: { orderId } });
      await prisma.order.deleteMany({ where: { id: orderId } });
    }
    if (accountId) {
      await prisma.accountSnapshot.deleteMany({ where: { accountId } });
      await prisma.mT5Account.deleteMany({ where: { id: accountId } });
    }
    if (codeId) await prisma.discountCode.deleteMany({ where: { id: codeId } });
    if (productId) {
      await prisma.stage.deleteMany({ where: { productId } });
      await prisma.product.deleteMany({ where: { id: productId } });
    }
    if (customerId) await prisma.user.deleteMany({ where: { id: customerId } });
    await prisma.$disconnect();
  });

  it('redeems a 100% code once, queues absent stock, then assigns fresh verified stock', async () => {
    const suffix = randomUUID();
    const now = new Date();
    const existing = await prisma.mT5Account.count({ where: { category: 'BEGINNER', size: 'K1', status: 'AVAILABLE' } });
    expect(existing).toBe(0);
    const customer = await prisma.user.create({ data: {
      email: `promo-${suffix}@example.invalid`, name: 'Promo integration trader', password: 'integration-only',
      emailVerified: now, role: 'CUSTOMER',
    } });
    customerId = customer.id;
    const product = await prisma.product.create({ data: {
      name: `Promo integration ${suffix}`, category: 'BEGINNER', tier: 'beginner', size: 'K1', currency: 'USD',
      price: '12.00', profitTarget: '5.00', dailyDrawdown: '5.00', maxLoss: '10.00', rewardShare: 80,
      isPublished: true, publishedAt: now,
      stages: { create: [{ name: 'Foundation', stage: 'ONE', target: '5.00', maxLoss: '10.00',
        dailyLoss: '5.00', overallLoss: '10.00', overallLossType: 'STATIC', tradingDays: 3 }] },
    } });
    productId = product.id;
    const code = await prisma.discountCode.create({ data: {
      code: `PROMO-${suffix.slice(0, 8).toUpperCase()}`, kind: 'PERCENTAGE', value: '100.00',
      isActive: true, maxRedemptions: 1, maxRedemptionsPerCustomer: 1, productCategory: 'BEGINNER',
    } });
    codeId = code.id;

    const { createComplimentaryOrder } = await import('@/lib/payments/promo-order');
    const { fulfillPaidCryptoOrdersForAccount } = await import('@/lib/payments/purchase');
    const input = { customerId, productId, discountCode: code.code, idempotencyKey: randomUUID() };
    const first = await createComplimentaryOrder(input);
    orderId = first.orderId;
    expect(first).toMatchObject({ status: 'PAID', fulfilled: false });
    expect(await createComplimentaryOrder(input)).toEqual(first);
    await expect(createComplimentaryOrder({ ...input, idempotencyKey: randomUUID() })).rejects.toMatchObject({ code: 'INVALID_DISCOUNT' });
    const queued = await prisma.order.findUnique({ where: { id: orderId }, include: { payments: true, discountRedemption: true } });
    expect(Number(queued?.amount)).toBe(0);
    expect(queued?.payments[0]).toMatchObject({ provider: 'PROMO_CODE', status: 'COMPLETED' });
    expect(Number(queued?.discountRedemption?.finalAmount)).toBe(0);
    expect((await prisma.discountCode.findUnique({ where: { id: codeId } }))?.redeemedCount).toBe(1);

    const { encryptCredential } = await import('@/lib/monitoring/credentials');
    const account = await prisma.mT5Account.create({ data: {
      accountId: `promo-${suffix}`, broker: 'Integration Demo Broker', server: `Integration-${suffix}`,
      login: `promo-${suffix}`, password: encryptCredential('integration-only'),
      category: 'BEGINNER', size: 'K1', currency: 'USD', leverage: 100,
      accountMode: 'DEMO', status: 'AVAILABLE', monitoringStatus: 'HEALTHY', lastVerifiedAt: now, lastHeartbeat: now,
    } });
    accountId = account.id;
    await prisma.accountSnapshot.create({ data: {
      accountId, timestamp: now, agentId: `integration-${suffix}`, equity: '1000.00', balance: '1000.00',
      profit: '0.00', margin: '0.00', freeMargin: '1000.00', currency: 'USD', leverage: 100, terminalConnected: true,
    } });
    expect(await fulfillPaidCryptoOrdersForAccount(accountId)).toBe(1);
    const fulfilled = await prisma.order.findUnique({ where: { id: orderId }, include: { evaluation: true } });
    expect(fulfilled?.status).toBe('FULFILLED');
    expect(fulfilled?.evaluation?.accountId).toBe(accountId);
    expect((await prisma.mT5Account.findUnique({ where: { id: accountId } }))?.monitoringStatus).toBe('STARTING');

    await new Promise((resolve) => setTimeout(resolve, 25));
    const freshAt = new Date();
    await prisma.mT5Account.update({ where: { id: accountId }, data: { monitoringStatus: 'HEALTHY', lastHeartbeat: freshAt } });
    await prisma.accountSnapshot.create({ data: {
      accountId, timestamp: freshAt, agentId: `integration-post-assignment-${suffix}`,
      equity: '1000.00', balance: '1000.00', profit: '0.00', margin: '0.00', freeMargin: '1000.00',
      currency: 'USD', leverage: 100, terminalConnected: true,
    } });
    const { autoActivateReadyEvaluationForAccount } = await import('@/lib/evaluations/activation');
    expect(await autoActivateReadyEvaluationForAccount(accountId)).toBe(true);
    expect((await prisma.evaluation.findUnique({ where: { orderId }, select: { status: true } }))?.status).toBe('ACTIVE');
  });
});
