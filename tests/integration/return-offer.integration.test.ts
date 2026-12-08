import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { Prisma } from '@prisma/client';

const email = vi.hoisted(() => ({
  queueCustomerEmail: vi.fn(async (_tx: unknown, input: { eventKey: string; paragraphs: string[]; action?: { url: string } }) => `test-email:${input.eventKey}`),
  deliverEmailOutboxMessage: vi.fn(async () => 'sent'),
}));
const wallet = vi.hoisted(() => ({
  getDirectWalletAddress: vi.fn(() => '0x0000000000000000000000000000000000001234'),
  getWalletQuoteStartBlock: vi.fn(async () => 190n),
  scanWalletTransfer: vi.fn(async (input: { nextBlock: bigint }) => {
    const { randomBytes } = await import('node:crypto');
    const hash = `0x${randomBytes(32).toString('hex')}`;
    return {
      nextBlock: input.nextBlock + 1n,
      scannedThrough: input.nextBlock + 1n,
      scannedThroughTime: new Date(),
      safeHead: input.nextBlock + 64n,
      transfer: { id: `137:${hash}:0x0`, hash, blockNumber: input.nextBlock, blockTime: new Date(), inWindow: true },
    };
  }),
}));

vi.mock('@/lib/email/outbox', () => email);
vi.mock('@/lib/payments/wallet-chain', () => wallet);
vi.mock('@/lib/auth/rate-limit', () => ({ consumeRateLimit: vi.fn(async () => ({ status: 'allowed' })) }));

