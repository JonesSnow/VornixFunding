import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { WalletScanResult } from '@/lib/payments/wallet-chain';
import { sessionCredentialTag } from '@/lib/auth/session-credential';

const emailMocks = vi.hoisted(() => ({
  queueCustomerEmail: vi.fn().mockResolvedValue('integration-email'),
  deliverEmailOutboxMessage: vi.fn().mockResolvedValue('sent'),
}));
const senderAddress = '0x0000000000000000000000000000000000000001';

const walletMocks = vi.hoisted(() => {
  let transferSequence = 0;
  return {
    getDirectWalletAddress: vi.fn(() => '0x0000000000000000000000000000000000001234'),
    getWalletQuoteStartBlock: vi.fn(async () => 190n),
    scanWalletTransfer: vi.fn(async (input: { nextBlock: bigint; createdAt: Date }): Promise<WalletScanResult> => {
      const hash = `0x${String(++transferSequence).padStart(64, '0')}`;
      return { nextBlock: input.nextBlock + 1n, scannedThrough: input.nextBlock + 1n,
        scannedThroughTime: new Date(), safeHead: input.nextBlock + 64n,
        transfer: { id: `137:${hash}:0x0`, hash, blockNumber: input.nextBlock, blockTime: new Date(), inWindow: true } };
    }),
  };
});

const providerMocks = vi.hoisted(() => {
  const payments = new Map<string, {
    paymentId: string; paymentStatus: string; orderId: string; priceAmount: string; priceCurrency: string;
    payAmount: string; actuallyPaid: string; payCurrency: string; network: string;
  }>();
  return {
    reset: () => payments.clear(),
    getNowPaymentsCurrencies: vi.fn(async () => ['btc', 'eth']),
    createNowPaymentsPayment: vi.fn(async (input: { orderId: string; priceAmount: string; priceCurrency: string; payCurrency: string }) => {
      const paymentId = `integration-${input.orderId}`;
      const payment = {
        paymentId,
        paymentStatus: 'finished',
        orderId: input.orderId,
        priceAmount: input.priceAmount,
        priceCurrency: input.priceCurrency.toLowerCase(),
        payAmount: '0.00042',
        actuallyPaid: '0.00042',
        payCurrency: input.payCurrency.toLowerCase(),
        network: 'bitcoin',
      };
      payments.set(paymentId, payment);
      return {
        paymentId,
        paymentStatus: 'waiting',
        payAddress: 'integration-provider-address',
        payAmount: payment.payAmount,
        payCurrency: payment.payCurrency,
        network: payment.network,
        payinExtraId: null,
        payinExtraIdName: null,
        expiresAt: new Date(Date.now() + 30 * 60 * 1000),
      };
    }),
    getNowPaymentsPayment: vi.fn(async (paymentId: string) => {
      const payment = payments.get(paymentId);
      if (!payment) throw new Error('Unknown integration payment');
      return payment;
    }),
  };
});

vi.mock('@/lib/email/outbox', () => emailMocks);
vi.mock('@/lib/payments/wallet-chain', () => walletMocks);
vi.mock('@/lib/payments/direct-wallet-worker', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/lib/payments/direct-wallet-worker')>(),
  shouldStartDirectWalletWorker: () => false,
}));
vi.mock('@/lib/payments/nowpayments', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/payments/nowpayments')>();
  return {
    ...actual,
    getNowPaymentsCurrencies: providerMocks.getNowPaymentsCurrencies,
    createNowPaymentsPayment: providerMocks.createNowPaymentsPayment,
    getNowPaymentsPayment: providerMocks.getNowPaymentsPayment,
  };
});

const enabled = process.env.VORNIX_INTEGRATION_TESTS === 'true';
const lifecycleAgentId = `integration-lifecycle-${randomUUID()}`;

