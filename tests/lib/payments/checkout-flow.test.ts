import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@prisma/client';
import { CheckoutError, createCryptoCheckout, expireCheckoutReservations, fulfillPaidCryptoOrdersForAccount, fulfillPaidOrder, reconcilePaidCryptoOrders, refreshCryptoCheckout } from '@/lib/payments/purchase';
import { NowPaymentsError } from '@/lib/payments/nowpayments';

const mocks = vi.hoisted(() => {
  const tx = {
    user: { findUnique: vi.fn(), findMany: vi.fn() },
    product: { findUnique: vi.fn() },
    mT5Account: { findMany: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn() },
    accountSnapshot: { findFirst: vi.fn() },
    order: { create: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    payment: { create: vi.fn(), updateMany: vi.fn() },
    evaluation: { create: vi.fn() },
    evaluationAllocation: { create: vi.fn() },
    discountRedemption: { create: vi.fn() },
    auditLog: { create: vi.fn() },
    notification: { upsert: vi.fn() },
  };
  return {
    tx,
    prisma: {
      $transaction: vi.fn(),
      order: { count: vi.fn(), findMany: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn() },
      payment: { update: vi.fn() },
    },
    getPrisma: vi.fn(),
    reserveDiscountRedemption: vi.fn(),
    createNowPaymentsPayment: vi.fn(),
    getNowPaymentsPayment: vi.fn(),
    queueCustomerEmail: vi.fn(),
    deliverEmailOutboxMessage: vi.fn(),
    decryptCredential: vi.fn(),
  };
});

vi.mock('@/lib/prisma', () => ({ getPrisma: mocks.getPrisma }));
vi.mock('@/lib/evaluations/discount-redemption', () => ({ reserveDiscountRedemption: mocks.reserveDiscountRedemption }));
vi.mock('@/lib/email/outbox', () => ({ queueCustomerEmail: mocks.queueCustomerEmail, deliverEmailOutboxMessage: mocks.deliverEmailOutboxMessage }));
vi.mock('@/lib/monitoring/credentials', () => ({ decryptCredential: mocks.decryptCredential }));
vi.mock('@/lib/payments/nowpayments', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/payments/nowpayments')>();
  return { ...actual, createNowPaymentsPayment: mocks.createNowPaymentsPayment, getNowPaymentsPayment: mocks.getNowPaymentsPayment };
});

const input = { customerId: 'customer-1', productId: 'product-1', payCurrency: 'btc', idempotencyKey: 'checkout-request-0001' };
const initiallyVerifiedAt = new Date(Date.now() - 60_000);