describe.skipIf(process.env.VORNIX_INTEGRATION_TESTS !== 'true')('failed evaluation return offer and fresh allocation', () => {
  let prisma: NonNullable<ReturnType<typeof import('@/lib/prisma')['getPrisma']>>;
  let checkoutGet: typeof import('@/app/api/customer/checkout/route')['GET'];
  let checkoutPost: typeof import('@/app/api/customer/checkout/route')['POST'];
  let issueFailureReturnOffer: typeof import('@/lib/evaluations/return-offer')['issueFailureReturnOffer'];
  let returnOfferAmount: typeof import('@/lib/evaluations/return-offer')['returnOfferAmount'];
  let refreshDirectWalletCheckout: typeof import('@/lib/payments/direct-wallet')['refreshDirectWalletCheckout'];
  let encryptCredential: typeof import('@/lib/monitoring/credentials')['encryptCredential'];
  const created: { customerId?: string; adminId?: string; productId?: string; accountId?: string; sourceEvaluationId?: string } = {};

  beforeAll(async () => {
    const { ensureLocalDatabase } = await import('../../scripts/local-postgres.mjs');
    const localUrl = ensureLocalDatabase();
    const target = new URL(localUrl);
    if (target.hostname !== '127.0.0.1' || target.port !== '55432' || target.pathname !== '/vornix_dev') {
      throw new Error('Return-offer integration tests require the local VORNIX development database');
    }
    process.env.VORNIX_DATABASE_MODE = 'local';
    process.env.DATABASE_URL = localUrl;
    process.env.DATABASE_URL_UNPOOLED = localUrl;
    process.env.VORNIX_MOCK_DATA = '';
    process.env.NEXTAUTH_URL = 'http://127.0.0.1:3000';
    process.env.NEXTAUTH_SECRET = randomBytes(32).toString('hex');
    process.env.CREDENTIAL_ENCRYPTION_KEY ||= randomBytes(32).toString('hex');
    process.env.MONITORING_AGENT_API_KEY ||= randomBytes(32).toString('hex');
    const db = (await import('@/lib/prisma')).getPrisma();
    if (!db) throw new Error('Local PostgreSQL is required');
    prisma = db;
    await prisma.$connect();
    ({ GET: checkoutGet, POST: checkoutPost } = await import('@/app/api/customer/checkout/route'));
    ({ issueFailureReturnOffer, returnOfferAmount } = await import('@/lib/evaluations/return-offer'));
    ({ refreshDirectWalletCheckout } = await import('@/lib/payments/direct-wallet'));
    ({ encryptCredential } = await import('@/lib/monitoring/credentials'));
  }, 60_000);

  afterAll(async () => {
    if (!prisma || !created.customerId) return;
    const orderIds = (await prisma.order.findMany({ where: { customerId: created.customerId }, select: { id: true } })).map((row) => row.id);
    const paymentIds = (await prisma.payment.findMany({ where: { orderId: { in: orderIds } }, select: { id: true } })).map((row) => row.id);
    const evaluationIds = (await prisma.evaluation.findMany({ where: { customerId: created.customerId }, select: { id: true } })).map((row) => row.id);
    await prisma.auditLog.deleteMany({ where: { OR: [
      { userId: created.customerId },
      { resourceId: { in: [...orderIds, ...paymentIds, ...evaluationIds, created.accountId].filter((id): id is string => Boolean(id)) } },
    ] } });
    for (const evaluationId of evaluationIds) {
      await prisma.notification.deleteMany({ where: { eventKey: { startsWith: `evaluation:${evaluationId}:` } } });
    }
    await prisma.notification.deleteMany({ where: { userId: created.customerId } });
    await prisma.violation.deleteMany({ where: { evaluationId: { in: evaluationIds } } });
    await prisma.evaluation.deleteMany({ where: { customerId: created.customerId } });
    await prisma.payment.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.order.deleteMany({ where: { customerId: created.customerId } });
    if (created.accountId) {
      await prisma.accountSnapshot.deleteMany({ where: { accountId: created.accountId } });
      await prisma.mT5Account.deleteMany({ where: { id: created.accountId } });
    }
    if (created.productId) {
      await prisma.stage.deleteMany({ where: { productId: created.productId } });
      await prisma.product.deleteMany({ where: { id: created.productId } });
    }
    await prisma.user.deleteMany({ where: { id: created.customerId } });
    if (created.adminId) await prisma.user.deleteMany({ where: { id: created.adminId } });
    await prisma.$disconnect();
  }, 60_000);

  it('saves one personal offer, rejects reuse, and creates a separate paid evaluation', async () => {
    const suffix = randomUUID();
    const now = new Date();
    const customer = await prisma.user.create({ data: {
      email: `return-offer-${suffix}@example.invalid`, name: 'Return Offer Trader',
      emailVerified: now, role: 'CUSTOMER',
    } });
    created.customerId = customer.id;
    const admin = await prisma.user.create({ data: {
      email: `return-offer-admin-${suffix}@example.invalid`, role: 'ADMIN', emailVerified: now,
    } });
    created.adminId = admin.id;
    const product = await prisma.product.create({ data: {
      name: `Integration Pro ${suffix.slice(0, 8)}`, category: 'PRO', tier: 'pro', size: 'K10', currency: 'USD',
      price: '19.00', profitTarget: '8.00', dailyDrawdown: '5.00', maxLoss: '10.00', rewardShare: 85,
      isPublished: true, publishedAt: now,
      stages: { create: [{ name: 'Stage 1', stage: 'ONE', target: '8.00', maxLoss: '10.00', dailyLoss: '5.00', overallLoss: '10.00', overallLossType: 'STATIC', tradingDays: 3 }] },
    } });
    created.productId = product.id;
    const originalOrder = await prisma.order.create({ data: {
      customerId: customer.id, productId: product.id, amount: '19.00', currency: 'USD', status: 'FULFILLED', completedAt: now,
    } });
    const source = await prisma.evaluation.create({ data: {
      customerId: customer.id, productId: product.id, orderId: originalOrder.id,
      status: 'FAILED', phase: 'EVALUATION', currentStage: 'ONE', completionDate: now,
      startingBalance: '10000.00', currentBalance: '9000.00', highestEquity: '10000.00',
      dailyLossFloor: '9500.00', overallLossFloor: '9000.00',
      violations: { create: [{ type: 'DAILY_LOSS', severity: 'CRITICAL', detectedAt: now, reason: 'Verified daily loss threshold was reached.' }] },
    } });
    created.sourceEvaluationId = source.id;

    const firstEmails = await prisma.$transaction((tx) => issueFailureReturnOffer(tx, source.id));
    expect(firstEmails.length).toBeGreaterThan(0);
    expect(await prisma.$transaction((tx) => issueFailureReturnOffer(tx, source.id))).toEqual([]);
    const saved = await prisma.evaluation.findUniqueOrThrow({ where: { id: source.id } });
    expect(saved.returnOfferPercent).toBeGreaterThanOrEqual(20);
    expect(saved.returnOfferPercent).toBeLessThanOrEqual(80);
    expect(saved.returnOfferBaseAmount?.toString()).toBe('19');
    const expected = returnOfferAmount(new Prisma.Decimal('19.00'), saved.returnOfferPercent!);
    const promotionalEmail = email.queueCustomerEmail.mock.calls.map(([, input]) => input)
      .find((input) => input.eventKey === `evaluation:${source.id}:return-offer`);
    expect(promotionalEmail?.paragraphs.join(' ')).toContain('Verified daily loss threshold was reached.');
    expect(promotionalEmail?.action?.url).toContain(`/customer/evaluations/${source.id}`);
    expect(await prisma.notification.count({ where: { eventKey: `evaluation:${source.id}:return-offer` } })).toBe(1);
    expect(await prisma.notification.count({ where: { userId: admin.id, eventKey: `evaluation:${source.id}:return-offer:admin:${admin.id}` } })).toBe(1);
    expect(email.queueCustomerEmail.mock.calls.map(([, input]) => input.eventKey))
      .toContain(`evaluation:${source.id}:return-offer:admin:${admin.id}`);

    const stock = await prisma.mT5Account.create({ data: {
      broker: 'Integration Demo Broker', server: 'Integration-Demo', login: `return-${suffix.slice(0, 12)}`,
      password: encryptCredential(`test-only-${suffix}`), size: 'K10', category: 'PRO', currency: 'USD',
      leverage: 100, accountMode: 'DEMO', status: 'AVAILABLE', monitoringStatus: 'DISABLED', lastVerifiedAt: now,
    } });
    created.accountId = stock.id;
    await prisma.accountSnapshot.create({ data: {
      accountId: stock.id, timestamp: now, agentId: `return-${suffix.slice(0, 12)}`,
      equity: '10000.00', balance: '10000.00', profit: '0.00', margin: '0.00', freeMargin: '10000.00',
      currency: 'USD', leverage: 100, terminalConnected: true,
    } });
    const { encode } = await import('next-auth/jwt');
    const session = await encode({ token: { sub: customer.id, role: 'CUSTOMER' }, secret: process.env.NEXTAUTH_SECRET!, maxAge: 3600 });
    const headers = { authorization: `Bearer ${session}`, 'content-type': 'application/json' };
    const url = `http://127.0.0.1/api/customer/checkout?productId=${product.id}&resetEvaluationId=${source.id}`;
    const readiness = await checkoutGet(new NextRequest(url, { headers }));
    expect(readiness.status).toBe(200);
    expect((await readiness.json()).returnOffer).toMatchObject({
      evaluationId: source.id, percent: saved.returnOfferPercent, amount: Number(expected), existingOrderId: null,
    });

    const idempotencyKey = randomUUID();
    const checkoutBody = { productId: product.id, resetEvaluationId: source.id,
      payCurrency: 'usdcpolygon', senderAddress: '0x0000000000000000000000000000000000000001', idempotencyKey };
    const post = (body: unknown) => checkoutPost(new NextRequest('http://127.0.0.1/api/customer/checkout', {
      method: 'POST', headers, body: JSON.stringify(body),
    }));
    const invalid = await post({ ...checkoutBody, discountCode: 'STACKED' });
    expect(invalid.status).toBe(400);
    const first = await post(checkoutBody);
    expect(first.status).toBe(201);
    const instructions = (await first.json()).checkout as { orderId: string; amount: number; resetOfEvaluationId: string };
    expect(instructions).toMatchObject({ amount: Number(expected), resetOfEvaluationId: source.id });
    expect((await post(checkoutBody)).status).toBe(201);
    expect((await post({ ...checkoutBody, idempotencyKey: randomUUID() })).status).toBe(400);
    expect(await prisma.order.count({ where: { resetOfEvaluationId: source.id } })).toBe(1);

    const paid = await refreshDirectWalletCheckout(instructions.orderId, customer.id);
    expect(paid).toMatchObject({ status: 'FULFILLED', fulfilled: true });
    const renewedOrder = await prisma.order.findUniqueOrThrow({ where: { id: instructions.orderId }, include: { evaluation: true } });
    expect(renewedOrder).toMatchObject({ status: 'FULFILLED', reservedAccountId: stock.id, resetOfEvaluationId: source.id });
    expect(renewedOrder.evaluation).toMatchObject({ status: 'PENDING', phase: 'EVALUATION', currentStage: 'ONE', accountId: stock.id });
    expect(renewedOrder.evaluation?.id).not.toBe(source.id);
    expect(await prisma.evaluation.findUniqueOrThrow({ where: { id: source.id }, select: { status: true, completionDate: true } }))
      .toMatchObject({ status: 'FAILED', completionDate: now });
    const completedReadiness = await checkoutGet(new NextRequest(url, { headers }));
    expect((await completedReadiness.json()).returnOffer).toMatchObject({
      existingOrderId: instructions.orderId, existingOrderStatus: 'FULFILLED', newEvaluationId: renewedOrder.evaluation?.id,
    });

    // A later failure of the retry must use the original fee, not compound the prior discount.
    await prisma.evaluation.update({ where: { id: renewedOrder.evaluation!.id }, data: { status: 'FAILED', completionDate: new Date() } });
    await prisma.$transaction((tx) => issueFailureReturnOffer(tx, renewedOrder.evaluation!.id));
    const secondOffer = await prisma.evaluation.findUniqueOrThrow({ where: { id: renewedOrder.evaluation!.id } });
    expect(secondOffer.returnOfferBaseAmount?.toString()).toBe('19');
  }, 60_000);
});