describe.skipIf(!enabled)('local PostgreSQL crypto purchase and MT5 allocation flow', () => {
  let prisma: Awaited<ReturnType<(typeof import('@/lib/prisma'))['getPrisma']>>;
  let evaluationPost: typeof import('@/app/api/v1/evaluations/route')['POST'];
  let checkoutGet: typeof import('@/app/api/customer/checkout/route')['GET'];
  let checkoutPost: typeof import('@/app/api/customer/checkout/route')['POST'];
  let inventoryGet: typeof import('@/app/api/v1/inventory/route')['GET'];
  let customerEvaluationsGet: typeof import('@/app/api/customer/evaluations/route')['GET'];
  let agentQueueGet: typeof import('@/app/api/monitoring/agent/route')['GET'];
  let monitoringIngestPost: typeof import('@/app/api/monitoring/ingest/route')['POST'];
  let customerRefundPost: typeof import('@/app/api/customer/refunds/route')['POST'];
  let refreshCryptoCheckout: typeof import('@/lib/payments/purchase')['refreshCryptoCheckout'];
  let fulfillPaidOrder: typeof import('@/lib/payments/purchase')['fulfillPaidOrder'];
  let reconcilePaidCryptoOrders: typeof import('@/lib/payments/purchase')['reconcilePaidCryptoOrders'];
  let fulfillPaidCryptoOrdersForAccount: typeof import('@/lib/payments/purchase')['fulfillPaidCryptoOrdersForAccount'];
  let reconcilePendingDirectWalletCheckouts: typeof import('@/lib/payments/direct-wallet')['reconcilePendingDirectWalletCheckouts'];
  let encryptCredential: typeof import('@/lib/monitoring/credentials')['encryptCredential'];
  let customerId: string | undefined;
  let lifecycleCustomerId: string | undefined;
  let productId: string | undefined;
  let lifecycleProductId: string | undefined;
  let accountDbId: string | undefined;
  let expiryAccountDbId: string | undefined;
  let lifecycleAccountDbId: string | undefined;
  let resetAdminId: string | undefined;
  let discountCodeId: string | undefined;
  let connected = false;

  beforeAll(async () => {
    const { ensureLocalDatabase } = await import('../../scripts/local-postgres.mjs');
    const localDatabaseUrl = ensureLocalDatabase();
    const database = new URL(localDatabaseUrl);
    if (database.hostname !== '127.0.0.1' || database.port !== '55432' || database.pathname !== '/vornix_dev') {
      throw new Error('Integration test is restricted to the local VORNIX development database');
    }
    process.env.VORNIX_DATABASE_MODE = 'local';
    process.env.DATABASE_URL = localDatabaseUrl;
    process.env.DATABASE_URL_UNPOOLED = localDatabaseUrl;
    process.env.NEXTAUTH_URL = 'http://127.0.0.1:3000';
    process.env.NEXTAUTH_SECRET = randomBytes(32).toString('hex');
    process.env.CREDENTIAL_ENCRYPTION_KEY ||= randomBytes(32).toString('hex');
    process.env.MONITORING_AGENT_API_KEY ||= randomBytes(32).toString('hex');
    process.env.NOWPAYMENTS_API_KEY = 'integration-only-provider-key';
    process.env.NOWPAYMENTS_MODE = 'sandbox';
    process.env.VORNIX_MOCK_DATA = '';

    const prismaModule = await import('@/lib/prisma');
    prisma = prismaModule.getPrisma();
    if (!prisma) throw new Error('Integration test requires the local PostgreSQL DATABASE_URL');
    evaluationPost = (await import('@/app/api/v1/evaluations/route')).POST;
    checkoutGet = (await import('@/app/api/customer/checkout/route')).GET;
    checkoutPost = (await import('@/app/api/customer/checkout/route')).POST;
    inventoryGet = (await import('@/app/api/v1/inventory/route')).GET;
    customerEvaluationsGet = (await import('@/app/api/customer/evaluations/route')).GET;
    agentQueueGet = (await import('@/app/api/monitoring/agent/route')).GET;
    monitoringIngestPost = (await import('@/app/api/monitoring/ingest/route')).POST;
    customerRefundPost = (await import('@/app/api/customer/refunds/route')).POST;
    ({ refreshCryptoCheckout, fulfillPaidOrder, reconcilePaidCryptoOrders, fulfillPaidCryptoOrdersForAccount } = await import('@/lib/payments/purchase'));
    reconcilePendingDirectWalletCheckouts = (await import('@/lib/payments/direct-wallet')).reconcilePendingDirectWalletCheckouts;
    encryptCredential = (await import('@/lib/monitoring/credentials')).encryptCredential;
    await prisma.$connect();
    connected = true;
  });

  afterAll(async () => {
    if (!prisma || !connected) return;
    if (customerId) {
      const [ownedEvaluations, ownedOrders] = await Promise.all([
        prisma.evaluation.findMany({ where: { customerId }, select: { id: true } }),
        prisma.order.findMany({ where: { customerId }, select: { id: true } }),
      ]);
      const ownedRefunds = await prisma.refund.findMany({ where: { orderId: { in: ownedOrders.map((order) => order.id) } }, select: { id: true } });
      const resourceIds = [...ownedEvaluations.map((item) => item.id), ...ownedOrders.map((item) => item.id), ...ownedRefunds.map((item) => item.id), accountDbId, expiryAccountDbId].filter((id): id is string => Boolean(id));
      await prisma.auditLog.deleteMany({ where: { OR: [{ userId: customerId }, { resourceId: { in: resourceIds } }] } });
      await prisma.notification.deleteMany({ where: { userId: customerId } });
      await prisma.evaluation.deleteMany({ where: { customerId } });
      await prisma.discountRedemption.deleteMany({ where: { orderId: { in: ownedOrders.map((order) => order.id) } } });
      await prisma.refund.deleteMany({ where: { orderId: { in: ownedOrders.map((order) => order.id) } } });
      await prisma.payment.deleteMany({ where: { orderId: { in: ownedOrders.map((order) => order.id) } } });
      await prisma.order.deleteMany({ where: { customerId } });
    }
    if (lifecycleCustomerId) {
      const [ownedEvaluations, ownedOrders] = await Promise.all([
        prisma.evaluation.findMany({ where: { customerId: lifecycleCustomerId }, select: { id: true } }),
        prisma.order.findMany({ where: { customerId: lifecycleCustomerId }, select: { id: true } }),
      ]);
      const ownedRefunds = await prisma.refund.findMany({ where: { orderId: { in: ownedOrders.map((order) => order.id) } }, select: { id: true } });
      const resourceIds = [...ownedEvaluations.map((item) => item.id), ...ownedOrders.map((item) => item.id), ...ownedRefunds.map((item) => item.id), lifecycleAccountDbId].filter((id): id is string => Boolean(id));
      await prisma.auditLog.deleteMany({ where: { OR: [{ userId: lifecycleCustomerId }, { resourceId: { in: resourceIds } }] } });
      await prisma.notification.deleteMany({ where: { userId: lifecycleCustomerId } });
      await prisma.evaluation.deleteMany({ where: { customerId: lifecycleCustomerId } });
      await prisma.refund.deleteMany({ where: { orderId: { in: ownedOrders.map((order) => order.id) } } });
      await prisma.payment.deleteMany({ where: { orderId: { in: ownedOrders.map((order) => order.id) } } });
      await prisma.order.deleteMany({ where: { customerId: lifecycleCustomerId } });
      await prisma.user.deleteMany({ where: { id: lifecycleCustomerId } });
    }
    if (discountCodeId) await prisma.discountCode.deleteMany({ where: { id: discountCodeId } });
    if (accountDbId) {
      await prisma.accountSnapshot.deleteMany({ where: { accountId: accountDbId } });
      await prisma.mT5Account.deleteMany({ where: { id: accountDbId } });
    }
    if (expiryAccountDbId) {
      await prisma.accountSnapshot.deleteMany({ where: { accountId: expiryAccountDbId } });
      await prisma.mT5Account.deleteMany({ where: { id: expiryAccountDbId } });
    }
    if (lifecycleAccountDbId) {
      await prisma.accountSnapshot.deleteMany({ where: { accountId: lifecycleAccountDbId } });
      await prisma.mT5Account.deleteMany({ where: { id: lifecycleAccountDbId } });
    }
    await prisma.monitoringAgent.deleteMany({ where: { agentId: lifecycleAgentId } });
    if (resetAdminId) {
      await prisma.auditLog.deleteMany({ where: { userId: resetAdminId } });
      await prisma.user.delete({ where: { id: resetAdminId } });
    }
    if (productId) {
      await prisma.stage.deleteMany({ where: { productId } });
      await prisma.product.deleteMany({ where: { id: productId } });
    }
    if (lifecycleProductId) {
      await prisma.stage.deleteMany({ where: { productId: lifecycleProductId } });
      await prisma.product.deleteMany({ where: { id: lifecycleProductId } });
    }
    if (customerId) {
      await prisma.auditLog.deleteMany({ where: { userId: customerId } });
      await prisma.user.deleteMany({ where: { id: customerId } });
    }
    await prisma.$disconnect();
  });

  it('reserves verified idle stock, assigns it after provider confirmation and records paid history', async () => {
    providerMocks.reset();
    const suffix = randomUUID();
    const now = new Date();
    const demoPassword = `integration-only-${suffix}`;
    const customer = await prisma.user.create({
      data: {
        email: `order-flow-${suffix}@example.invalid`, name: 'VORNIX Integration Trader',
        password: 'not-used-by-this-integration-check', emailVerified: now, role: 'CUSTOMER',
      },
      select: { id: true, email: true },
    });
    customerId = customer.id;

    const product = await prisma.product.create({
      data: {
        name: `Integration Beginner ${suffix.slice(0, 8)}`, category: 'BEGINNER', tier: 'beginner', size: 'K5', currency: 'USD',
        price: '7.00', profitTarget: '5.00', dailyDrawdown: '5.00', maxLoss: '10.00', rewardShare: 80,
        isPublished: true, publishedAt: now,
        stages: { create: [{ name: 'Foundation', stage: 'ONE', target: '5.00', maxLoss: '10.00', dailyLoss: '5.00', overallLoss: '10.00', overallLossType: 'STATIC', tradingDays: 3 }] },
      },
      select: { id: true },
    });
    productId = product.id;
    const discount = await prisma.discountCode.create({
      data: {
        code: `INTEGRATION-${suffix.slice(0, 8).toUpperCase()}`, kind: 'PERCENTAGE', value: '10.00', isActive: true,
        maxRedemptions: 1, maxRedemptionsPerCustomer: 1, productCategory: 'BEGINNER',
      },
      select: { id: true, code: true },
    });
    discountCodeId = discount.id;
    const account = await prisma.mT5Account.create({
      data: {
        accountId: `integration-${suffix.slice(0, 24)}`, broker: 'Integration Demo Broker', server: `Integration-Demo-${suffix.slice(0, 8)}`,
        login: `test-${suffix.slice(0, 12)}`, password: encryptCredential(demoPassword), size: 'K5', category: 'BEGINNER', currency: 'USD',
        leverage: 100, accountMode: 'DEMO', status: 'AVAILABLE', monitoringStatus: 'HEALTHY', lastVerifiedAt: now, lastHeartbeat: now,
      },
      select: { id: true },
    });
    accountDbId = account.id;
    await prisma.accountSnapshot.create({
      data: {
        accountId: account.id, timestamp: now, agentId: `integration-${suffix.slice(0, 12)}`, equity: '5000.00', balance: '5000.00',
        profit: '0.00', margin: '0.00', freeMargin: '5000.00', currency: 'USD', leverage: 100, terminalConnected: true,
      },
    });

    const { encode } = await import('next-auth/jwt');
    const sessionToken = await encode({ token: { sub: customer.id, role: 'CUSTOMER', credentialTag: sessionCredentialTag(customer.id, 'not-used-by-this-integration-check') }, secret: process.env.NEXTAUTH_SECRET!, maxAge: 60 * 60 });
    const readinessResponse = await checkoutGet(new NextRequest(`http://127.0.0.1/api/customer/checkout?productId=${product.id}`, {
      headers: { authorization: `Bearer ${sessionToken}` },
    }));
    expect(readinessResponse.status).toBe(200);
    expect(await readinessResponse.json()).toMatchObject({
      stockCount: 1, cryptoEnabled: true, providerAvailable: null,
      currencies: expect.arrayContaining(['usdc-polygon', 'usdc-base', 'usdc-arbitrum', 'usdt-bsc']),
    });
    expect(walletMocks.getWalletQuoteStartBlock).not.toHaveBeenCalled();
    const publicInventoryResponse = await inventoryGet(new NextRequest('http://127.0.0.1/api/v1/inventory?category=BEGINNER&size=K5'));
    expect(publicInventoryResponse.status).toBe(200);
    expect(await publicInventoryResponse.json()).toMatchObject({ count: 1 });
    const legacyRequest = await evaluationPost(new NextRequest('http://127.0.0.1/api/v1/evaluations', {
      method: 'POST', headers: { authorization: `Bearer ${sessionToken}`, 'content-type': 'application/json' }, body: JSON.stringify({ productId: product.id }),
    }));
    expect(legacyRequest.status).toBe(410);
    expect(await prisma.order.count({ where: { customerId: customer.id } })).toBe(0);
    expect(await prisma.mT5Account.findUnique({ where: { id: account.id }, select: { status: true } })).toEqual({ status: 'AVAILABLE' });

    const checkoutResponse = await checkoutPost(new NextRequest('http://127.0.0.1/api/customer/checkout', {
      method: 'POST',
      headers: { authorization: `Bearer ${sessionToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ productId: product.id, payCurrency: 'usdc-polygon', discountCode: discount.code, idempotencyKey: randomUUID() }),
    }));
    const checkoutBody = await checkoutResponse.json();
    expect(checkoutResponse.status).toBe(201);
    expect(checkoutBody.checkout).toMatchObject({ status: 'PENDING', payCurrency: 'usdc-polygon', address: '0x0000000000000000000000000000000000001234' });
    const orderId = checkoutBody.checkout.orderId as string;

    const reservedOrder = await prisma.order.findUnique({ where: { id: orderId }, include: { evaluation: true, payments: true, discountRedemption: true } });
    expect(reservedOrder?.status).toBe('PENDING');
    expect(reservedOrder?.evaluation).toBeNull();
    expect(reservedOrder?.payments).toHaveLength(1);
    expect(reservedOrder?.payments[0].status).toBe('PENDING');
    expect(reservedOrder?.payments[0].senderAddress).toBeNull();
    expect(reservedOrder?.amount.toString()).toBe('6.3');
    expect(reservedOrder?.discountRedemption?.codeValue).toBe(discount.code);
    expect(Number(reservedOrder?.discountRedemption?.finalAmount)).toBe(6.3);
    expect(await prisma.mT5Account.findUnique({ where: { id: account.id }, select: { status: true, customerId: true, monitoringStatus: true } }))
      .toEqual({ status: 'RESERVED', customerId: null, monitoringStatus: 'DISABLED' });
    const stockQueue = await agentQueueGet(new NextRequest('http://127.0.0.1/api/monitoring/agent/queue', {
      headers: { authorization: `Bearer ${process.env.MONITORING_AGENT_API_KEY}` },
    }));
    const queuedStock = (await stockQueue.json()).accounts.find((item: { id: string }) => item.id === account.id);
    expect(stockQueue.status).toBe(200);
    expect(queuedStock).toBeUndefined();

    const olderScanStarted = Promise.withResolvers<void>();
    const letOlderScanFinish = Promise.withResolvers<void>();
    walletMocks.scanWalletTransfer.mockImplementationOnce(async (input) => {
      olderScanStarted.resolve();
      await letOlderScanFinish.promise;
      return {
        nextBlock: input.nextBlock + 1n, scannedThrough: input.nextBlock,
        scannedThroughTime: new Date(Date.now() + 3_600_000), safeHead: input.nextBlock + 64n, transfer: null,
      };
    });
    const olderStatusCheck = refreshCryptoCheckout(orderId, customer.id);
    await olderScanStarted.promise;
    const settled = await refreshCryptoCheckout(orderId, customer.id).finally(() => letOlderScanFinish.resolve());
    expect(await olderStatusCheck).toMatchObject({ status: 'FULFILLED', fulfilled: true });
    expect(walletMocks.scanWalletTransfer).toHaveBeenCalledWith(expect.objectContaining({ walletAddress: '0x0000000000000000000000000000000000001234' }));
    expect(settled).toMatchObject({ status: 'FULFILLED', fulfilled: true });
    const fulfilledOrder = await prisma.order.findUnique({ where: { id: orderId }, include: { evaluation: true, payments: true } });
    expect(fulfilledOrder?.status).toBe('FULFILLED');
    expect(fulfilledOrder?.evaluation).toMatchObject({ status: 'PENDING', customerId: customer.id, accountId: account.id });
    expect(fulfilledOrder?.payments[0].status).toBe('COMPLETED');
    expect(await prisma.auditLog.count({ where: { action: 'VERIFY_DIRECT_WALLET_PAYMENT', resourceId: fulfilledOrder?.payments[0].id } })).toBe(1);
    const purchaseUpdates = await prisma.notification.findMany({
      where: { userId: customer.id, eventKey: { startsWith: `order:${orderId}:` } },
      select: { type: true, title: true, content: true },
    });
    expect(purchaseUpdates.map((item) => item.type).sort()).toEqual(['ACCOUNT_ASSIGNED', 'PAYMENT_CONFIRMED']);
    expect(JSON.stringify(purchaseUpdates)).not.toContain(demoPassword);
    await fulfillPaidOrder(orderId);
    expect(await prisma.notification.count({ where: { userId: customer.id, eventKey: { startsWith: `order:${orderId}:` } } })).toBe(2);
    expect(await prisma.mT5Account.findUnique({ where: { id: account.id }, select: { status: true, customerId: true, monitoringStatus: true } }))
      .toEqual({ status: 'ASSIGNED', customerId: customer.id, monitoringStatus: 'STARTING' });

    const fulfillmentEmail = emailMocks.queueCustomerEmail.mock.calls.map(([, input]) => input)
      .find((input) => input.eventKey === `order:${orderId}:crypto-fulfilled`);
    expect(fulfillmentEmail).toMatchObject({ to: customer.email, eventKey: `order:${orderId}:crypto-fulfilled` });
    expect(fulfillmentEmail?.paragraphs.join(' ')).toContain(`Master password: ${demoPassword}.`);

    const historyResponse = await customerEvaluationsGet(new NextRequest('http://127.0.0.1/api/customer/evaluations', {
      headers: { authorization: `Bearer ${sessionToken}` },
    }));
    const history = await historyResponse.json();
    expect(historyResponse.status).toBe(200);
    expect(history.evaluations.find((item: { order: { id: string } | null }) => item.order?.id === orderId)?.order)
      .toMatchObject({ status: 'FULFILLED', amount: '6.3', currency: 'USD', paymentStatus: 'COMPLETED' });

    const expiryAccount = await prisma.mT5Account.create({
      data: {
        accountId: `expiry-${suffix.slice(0, 24)}`, broker: 'Integration Demo Broker', server: `Integration-Demo-${suffix.slice(0, 8)}`,
        login: `expiry-${suffix.slice(0, 12)}`, password: encryptCredential(demoPassword), size: 'K5', category: 'BEGINNER', currency: 'USD',
        leverage: 100, accountMode: 'DEMO', status: 'AVAILABLE', monitoringStatus: 'DISABLED', lastVerifiedAt: now,
      }, select: { id: true },
    });
    expiryAccountDbId = expiryAccount.id;
    await prisma.accountSnapshot.create({ data: {
      accountId: expiryAccount.id, timestamp: now, agentId: `expiry-${suffix.slice(0, 12)}`,
      equity: '5000.00', balance: '5000.00', profit: '0.00', margin: '0.00', freeMargin: '5000.00',
      currency: 'USD', leverage: 100, terminalConnected: true,
    } });
    const requestId = randomUUID();
    const sendExpiringCheckout = (fromAddress = senderAddress) => checkoutPost(new NextRequest('http://127.0.0.1/api/customer/checkout', {
      method: 'POST', headers: { authorization: `Bearer ${sessionToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ productId: product.id, payCurrency: 'usdc-polygon', senderAddress: fromAddress, idempotencyKey: requestId }),
    }));
    const expiringCheckout = await sendExpiringCheckout();
    expect(expiringCheckout.status).toBe(201);
    const expiringQuote = (await expiringCheckout.json()).checkout;
    const expiringOrderId = expiringQuote.orderId as string;
    const beforeReplay = await prisma.order.count({ where: { customerId: customer.id } });
    const repeatedCheckout = await sendExpiringCheckout();
    expect(repeatedCheckout.status).toBe(201);
    expect((await repeatedCheckout.json()).checkout).toEqual(expiringQuote);
    expect(await prisma.order.count({ where: { customerId: customer.id } })).toBe(beforeReplay);
    const changedSender = await sendExpiringCheckout(`0x${'8'.repeat(40)}`);
    expect(changedSender.status).toBe(201);
    expect((await changedSender.json()).checkout.orderId).toBe(expiringOrderId);
    expect(await prisma.order.findUnique({ where: { id: expiringOrderId }, select: { reservedAccountId: true } }))
      .toMatchObject({ reservedAccountId: expiryAccount.id });

    const slowCursorRead = Promise.withResolvers<void>();
    const resumeSlowCursorRead = Promise.withResolvers<void>();
    walletMocks.scanWalletTransfer.mockImplementationOnce(async () => {
      slowCursorRead.resolve();
      await resumeSlowCursorRead.promise;
      return { nextBlock: 191n, scannedThrough: 190n, scannedThroughTime: new Date(), safeHead: 190n, transfer: null };
    }).mockResolvedValueOnce({
      nextBlock: 192n, scannedThrough: 191n, scannedThroughTime: new Date(), safeHead: 191n, transfer: null,
    });
    const slowCursorCheck = refreshCryptoCheckout(expiringOrderId, customer.id);
    await slowCursorRead.promise;
    await refreshCryptoCheckout(expiringOrderId, customer.id).finally(() => resumeSlowCursorRead.resolve());
    expect(await slowCursorCheck).toMatchObject({ status: 'PENDING', fulfilled: false });
    expect(await prisma.payment.findFirst({ where: { orderId: expiringOrderId }, select: { providerPayload: true } }))
      .toMatchObject({ providerPayload: { nextBlock: '192' } });

    await prisma.payment.updateMany({ where: { orderId: expiringOrderId }, data: { expiresAt: new Date(Date.now() - 60_000) } });
    walletMocks.scanWalletTransfer.mockResolvedValueOnce({
      nextBlock: 193n, scannedThrough: 192n, scannedThroughTime: new Date(), safeHead: 256n, transfer: null,
    });
    expect(await refreshCryptoCheckout(expiringOrderId, customer.id)).toMatchObject({ status: 'EXPIRED', fulfilled: false });
    expect(await prisma.order.findUnique({ where: { id: expiringOrderId }, select: { status: true, reservedAccountId: true } }))
      .toMatchObject({ status: 'FAILED', reservedAccountId: null });
    expect(await prisma.mT5Account.findUnique({ where: { id: expiryAccount.id }, select: { status: true, customerId: true } }))
      .toEqual({ status: 'AVAILABLE', customerId: null });

    walletMocks.scanWalletTransfer.mockResolvedValueOnce({
      nextBlock: 193n, scannedThrough: 192n, scannedThroughTime: new Date(), safeHead: 256n, transfer: null,
    });
    expect(await reconcilePendingDirectWalletCheckouts(3)).toMatchObject({ checked: 1, errors: 0 });
    expect(await prisma.payment.findFirst({ where: { orderId: expiringOrderId }, select: { status: true, onchainTransferId: true } }))
      .toEqual({ status: 'EXPIRED', onchainTransferId: null });
    const lateTransferHash = `0x${'c'.repeat(64)}`;
    walletMocks.scanWalletTransfer.mockResolvedValueOnce({
      nextBlock: 194n, scannedThrough: 193n, scannedThroughTime: new Date(), safeHead: 256n,
      transfer: { id: `137:${lateTransferHash}:0x0`, hash: lateTransferHash,
        blockNumber: 193n, blockTime: new Date(), inWindow: false },
    });
    expect(await reconcilePendingDirectWalletCheckouts(3)).toMatchObject({ checked: 1, errors: 0 });
    expect(await prisma.payment.findFirst({ where: { orderId: expiringOrderId }, select: { status: true, onchainTransferId: true } }))
      .toEqual({ status: 'DISPUTED', onchainTransferId: `137:${lateTransferHash}:0x0` });
    expect(await prisma.order.findUnique({ where: { id: expiringOrderId }, select: { status: true, reservedAccountId: true } }))
      .toEqual({ status: 'FAILED', reservedAccountId: null });
    expect(await prisma.auditLog.findFirst({ where: { resource: 'Payment', action: 'LATE_DIRECT_WALLET_TRANSFER_REVIEW_REQUIRED', details: { path: ['orderId'], equals: expiringOrderId } } }))
      .not.toBeNull();
    const lateTransferNotices = emailMocks.queueCustomerEmail.mock.calls.map(([, input]) => input);
    expect(lateTransferNotices).toContainEqual(expect.objectContaining({
      to: customer.email,
      eventKey: `order:${expiringOrderId}:late-wallet-transfer-review`,
      subject: expect.stringMatching(/transfer.*review/i),
    }));

    const replacementOrder = await prisma.order.create({ data: {
      customerId: customer.id, productId: product.id, reservedAccountId: expiryAccount.id,
      amount: '7.00', currency: 'USD', status: 'PENDING', reservationExpiresAt: new Date(Date.now() + 60_000),
      payments: { create: { provider: 'DIRECT_WALLET', status: 'COMPLETED', amount: '7.00', currency: 'USD' } },
    }, select: { id: true } });
    await prisma.mT5Account.update({ where: { id: expiryAccount.id }, data: { status: 'UNHEALTHY', monitoringStatus: 'ERROR' } });

    expect(await fulfillPaidOrder(replacementOrder.id)).toEqual({ status: 'PAID', fulfilled: false });
    expect(await prisma.order.findUnique({ where: { id: replacementOrder.id }, select: { status: true, reservedAccountId: true } }))
      .toEqual({ status: 'PAID', reservedAccountId: null });
    expect(await prisma.mT5Account.findUnique({ where: { id: expiryAccount.id }, select: { status: true } }))
      .toEqual({ status: 'UNHEALTHY' });

    await prisma.mT5Account.update({ where: { id: expiryAccount.id }, data: {
      status: 'AVAILABLE', monitoringStatus: 'DISABLED', lastVerifiedAt: new Date(),
    } });
    // Simulate a restart after the payment confirmation committed and before the order status advanced.
    await prisma.order.update({ where: { id: replacementOrder.id }, data: { status: 'PENDING', createdAt: new Date(Date.now() - 10_000) } });
    const newerPaidOrder = await prisma.order.create({ data: {
      customerId: customer.id, productId: product.id, amount: '7.00', currency: 'USD', status: 'PAID',
      payments: { create: { provider: 'DIRECT_WALLET', status: 'COMPLETED', amount: '7.00', currency: 'USD' } },
    } });
    const publicReadiness = await inventoryGet(new NextRequest('http://127.0.0.1/api/v1/inventory?category=BEGINNER&size=K5'));
    expect(publicReadiness.status).toBe(200);
    expect(await publicReadiness.json()).toMatchObject({ count: 0 });
    const readiness = await checkoutGet(new NextRequest(`http://127.0.0.1/api/customer/checkout?productId=${product.id}`, {
      headers: { authorization: `Bearer ${sessionToken}` },
    }));
    expect(await readiness.json()).toMatchObject({ stockCount: 0, cryptoEnabled: true });

    const newCheckout = await checkoutPost(new NextRequest('http://127.0.0.1/api/customer/checkout', {
      method: 'POST', headers: { authorization: `Bearer ${sessionToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ productId: product.id, payCurrency: 'usdc-polygon', senderAddress, idempotencyKey: randomUUID() }),
    }));
    expect(newCheckout.status).toBe(201);
    const newQuote = (await newCheckout.json()).checkout;
    expect(await prisma.order.findUnique({ where: { id: newQuote.orderId }, select: { reservedAccountId: true } }))
      .toEqual({ reservedAccountId: null });

    await Promise.all([fulfillPaidCryptoOrdersForAccount(expiryAccount.id), fulfillPaidCryptoOrdersForAccount(expiryAccount.id)]);
    expect(await prisma.order.findUnique({ where: { id: replacementOrder.id }, select: {
      status: true, evaluation: { select: { accountId: true, status: true } },
    } })).toMatchObject({ status: 'FULFILLED', evaluation: { accountId: expiryAccount.id, status: 'PENDING' } });
    expect(await prisma.mT5Account.findUnique({ where: { id: expiryAccount.id }, select: { status: true, monitoringStatus: true } }))
      .toEqual({ status: 'ASSIGNED', monitoringStatus: 'STARTING' });
    expect(await prisma.order.findUnique({ where: { id: newerPaidOrder.id }, select: { status: true, reservedAccountId: true } }))
      .toEqual({ status: 'PAID', reservedAccountId: null });
    expect(await prisma.evaluationAllocation.count({ where: { accountId: expiryAccount.id } })).toBe(1);
    expect(await reconcilePaidCryptoOrders(3)).toMatchObject({ fulfilled: 0, errors: 0 });
  });

  it('verifies stock once, leaves reservations idle and monitors only after payment assignment', async () => {
    providerMocks.reset();
    const suffix = randomUUID();
    const customer = await prisma.user.create({
      data: { email: `lifecycle-${suffix}@example.invalid`, name: 'VORNIX Inventory Lifecycle Trader', password: 'integration-only', emailVerified: new Date(), role: 'CUSTOMER' },
      select: { id: true, email: true },
    });
    lifecycleCustomerId = customer.id;
    const product = await prisma.product.create({
      data: {
        name: `Integration Pro ${suffix.slice(0, 8)}`, category: 'PRO', tier: 'pro', size: 'K10', currency: 'USD',
        price: '19.00', profitTarget: '8.00', dailyDrawdown: '5.00', maxLoss: '10.00', rewardShare: 85,
        terms: { version: 'test-reset', risk: { maximumRiskPerTradePercent: 2, maximumCombinedOpenRiskPercent: 4 } },
        isPublished: true, publishedAt: new Date(),
        stages: { create: [{ name: 'Foundation', stage: 'ONE', target: '8.00', maxLoss: '10.00', dailyLoss: '5.00', overallLoss: '10.00', overallLossType: 'STATIC', tradingDays: 3 }] },
      },
      select: { id: true },
    });
    lifecycleProductId = product.id;
    const account = await prisma.mT5Account.create({
      data: {
        accountId: `lifecycle-${suffix.slice(0, 24)}`, broker: 'Integration Demo Broker', server: `Lifecycle-Demo-${suffix.slice(0, 8)}`,
        login: `life-${suffix.slice(0, 12)}`, password: encryptCredential(`integration-only-${suffix}`), size: 'K10', category: 'PRO',
        currency: 'USD', leverage: 100, accountMode: 'UNVERIFIED', status: 'PENDING_VERIFICATION', monitoringStatus: 'DISCONNECTED',
      },
      select: { id: true, login: true, server: true },
    });
    lifecycleAccountDbId = account.id;

    const { encode } = await import('next-auth/jwt');
    const sessionToken = await encode({ token: { sub: customer.id, role: 'CUSTOMER', credentialTag: sessionCredentialTag(customer.id, 'integration-only') }, secret: process.env.NEXTAUTH_SECRET!, maxAge: 60 * 60 });
    const pendingReadiness = await checkoutGet(new NextRequest(`http://127.0.0.1/api/customer/checkout?productId=${product.id}`, {
      headers: { authorization: `Bearer ${sessionToken}` },
    }));
    expect(pendingReadiness.status).toBe(200);
    expect(await pendingReadiness.json()).toMatchObject({ stockCount: 0, cryptoEnabled: true });
    const pendingInventory = await inventoryGet(new NextRequest('http://127.0.0.1/api/v1/inventory?category=PRO&size=K10'));
    expect(pendingInventory.status).toBe(200);
    expect(await pendingInventory.json()).toMatchObject({ count: 0 });
    const agentHeaders = { authorization: `Bearer ${process.env.MONITORING_AGENT_API_KEY}` };
    const earlyCheckout = await checkoutPost(new NextRequest('http://127.0.0.1/api/customer/checkout', {
      method: 'POST', headers: { ...agentHeaders, authorization: `Bearer ${sessionToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ productId: product.id, payCurrency: 'usdc-polygon', senderAddress, idempotencyKey: randomUUID() }),
    }));
    expect(earlyCheckout.status).toBe(201);
    const earlyOrderId = (await earlyCheckout.json()).checkout.orderId as string;
    expect(await prisma.order.count({ where: { customerId: customer.id } })).toBe(1);
    expect(await refreshCryptoCheckout(earlyOrderId, customer.id)).toMatchObject({ status: 'PAID', fulfilled: false });

    const queueBeforeVerification = await agentQueueGet(new NextRequest('http://127.0.0.1/api/monitoring/agent/queue', { headers: agentHeaders }));
    expect(queueBeforeVerification.status).toBe(200);
    expect((await queueBeforeVerification.json()).accounts.find((item: { id: string }) => item.id === account.id))
      .toMatchObject({ id: account.id, status: 'PENDING_VERIFICATION', accountMode: 'UNVERIFIED', historyCursor: null });

    const snapshot = {
      agentId: lifecycleAgentId, accountId: account.id, login: account.login, server: account.server,
      currency: 'USD', accountMode: 'DEMO', terminalConnected: true, verificationComplete: true,
      timestamp: new Date(Date.now() - 2000).toISOString(), balance: 10000, equity: 10000, profit: 0,
      margin: 0, freeMargin: 10000, leverage: 100, positions: [], deals: [{
        ticket: `credit-${suffix.slice(0, 12)}`, positionTicket: null, symbol: '', entry: 'IN', type: '2',
        volume: 0, price: 0, profit: 0, commission: 0, swap: 0, occurredAt: new Date(Date.now() - 60_000).toISOString(),
      }],
    };
    const verifyResponse = await monitoringIngestPost(new NextRequest('http://127.0.0.1/api/monitoring/ingest', {
      method: 'POST', headers: { ...agentHeaders, 'content-type': 'application/json' }, body: JSON.stringify(snapshot),
    }));
    expect(verifyResponse.status).toBe(201);
    expect(await verifyResponse.json()).toMatchObject({ verificationStatus: 'VERIFIED' });
    expect(await prisma.mT5Account.findUnique({ where: { id: account.id }, select: { status: true, customerId: true, monitoringStatus: true } }))
      .toEqual({ status: 'ASSIGNED', customerId: customer.id, monitoringStatus: 'STARTING' });
    expect(await prisma.order.findUnique({ where: { id: earlyOrderId }, select: { status: true } })).toMatchObject({ status: 'FULFILLED' });
    const verifiedReadiness = await checkoutGet(new NextRequest(`http://127.0.0.1/api/customer/checkout?productId=${product.id}`, {
      headers: { authorization: `Bearer ${sessionToken}` },
    }));
    expect(verifiedReadiness.status).toBe(200);
    expect(await verifiedReadiness.json()).toMatchObject({ stockCount: 0, cryptoEnabled: true });
    const verifiedInventory = await inventoryGet(new NextRequest('http://127.0.0.1/api/v1/inventory?category=PRO&size=K10'));
    expect(verifiedInventory.status).toBe(200);
    expect(await verifiedInventory.json()).toMatchObject({ count: 0 });

    const orderId = earlyOrderId;
    const completedOrder = await prisma.order.findUnique({ where: { id: orderId }, include: { evaluation: true, payments: true } });
    expect(completedOrder).toMatchObject({ status: 'FULFILLED', evaluation: { status: 'PENDING', accountId: account.id }, payments: [{ status: 'COMPLETED' }] });

    const assignedQueue = await agentQueueGet(new NextRequest('http://127.0.0.1/api/monitoring/agent/queue', { headers: agentHeaders }));
    expect((await assignedQueue.json()).accounts.find((item: { id: string }) => item.id === account.id))
      .toMatchObject({ id: account.id, status: 'ASSIGNED', accountMode: 'DEMO', historyCursor: new Date(snapshot.timestamp).toISOString() });

    const activeMonitorSync = await monitoringIngestPost(new NextRequest('http://127.0.0.1/api/monitoring/ingest', {
      method: 'POST', headers: { ...agentHeaders, 'content-type': 'application/json' },
      body: JSON.stringify({ ...snapshot, verificationComplete: false, timestamp: new Date().toISOString() }),
    }));
    expect(activeMonitorSync.status).toBe(201);
    expect((await activeMonitorSync.json()).accepted).toBe(true);
    expect(await prisma.accountSnapshot.count({ where: { accountId: account.id } })).toBe(2);
    expect(await prisma.evaluation.findUnique({ where: { orderId }, select: { status: true } })).toMatchObject({ status: 'ACTIVE' });
    expect(await prisma.mT5Account.findUnique({ where: { id: account.id }, select: { status: true, monitoringStatus: true } }))
      .toEqual({ status: 'ASSIGNED', monitoringStatus: 'HEALTHY' });
    expect(emailMocks.queueCustomerEmail).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      to: customer.email, eventKey: `order:${orderId}:crypto-fulfilled`,
    }));

    const completedPaymentId = completedOrder!.payments[0]!.id;
    const refundAttempt = await customerRefundPost(new NextRequest('http://127.0.0.1/api/customer/refunds', {
      method: 'POST', headers: { authorization: `Bearer ${sessionToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ paymentId: completedPaymentId, reason: 'The customer requested a refund.' }),
    }));
    expect(refundAttempt.status).toBe(410);
    expect(await prisma.refund.count({ where: { paymentId: completedPaymentId } })).toBe(0);
    expect(await prisma.payment.findUnique({ where: { id: completedPaymentId }, select: { status: true } }))
      .toEqual({ status: 'COMPLETED' });

    const admin = await prisma.user.create({ data: { email: `reset-admin-${suffix}@example.invalid`, password: 'integration-admin-only', role: 'ADMIN', emailVerified: new Date() } });
    resetAdminId = admin.id;
    const adminToken = await encode({ token: { sub: admin.id, role: 'ADMIN', credentialTag: sessionCredentialTag(admin.id, 'integration-admin-only') }, secret: process.env.NEXTAUTH_SECRET!, maxAge: 3600 });
    const inventoryAdmin = await import('@/app/api/admin/accounts/route');
    const adminRequest = (method: string, body: Record<string, unknown>) => new NextRequest('http://127.0.0.1/api/admin/accounts', {
      method, headers: { authorization: `Bearer ${adminToken}`, 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
    const reset = () => inventoryAdmin.POST(adminRequest('POST', { action: 'release', accountId: account.id, resetConfirmed: true }));
    expect((await reset()).status).toBe(409);
    const priorEvaluationId = completedOrder!.evaluation!.id;
    const historicalDeal = {
      ticket: `historical-${suffix}`, symbol: 'EURUSD', type: '0', entry: 'OUT',
      volume: 0.1, price: 1.1, profit: 100, commission: 0, swap: 0, occurredAt: new Date(),
    };
    await prisma.mT5Deal.create({ data: { ...historicalDeal, accountId: account.id } });
    await prisma.evaluation.update({ where: { id: priorEvaluationId }, data: { status: 'FAILED', completionDate: new Date() } });
    expect((await reset()).status).toBe(202);
    const resetAccount = await prisma.mT5Account.findUniqueOrThrow({ where: { id: account.id }, select: { status: true, password: true, resetConfirmedAt: true } });
    expect(resetAccount).toEqual({ status: 'PENDING_VERIFICATION', password: expect.any(String), resetConfirmedAt: expect.any(Date) });
    expect(await prisma.order.findUnique({ where: { id: orderId }, select: { reservedAccountId: true } })).toEqual({ reservedAccountId: null });
    expect(await prisma.evaluationAllocation.findFirst({ where: { evaluationId: priorEvaluationId }, select: { releasedAt: true } }))
      .toEqual({ releasedAt: expect.any(Date) });
    const verifyReset = (deals = [historicalDeal]) => monitoringIngestPost(new NextRequest('http://127.0.0.1/api/monitoring/ingest', {
      method: 'POST', headers: { ...agentHeaders, 'content-type': 'application/json' },
      body: JSON.stringify({ ...snapshot, deals, timestamp: new Date().toISOString() }),
    }));
    expect((await verifyReset()).status).toBe(201);
    const credentials = await inventoryAdmin.PATCH(adminRequest('PATCH', {
      action: 'edit', accountId: account.id, broker: 'Integration Demo Broker', server: account.server,
      category: 'PRO', size: 'K10', currency: 'USD', leverage: 100, password: `rotated-${suffix}`,
    }));
    expect(credentials.status).toBe(200);
    const resetQueue = await agentQueueGet(new NextRequest('http://127.0.0.1/api/monitoring/agent', { headers: agentHeaders }));
    const latestResetSnapshot = await prisma.accountSnapshot.findFirstOrThrow({ where: { accountId: account.id }, orderBy: { timestamp: 'desc' }, select: { timestamp: true } });
    expect((await resetQueue.json()).accounts.find((entry: { id: string }) => entry.id === account.id))
      .toMatchObject({ historyCursor: latestResetSnapshot.timestamp.toISOString() });
    const reverified = await verifyReset();
    expect(reverified.status).toBe(201);
    expect(await reverified.json()).toMatchObject({ verificationStatus: 'VERIFIED', dealsProcessed: 0 });
    expect(await prisma.mT5Deal.count({ where: { accountId: account.id, ticket: historicalDeal.ticket } })).toBe(1);

    const reused = await checkoutPost(new NextRequest('http://127.0.0.1/api/customer/checkout', {
      method: 'POST', headers: { authorization: `Bearer ${sessionToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ productId: product.id, payCurrency: 'usdc-polygon', senderAddress, idempotencyKey: randomUUID() }),
    }));
    expect(reused.status).toBe(201);
    const reusedId = (await reused.json()).checkout.orderId;
    expect(await prisma.order.findUnique({ where: { id: reusedId }, select: { reservedAccountId: true } })).toEqual({ reservedAccountId: account.id });
    expect(await refreshCryptoCheckout(reusedId, customer.id)).toMatchObject({ status: 'FULFILLED', fulfilled: true });
    const reusedReport = await monitoringIngestPost(new NextRequest('http://127.0.0.1/api/monitoring/ingest', {
      method: 'POST', headers: { ...agentHeaders, 'content-type': 'application/json' },
      body: JSON.stringify({ ...snapshot, deals: [], verificationComplete: false, timestamp: new Date().toISOString() }),
    }));
    expect(await reusedReport.json()).toMatchObject({ autoActivated: true });
    expect(await prisma.evaluationAllocation.count({ where: { accountId: account.id } })).toBe(2);

    const riskReport = await monitoringIngestPost(new NextRequest('http://127.0.0.1/api/monitoring/ingest', {
      method: 'POST', headers: { ...agentHeaders, 'content-type': 'application/json' },
      body: JSON.stringify({ ...snapshot, deals: [], verificationComplete: false, timestamp: new Date().toISOString() }),
    }));
    expect(riskReport.status).toBe(201);
    const { snapshotId } = await riskReport.json();
    expect(await prisma.riskCalculation.findFirst({ where: { snapshotId }, select: { inputs: true } }))
      .toMatchObject({ inputs: { startOfDayBalance: 10_000 } });
  });
});