beforeEach(() => {
  vi.clearAllMocks();
  process.env.NOWPAYMENTS_API_KEY = 'test-api-key';
  process.env.NOWPAYMENTS_MODE = 'sandbox';
  mocks.getPrisma.mockReturnValue(mocks.prisma);
  mocks.queueCustomerEmail.mockResolvedValue('mail-1');
  mocks.decryptCredential.mockReturnValue('plain-master-password');
  mocks.prisma.$transaction.mockImplementation((callback) => callback(mocks.tx));
  mocks.prisma.order.findMany.mockResolvedValue([]);
  mocks.prisma.order.findUnique.mockResolvedValue(null);
  mocks.tx.user.findUnique.mockResolvedValue({ id: 'customer-1', emailVerified: new Date() });
  mocks.tx.user.findMany.mockResolvedValue([{ email: 'owner@example.test', name: 'Owner' }]);
  mocks.tx.product.findUnique.mockResolvedValue({
    id: 'product-1', name: 'Foundation 5K', isPublished: true, category: 'BEGINNER', size: 'K5', currency: 'USD', price: '39.00',
    dailyDrawdown: '5', maxLoss: '10', stages: [{ stage: 'ONE' }],
  });
  mocks.tx.mT5Account.findMany.mockResolvedValue([{ id: 'stock-1', category: 'BEGINNER', size: 'K5', lastVerifiedAt: initiallyVerifiedAt, accountSnapshots: [{ timestamp: initiallyVerifiedAt, balance: 5000 }] }]);
  mocks.tx.accountSnapshot.findFirst.mockResolvedValue({ timestamp: initiallyVerifiedAt, balance: 5000 });
  mocks.tx.mT5Account.updateMany.mockResolvedValue({ count: 1 });
  mocks.tx.mT5Account.findUnique.mockResolvedValue(null);
  mocks.tx.order.updateMany.mockResolvedValue({ count: 1 });
  mocks.tx.order.create.mockResolvedValue({ id: 'order-1' });
  mocks.tx.order.findUnique.mockResolvedValue({
    id: 'order-1', status: 'PENDING', customerId: 'customer-1', productId: 'product-1', amount: '39.00', currency: 'USD',
    customer: { id: 'customer-1', email: 'trader@example.test', name: 'Test Trader' },
    payments: [{ id: 'payment-1' }],
    product: { id: 'product-1', name: 'Foundation 5K', category: 'BEGINNER', size: 'K5', currency: 'USD', dailyDrawdown: '5', maxLoss: '10', stages: [{ stage: 'ONE', dailyLoss: '5', overallLoss: '10' }] },
    reservedAccount: { id: 'stock-1', status: 'RESERVED', customerId: null, accountMode: 'DEMO', monitoringStatus: 'DISABLED', lastVerifiedAt: initiallyVerifiedAt, category: 'BEGINNER', size: 'K5', currency: 'USD', broker: 'Demo Broker', server: 'Demo Server', login: '12345', password: 'encrypted-master-password', positions: [], deals: [] },
    evaluation: null,
  });
  mocks.tx.order.update.mockResolvedValue({});
  mocks.tx.payment.create.mockResolvedValue({ id: 'payment-1' });
  mocks.tx.evaluation.create.mockResolvedValue({ id: 'eval-1' });
  mocks.tx.evaluationAllocation.create.mockResolvedValue({ id: 'allocation-1' });
  mocks.tx.auditLog.create.mockResolvedValue({ id: 'audit-1' });
  mocks.prisma.payment.update.mockResolvedValue({});
  mocks.prisma.order.updateMany.mockResolvedValue({ count: 1 });
  mocks.prisma.order.findFirst.mockResolvedValue({
    id: 'order-1', customerId: 'customer-1', amount: '39.00', currency: 'USD',
    product: { id: 'product-1', name: 'Foundation 5K', size: 'K5', category: 'BEGINNER' },
    payments: [{ id: 'payment-1', providerPaymentId: 'np-123', status: 'PENDING', address: 'provider-address', payAmount: new Prisma.Decimal('0.00042'), payCurrency: 'btc', network: 'bitcoin', payinExtraId: null, payinExtraIdName: null, expiresAt: null }],
  });
  mocks.reserveDiscountRedemption.mockResolvedValue(null);
  mocks.createNowPaymentsPayment.mockResolvedValue({
    paymentId: 'np-123', paymentStatus: 'waiting', payAddress: 'provider-address', payAmount: '0.00042',
    payCurrency: 'btc', network: 'bitcoin', payinExtraId: null, payinExtraIdName: null, expiresAt: null,
  });
  mocks.getNowPaymentsPayment.mockResolvedValue({
    paymentId: 'np-123', paymentStatus: 'waiting', orderId: 'order-1', priceAmount: '39.00', priceCurrency: 'usd',
    payAmount: '0.00042', actuallyPaid: '0', payCurrency: 'btc', network: 'bitcoin',
  });
});

describe('crypto checkout creation', () => {
  it('never allocates a PAID order after its only payment was refunded', async () => {
    const original = await mocks.tx.order.findUnique({ where: { id: 'order-1' } });
    mocks.tx.order.findUnique.mockResolvedValueOnce({ ...original, status: 'PAID', payments: [] });

    const result = await fulfillPaidOrder('order-1');

    expect(result).toEqual({ status: 'PAYMENT_NOT_SETTLED', fulfilled: false });
    expect(mocks.tx.mT5Account.updateMany).not.toHaveBeenCalled();
    expect(mocks.tx.evaluation.create).not.toHaveBeenCalled();
  });

  it('releases one expired reservation during each bounded maintenance pass', async () => {
    const now = new Date('2026-11-16T12:00:00.000Z');
    mocks.prisma.order.findMany.mockResolvedValue([
      { id: 'expired-1', payments: [] },
    ]);
    mocks.tx.order.findUnique.mockResolvedValue({
      id: 'expired-1', status: 'PENDING', reservationExpiresAt: new Date(now.getTime() - 1),
      reservedAccountId: 'stock-1', discountRedemption: null, payments: [],
    });

    const released = await expireCheckoutReservations(now, 1);

    expect(released).toBe(1);
    expect(mocks.prisma.order.findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 1 }));
    expect(mocks.tx.order.findUnique).toHaveBeenCalledTimes(2);
    expect(mocks.tx.order.update).toHaveBeenCalledWith({
      where: { id: 'expired-1' },
      data: { status: 'FAILED', reservationExpiresAt: null, reservedAccountId: null },
    });
  });

  it('backs off provider-status retries without releasing an unverified paid reservation', async () => {
    const now = new Date('2026-11-16T12:00:00.000Z');
    mocks.prisma.order.findMany.mockResolvedValue([
      { id: 'expired-1', payments: [{ providerPaymentId: 'np-123' }] },
    ]);
    mocks.getNowPaymentsPayment.mockRejectedValue(new Error('provider unavailable'));

    const released = await expireCheckoutReservations(now, 1);

    expect(released).toBe(0);
    expect(mocks.prisma.order.updateMany).toHaveBeenCalledWith({
      where: { id: 'expired-1', status: 'PENDING', reservationExpiresAt: { lte: now } },
      data: { reservationExpiresAt: new Date(now.getTime() + 10 * 60 * 1000) },
    });
    expect(mocks.tx.mT5Account.updateMany).not.toHaveBeenCalled();
  });

  it('reserves initially verified matching stock without starting idle monitoring or creating an evaluation', async () => {
    const result = await createCryptoCheckout(input);

    expect(result).toMatchObject({ orderId: 'order-1', paymentId: 'np-123', payCurrency: 'btc', address: 'provider-address' });
    expect(mocks.tx.mT5Account.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: 'stock-1', status: 'AVAILABLE', size: 'K5', category: 'BEGINNER', lastVerifiedAt: { not: null } }),
      data: { status: 'RESERVED', monitoringStatus: 'DISABLED' },
    }));
    expect(mocks.tx.mT5Account.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        status: 'AVAILABLE',
        customerId: null,
        accountMode: 'DEMO',
        lastVerifiedAt: { gte: expect.any(Date), lte: expect.any(Date) },
        positions: { none: { isOpen: true } },
        OR: [{ resetConfirmedAt: { not: null } }, { deals: { none: { type: { notIn: expect.arrayContaining(['2', '14']) } } } }],
        accountSnapshots: { some: {} },
      }),
    }));
    expect(mocks.tx.order.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ customerId: 'customer-1', productId: 'product-1', reservedAccountId: 'stock-1', amount: '39.00', status: 'PENDING' }),
    }));
    expect(mocks.tx.payment.create).toHaveBeenCalled();
    expect(mocks.createNowPaymentsPayment).toHaveBeenCalledWith(expect.objectContaining({ orderId: 'order-1', priceAmount: '39.00', priceCurrency: 'USD', payCurrency: 'btc' }));
    expect(mocks.tx.evaluation.create).not.toHaveBeenCalled();
  });

  it('assigns previously verified stock after payment and starts monitoring at assignment', async () => {
    mocks.getNowPaymentsPayment.mockResolvedValue({
      paymentId: 'np-123', paymentStatus: 'finished', orderId: 'order-1', priceAmount: '39.00', priceCurrency: 'usd',
      payAmount: '0.00042', actuallyPaid: '0.00042', payCurrency: 'btc', network: 'bitcoin',
    });

    const result = await refreshCryptoCheckout('order-1', 'customer-1');

    expect(result).toMatchObject({ status: 'FULFILLED', fulfilled: true });
    expect(mocks.tx.mT5Account.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: 'stock-1', status: 'RESERVED', customerId: null, monitoringStatus: 'DISABLED', lastVerifiedAt: { not: null } }),
      data: expect.objectContaining({ status: 'ASSIGNED', customerId: 'customer-1', monitoringStatus: 'STARTING' }),
    }));
    expect(mocks.tx.order.findUnique).toHaveBeenCalledWith(expect.objectContaining({
      include: expect.objectContaining({
        reservedAccount: expect.objectContaining({
          include: expect.objectContaining({
            deals: expect.objectContaining({ where: { type: { notIn: expect.arrayContaining(['2', '14']) } } }),
          }),
        }),
      }),
    }));
  });

  it('keeps a fulfilled purchase successful when immediate email delivery cannot read the outbox', async () => {
    mocks.deliverEmailOutboxMessage.mockRejectedValueOnce(new Error('Outbox temporarily unavailable'));

    const result = await fulfillPaidOrder('order-1');

    expect(result).toEqual({ status: 'FULFILLED', fulfilled: true });
    expect(mocks.tx.order.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'order-1' }, data: expect.objectContaining({ status: 'FULFILLED' }),
    }));
    expect(mocks.queueCustomerEmail).toHaveBeenCalledTimes(1);
    expect(mocks.queueCustomerEmail).toHaveBeenCalledWith(mocks.tx, expect.objectContaining({
      paragraphs: expect.arrayContaining([expect.stringContaining('MT5 login: 12345. Master password: plain-master-password.')]),
    }));
  });

  it('holds a paid order for replacement stock when its saved password cannot be opened', async () => {
    mocks.decryptCredential.mockImplementationOnce(() => { throw new Error('Invalid credential'); });
    const order = await mocks.tx.order.findUnique({ where: { id: 'order-1' } });
    mocks.tx.order.findUnique.mockResolvedValueOnce({ ...order, reservedAccountId: 'stock-1' });

    expect(await fulfillPaidOrder('order-1')).toEqual({ status: 'PAID', fulfilled: false });
    expect(mocks.tx.evaluation.create).not.toHaveBeenCalled();
    expect(mocks.tx.mT5Account.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: 'UNHEALTHY' }),
    }));
  });

  it('keeps a confirmed purchase in preparation and alerts both customer and admin when stock is pending', async () => {
    mocks.tx.order.findUnique.mockResolvedValue({
      id: 'order-1', status: 'PENDING', customerId: 'customer-1', productId: 'product-1', amount: '39.00', currency: 'USD',
      customer: { id: 'customer-1', email: 'trader@example.test', name: 'Test Trader' },
      product: { id: 'product-1', name: 'Foundation 5K', category: 'BEGINNER', size: 'K5', currency: 'USD', stages: [{ stage: 'ONE' }] },
      reservedAccount: null, payments: [{ id: 'payment-1' }], evaluation: null,
    });
    mocks.getNowPaymentsPayment.mockResolvedValue({
      paymentId: 'np-123', paymentStatus: 'finished', orderId: 'order-1', priceAmount: '39.00', priceCurrency: 'usd',
      payAmount: '0.00042', actuallyPaid: '0.00042', payCurrency: 'btc', network: 'bitcoin',
    });

    const result = await refreshCryptoCheckout('order-1', 'customer-1');

    expect(result).toMatchObject({ status: 'PAID', fulfilled: false });
    expect(mocks.tx.order.update).toHaveBeenCalledWith({ where: { id: 'order-1' }, data: { status: 'PAID', reservationExpiresAt: null } });
    expect(mocks.queueCustomerEmail).toHaveBeenCalledWith(mocks.tx, expect.objectContaining({ to: 'trader@example.test', subject: expect.stringContaining('account preparation') }));
    expect(mocks.queueCustomerEmail).toHaveBeenCalledWith(mocks.tx, expect.objectContaining({ to: 'owner@example.test', eventKey: expect.stringContaining('stock-preparation') }));
    expect(mocks.tx.evaluation.create).not.toHaveBeenCalled();
  });

  it('releases a paid order from unusable reserved stock so replacement stock can claim it', async () => {
    const original = await mocks.tx.order.findUnique({ where: { id: 'order-1' } });
    mocks.tx.order.findUnique.mockResolvedValueOnce({
      ...original, status: 'PAID', reservedAccountId: 'stock-1',
      reservedAccount: { ...original.reservedAccount, status: 'UNHEALTHY' },
    });

    expect(await fulfillPaidOrder('order-1')).toMatchObject({ status: 'PAID', fulfilled: false });
    expect(mocks.tx.order.update).toHaveBeenCalledWith({
      where: { id: 'order-1' },
      data: { status: 'PAID', reservationExpiresAt: null, reservedAccountId: null },
    });
    expect(mocks.tx.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      action: 'PAID_ORDER_STOCK_RELEASED_FOR_REPLACEMENT', resourceId: 'order-1',
    }) });
    expect(mocks.tx.evaluation.create).not.toHaveBeenCalled();
  });

  it('recovers a completed payment when processing stopped before the order left PENDING', async () => {
    mocks.prisma.order.count.mockResolvedValue(1);
    mocks.prisma.order.findMany.mockResolvedValue([{ id: 'order-1', status: 'PENDING', reservedAccountId: 'stock-1', product: { category: 'BEGINNER', size: 'K5', currency: 'USD' } }]);

    expect(await reconcilePaidCryptoOrders(3)).toEqual({ checked: 1, fulfilled: 1, errors: 0 });
    expect(mocks.prisma.order.count).toHaveBeenCalledWith({ where: expect.objectContaining({
      status: { in: ['PENDING', 'PAID'] },
      payments: { some: expect.objectContaining({ status: 'COMPLETED' }) },
    }) });
    expect(mocks.tx.order.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'order-1' }, data: expect.objectContaining({ status: 'FULFILLED' }),
    }));
  });

  it('quarantines reserved stock whose verified balance no longer matches before detaching the paid order', async () => {
    const original = await mocks.tx.order.findUnique({ where: { id: 'order-1' } });
    mocks.tx.order.findUnique.mockResolvedValueOnce({ ...original, status: 'PAID', reservedAccountId: 'stock-1' });
    mocks.tx.accountSnapshot.findFirst.mockResolvedValue({ timestamp: initiallyVerifiedAt, balance: 4000 });

    expect(await fulfillPaidOrder('order-1')).toMatchObject({ status: 'PAID', fulfilled: false });
    expect(mocks.tx.mT5Account.updateMany).toHaveBeenCalledWith({
      where: { id: 'stock-1', status: 'RESERVED', customerId: null },
      data: expect.objectContaining({ status: 'UNHEALTHY', monitoringStatus: 'ERROR' }),
    });
    expect(mocks.tx.order.update).toHaveBeenCalledWith({
      where: { id: 'order-1' },
      data: { status: 'PAID', reservationExpiresAt: null, reservedAccountId: null },
    });
  });

  it('claims the oldest compatible paid order after a verified demo account arrives', async () => {
    mocks.tx.mT5Account.findUnique.mockResolvedValue({
      id: 'stock-1', status: 'AVAILABLE', customerId: null, accountMode: 'DEMO', category: 'BEGINNER',
      size: 'K5', currency: 'USD', lastVerifiedAt: initiallyVerifiedAt,
    });
    mocks.tx.order.findFirst.mockResolvedValue({ id: 'order-1' });
    mocks.tx.order.findUnique.mockResolvedValue({
      id: 'order-1', status: 'PAID', customerId: 'customer-1', productId: 'product-1', amount: '39.00', currency: 'USD',
      customer: { id: 'customer-1', email: 'trader@example.test', name: 'Test Trader' },
      product: { id: 'product-1', name: 'Foundation 5K', category: 'BEGINNER', size: 'K5', currency: 'USD', dailyDrawdown: '5', maxLoss: '10', stages: [{ stage: 'ONE', dailyLoss: '5', overallLoss: '10' }] },
      reservedAccount: { id: 'stock-1', status: 'RESERVED', customerId: null, accountMode: 'DEMO', monitoringStatus: 'DISABLED', lastVerifiedAt: initiallyVerifiedAt, category: 'BEGINNER', size: 'K5', currency: 'USD', broker: 'Demo Broker', server: 'Demo Server', login: '12345', password: 'encrypted-master-password', positions: [], deals: [] },
      payments: [{ id: 'payment-1' }], evaluation: null,
    });

    expect(await fulfillPaidCryptoOrdersForAccount('stock-1')).toBe(1);
    expect(mocks.tx.order.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ status: { in: ['PENDING', 'PAID'] }, reservedAccountId: null, product: { category: 'BEGINNER', size: 'K5' } }),
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    }));
    expect(mocks.tx.order.updateMany).toHaveBeenCalledWith({ where: { id: 'order-1', status: { in: ['PENDING', 'PAID'] }, reservedAccountId: null }, data: { reservedAccountId: 'stock-1' } });
    expect(mocks.tx.evaluation.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ orderId: 'order-1', accountId: 'stock-1', status: 'PENDING' }) }));
  });

  it('creates a payable order without stock and leaves its account unreserved', async () => {
    mocks.tx.mT5Account.findMany.mockResolvedValue([]);

    const result = await createCryptoCheckout(input);

    expect(result).toMatchObject({ orderId: 'order-1', status: 'PENDING' });
    expect(mocks.tx.order.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ reservedAccountId: null }) }));
    expect(mocks.tx.mT5Account.updateMany).not.toHaveBeenCalled();
    expect(mocks.tx.payment.create).toHaveBeenCalled();
    expect(mocks.createNowPaymentsPayment).toHaveBeenCalled();
  });

  it('releases the reserved account and returns a clear checkout error below the live provider minimum', async () => {
    mocks.createNowPaymentsPayment.mockRejectedValue(new NowPaymentsError(
      'This offer is below the current minimum for BTC (0.0001 BTC). Choose another crypto currency or offer.',
      undefined,
      'BELOW_MINIMUM_PAYMENT_AMOUNT',
    ));
    mocks.tx.order.findUnique.mockResolvedValueOnce({
      id: 'order-1', status: 'PENDING', reservedAccountId: 'stock-1', discountRedemption: null, payments: [{ id: 'payment-1' }],
    });

    await expect(createCryptoCheckout(input)).rejects.toMatchObject<Partial<CheckoutError>>({
      code: 'PAYMENT_BELOW_MINIMUM',
      message: expect.stringContaining('current minimum for BTC'),
    });

    expect(mocks.tx.mT5Account.updateMany).toHaveBeenCalledWith({
      where: { id: 'stock-1', status: 'RESERVED', customerId: null },
      data: { status: 'AVAILABLE', monitoringStatus: 'DISABLED' },
    });
    expect(mocks.tx.order.update).toHaveBeenCalledWith({
      where: { id: 'order-1' },
      data: { status: 'FAILED', reservationExpiresAt: null, reservedAccountId: null },
    });
    expect(mocks.tx.payment.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'FAILED' } }));
  });

  it('does not reserve stock whose latest balance no longer matches its advertised size', async () => {
    mocks.tx.mT5Account.findMany.mockResolvedValue([{ id: 'stock-1', category: 'BEGINNER', size: 'K5', accountSnapshots: [{ timestamp: new Date(), balance: 4_800 }] }]);

    await expect(createCryptoCheckout(input)).resolves.toMatchObject({ orderId: 'order-1' });

    expect(mocks.tx.mT5Account.updateMany).not.toHaveBeenCalled();
    expect(mocks.tx.order.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ reservedAccountId: null }) }));
    expect(mocks.createNowPaymentsPayment).toHaveBeenCalled();
  });

  it('creates the evaluation and assigns reserved stock only after an exact provider finished confirmation', async () => {
    mocks.getNowPaymentsPayment.mockResolvedValue({
      paymentId: 'np-123', paymentStatus: 'finished', orderId: 'order-1', priceAmount: '39.00', priceCurrency: 'usd',
      payAmount: '0.00042', actuallyPaid: '0.00042', payCurrency: 'btc', network: 'bitcoin',
    });

    const result = await refreshCryptoCheckout('order-1', 'customer-1');

    expect(result).toMatchObject({ status: 'FULFILLED', fulfilled: true });
    expect(mocks.tx.mT5Account.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: 'stock-1', status: 'RESERVED', customerId: null }),
      data: expect.objectContaining({ status: 'ASSIGNED', customerId: 'customer-1' }),
    }));
    expect(mocks.tx.evaluation.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ orderId: 'order-1', customerId: 'customer-1', accountId: 'stock-1', status: 'PENDING' }),
    }));
    expect(mocks.tx.order.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'order-1' }, data: expect.objectContaining({ status: 'FULFILLED' }) }));
  });

  it('records the settled payment id in the order fulfillment audit', async () => {
    mocks.getNowPaymentsPayment.mockResolvedValue({
      paymentId: 'np-123', paymentStatus: 'finished', orderId: 'order-1', priceAmount: '39.00', priceCurrency: 'usd',
      payAmount: '0.00042', actuallyPaid: '0.00042', payCurrency: 'btc', network: 'bitcoin',
    });

    await refreshCryptoCheckout('order-1', 'customer-1');

    const audit = mocks.tx.auditLog.create.mock.calls
      .map(([input]) => input.data)
      .find((entry) => entry.action === 'CRYPTO_ORDER_FULFILLED');
    expect(audit?.details).toMatchObject({ paymentId: 'payment-1', evaluationId: 'eval-1', accountId: 'stock-1' });
  });

  it.each(['NaN', 'Infinity', '-Infinity', 'not-a-number'])(
    'does not fulfill a completed payment with invalid actual-paid amount %s',
    async (actuallyPaid) => {
      mocks.getNowPaymentsPayment.mockResolvedValue({
        paymentId: 'np-123', paymentStatus: 'finished', orderId: 'order-1', priceAmount: '39.00', priceCurrency: 'usd',
        payAmount: '0.00042', actuallyPaid, payCurrency: 'btc', network: 'bitcoin',
      });

      const result = await refreshCryptoCheckout('order-1', 'customer-1');

      expect(result).toMatchObject({ status: 'DISPUTED', fulfilled: false });
      expect(mocks.prisma.payment.update).toHaveBeenCalledWith({
        where: { id: 'payment-1' },
        data: { status: 'DISPUTED' },
      });
      expect(mocks.tx.evaluation.create).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['an open position', { positions: [{ id: 'position-1' }], deals: [] }],
    ['trade history', { positions: [], deals: [{ id: 'deal-1' }] }],
  ])('does not assign paid stock with %s', async (_name, accountActivity) => {
    mocks.getNowPaymentsPayment.mockResolvedValue({
      paymentId: 'np-123', paymentStatus: 'finished', orderId: 'order-1', priceAmount: '39.00', priceCurrency: 'usd',
      payAmount: '0.00042', actuallyPaid: '0.00042', payCurrency: 'btc', network: 'bitcoin',
    });
    mocks.tx.order.findUnique.mockResolvedValue({
      id: 'order-1', status: 'PENDING', customerId: 'customer-1', productId: 'product-1', amount: '39.00', currency: 'USD',
      customer: { id: 'customer-1', email: 'trader@example.test', name: 'Test Trader' },
      product: { id: 'product-1', name: 'Foundation 5K', category: 'BEGINNER', size: 'K5', currency: 'USD', dailyDrawdown: '5', maxLoss: '10', stages: [{ stage: 'ONE', dailyLoss: '5', overallLoss: '10' }] },
      payments: [{ id: 'payment-1' }],
      reservedAccount: { id: 'stock-1', status: 'RESERVED', customerId: null, accountMode: 'DEMO', monitoringStatus: 'DISABLED', lastVerifiedAt: initiallyVerifiedAt, category: 'BEGINNER', size: 'K5', currency: 'USD', broker: 'Demo Broker', server: 'Demo Server', login: '12345', ...accountActivity },
      evaluation: null,
    });

    const result = await refreshCryptoCheckout('order-1', 'customer-1');

    expect(result).toMatchObject({ status: 'PAID', fulfilled: false });
    expect(mocks.tx.mT5Account.updateMany).not.toHaveBeenCalled();
    expect(mocks.tx.evaluation.create).not.toHaveBeenCalled();
  });
});
