import { NotificationType, Prisma } from '@prisma/client';
import type { Prisma as PrismaTypes } from '@prisma/client';
import { getPrisma } from '@/lib/prisma';
import { AccountSize, AccountSizeLabel, AccountSizeValue, AccountStatus, MT5AccountMode, MonitoringStatus, PaymentStatus, ProductCategory } from '@/types';
import { findCheckoutEligibleAccounts, hasMatchingStartingBalance, hasTradingSinceReset, inventoryTradingDeals } from '@/lib/accounts/sale-eligibility';
import { paidOrdersAwaitingStock, SETTLED_PAYMENT_PROVIDERS } from '@/lib/payments/sale-availability';
import { queueCustomerEmail, deliverEmailOutboxMessage } from '@/lib/email/outbox';
import { mt5AccessAction, mt5AccessInstructions } from '@/lib/email/mt5-access';
import { decryptCredential } from '@/lib/monitoring/credentials';
import { queueCustomerNotification } from '@/lib/notifications/queue';
import { reserveDiscountRedemption } from '@/lib/evaluations/discount-redemption';
import { normalizeDiscountCode } from '@/lib/discounts/rules';
import { calculateRiskFloors } from '@/lib/evaluations/activation';
import { createNowPaymentsPayment, getNowPaymentsPayment, isNowPaymentsConfigured, mapNowPaymentsStatus, NowPaymentsError, type NowPaymentsPaymentStatus } from './nowpayments';

const CHECKOUT_RESERVATION_MS = 30 * 60 * 1000;
const PAYMENT_PROVIDER = 'NOWPAYMENTS';
export const DIRECT_WALLET_PROVIDER = 'DIRECT_WALLET';
export const PROMO_CODE_PROVIDER = 'PROMO_CODE';
const CRYPTO_PAYMENT_PROVIDERS = [PAYMENT_PROVIDER, DIRECT_WALLET_PROVIDER];
export { paidOrdersAwaitingStock } from '@/lib/payments/sale-availability';

export type CheckoutErrorCode = 'DATABASE_UNAVAILABLE' | 'INVALID_OFFER' | 'INVALID_SENDER' | 'CHECKOUT_UNAVAILABLE' | 'INVALID_DISCOUNT' | 'IDEMPOTENCY_CONFLICT' | 'ORDER_NOT_FOUND' | 'PAYMENT_NOT_READY' | 'PAYMENT_BELOW_MINIMUM';

export class CheckoutError extends Error {
  constructor(readonly code: CheckoutErrorCode, message: string) {
    super(message);
    this.name = 'CheckoutError';
  }
}

export function validateProviderPaymentMatch(input: {
  providerPaymentId: string | null;
  expectedPaymentId: string | null;
  providerOrderId: string | null;
  expectedOrderId: string;
  providerPriceAmount: string | null;
  expectedPriceAmount: string;
  providerPriceCurrency: string | null;
  expectedPriceCurrency: string;
  providerPayAmount: string | null;
  expectedPayAmount: string | null;
  providerPayCurrency: string | null;
  expectedPayCurrency: string | null;
  providerNetwork?: string | null;
  expectedNetwork?: string | null;
}): { valid: true } | { valid: false; reason: string } {
  if (!input.providerPaymentId || input.providerPaymentId !== input.expectedPaymentId) return { valid: false, reason: 'payment_id_mismatch' };
  if (!input.providerOrderId || input.providerOrderId !== input.expectedOrderId) return { valid: false, reason: 'order_id_mismatch' };
  if (!input.providerPriceAmount || !input.providerPriceCurrency) return { valid: false, reason: 'missing_price' };
  try {
    const providerAmount = new Prisma.Decimal(input.providerPriceAmount);
    const expectedAmount = new Prisma.Decimal(input.expectedPriceAmount);
    if (!providerAmount.isFinite() || providerAmount.lessThanOrEqualTo(0) || !providerAmount.equals(expectedAmount)) {
      return { valid: false, reason: 'price_mismatch' };
    }
  } catch {
    return { valid: false, reason: 'invalid_price' };
  }
  if (input.providerPriceCurrency.toUpperCase() !== input.expectedPriceCurrency.toUpperCase()) return { valid: false, reason: 'currency_mismatch' };
  if (!input.providerPayAmount || !input.expectedPayAmount || !input.providerPayCurrency || !input.expectedPayCurrency) return { valid: false, reason: 'missing_crypto_quote' };
  try {
    // Tolerance: allow small over/under in paid crypto amount to account for fees/rounding; reject clearly wrong amounts.
    const paid = new Prisma.Decimal(input.providerPayAmount);
    const expected = new Prisma.Decimal(input.expectedPayAmount);
    const epsilon = expected.mul('0.005'); // 0.5% tolerance
    if (paid.lessThan(expected.minus(epsilon))) return { valid: false, reason: 'crypto_amount_mismatch' };
  } catch {
    return { valid: false, reason: 'invalid_crypto_amount' };
  }
  if (input.providerPayCurrency.toLowerCase() !== input.expectedPayCurrency.toLowerCase()) return { valid: false, reason: 'crypto_currency_mismatch' };
  const expectedNetwork = input.expectedNetwork?.trim().toLowerCase();
  const providerNetwork = input.providerNetwork?.trim().toLowerCase();
  if (!expectedNetwork || !providerNetwork) return { valid: false, reason: 'missing_network' };
  if (providerNetwork !== expectedNetwork) return { valid: false, reason: 'network_mismatch' };
  return { valid: true };
}

export type CheckoutInstructions = {
  orderId: string;
  resetOfEvaluationId?: string | null;
  provider: string;
  paymentId: string;
  status: string;
  amount: number;
  currency: string;
  payAmount: string;
  quoteDecimals?: number;
  payCurrency: string;
  network: string | null;
  address: string;
  senderAddress: string | null;
  payinExtraId: string | null;
  payinExtraIdName: string | null;
  expiresAt: string | null;
  reviewReason?: string | null;
  product: { id: string; name: string; size: string; category: string };
};

type NewCheckout = {
  customerId: string;
  productId: string;
  payCurrency: string;
  discountCode?: unknown;
  idempotencyKey: string;
};

async function deliverOutbox(ids: string[]): Promise<void> {
  for (const id of ids) {
    try { await deliverEmailOutboxMessage(id); }
    catch { console.error('[VORNIX] Purchase email delivery deferred; the outbox worker will retry.'); }
  }
}

export async function cancelCheckoutOrder(orderId: string, customerId: string): Promise<void> {
  const prisma = getPrisma();
  if (!prisma) throw new CheckoutError('DATABASE_UNAVAILABLE', 'Database unavailable.');
  await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: { discountRedemption: true, payments: { select: { id: true, provider: true, status: true, onchainTransferId: true } } },
    });
    if (!order || order.customerId !== customerId) throw new CheckoutError('ORDER_NOT_FOUND', 'Order not found.');
    if (order.status !== 'PENDING') throw new CheckoutError('ORDER_NOT_FOUND', 'Order cannot be cancelled.');
    // reject if any payment completed/paid/fulfilled
    const terminalPaid = order.payments.some((p) => ['COMPLETED', 'PAID', 'FULFILLED', 'DISPUTED'].includes(p.status) || Boolean(p.onchainTransferId));
    if (terminalPaid) throw new CheckoutError('ORDER_NOT_FOUND', 'Payment already completed.');
    if (order.reservedAccountId) {
      await tx.mT5Account.updateMany({
        where: { id: order.reservedAccountId, status: AccountStatus.RESERVED, customerId: null },
        data: { status: AccountStatus.AVAILABLE, monitoringStatus: MonitoringStatus.DISABLED },
      });
    }
    await tx.order.update({
      where: { id: order.id },
      data: { status: 'CANCELLED', reservationExpiresAt: null, reservedAccountId: null },
    });
    if (order.discountRedemption) {
      await tx.discountRedemption.delete({ where: { id: order.discountRedemption.id } });
      await tx.discountCode.updateMany({
        where: { id: order.discountRedemption.codeId, redeemedCount: { gt: 0 } },
        data: { redeemedCount: { decrement: 1 } },
      });
    }
    if (order.payments.length) {
      await tx.payment.updateMany({
        where: { orderId: order.id, provider: { not: 'DIRECT_WALLET' }, status: { in: ['CREATED', 'PENDING', 'CONFIRMED', 'UNDERPAID'] } },
        data: { status: 'FAILED' },
      });
    }
    await tx.auditLog.create({ data: { userId: customerId, actorType: 'USER', action: 'CANCEL_CRYPTO_CHECKOUT', resource: 'Order', resourceId: orderId, details: { customerId } } });
  });
}

export async function releaseReservation(tx: PrismaTypes.TransactionClient, orderId: string, paymentStatus: 'EXPIRED' | 'FAILED'): Promise<void> {
  const order = await tx.order.findUnique({
    where: { id: orderId },
    include: { discountRedemption: true, payments: true },
  });
  if (!order) return;
  if (order.reservedAccountId) {
    await tx.mT5Account.updateMany({
      where: { id: order.reservedAccountId, status: AccountStatus.RESERVED, customerId: null },
      data: { status: AccountStatus.AVAILABLE, monitoringStatus: MonitoringStatus.DISABLED },
    });
  }
  await tx.order.update({
    where: { id: order.id },
    data: { status: order.status === 'CANCELLED' ? 'CANCELLED' : 'FAILED', reservationExpiresAt: null, reservedAccountId: null },
  });
  if (order.discountRedemption) {
    await tx.discountRedemption.delete({ where: { id: order.discountRedemption.id } });
    await tx.discountCode.updateMany({
      where: { id: order.discountRedemption.codeId, redeemedCount: { gt: 0 } },
      data: { redeemedCount: { decrement: 1 } },
    });
  }
  if (order.payments.length) {
    await tx.payment.updateMany({
      where: { orderId: order.id, provider: { in: CRYPTO_PAYMENT_PROVIDERS }, status: { in: ['CREATED', 'PENDING', 'CONFIRMED', 'UNDERPAID'] } },
      data: { status: paymentStatus },
    });
  }
}

export async function expireCheckoutReservations(now = new Date(), requestedLimit = 1): Promise<number> {
  const prisma = getPrisma();
  if (!prisma) return 0;
  const limit = Number.isFinite(requestedLimit)
    ? Math.min(Math.max(Math.trunc(requestedLimit), 1), 5)
    : 1;
  const expired = await prisma.order.findMany({
    where: { status: 'PENDING', reservationExpiresAt: { lte: now }, payments: { some: { provider: PAYMENT_PROVIDER } } },
    select: { id: true, payments: { where: { provider: PAYMENT_PROVIDER }, orderBy: { createdAt: 'desc' }, take: 1, select: { providerPaymentId: true } } },
    take: limit,
  });
  let count = 0;
  for (const order of expired) {
    const providerPaymentId = order.payments[0]?.providerPaymentId;
    if (!providerPaymentId) {
      const changed = await prisma.$transaction(async (tx) => {
        const current = await tx.order.findUnique({ where: { id: order.id }, select: { status: true, reservationExpiresAt: true } });
        if (current?.status !== 'PENDING' || !current.reservationExpiresAt || current.reservationExpiresAt > now) return false;
        await releaseReservation(tx, order.id, 'EXPIRED');
        return true;
      }, { isolationLevel: 'Serializable' });
      if (changed) count += 1;
      continue;
    }
    const retryAt = new Date(now.getTime() + 10 * 60 * 1000);
    try {
      const provider = await getNowPaymentsPayment(providerPaymentId);
      const result = await applyVerifiedProviderStatus(order.id, null, provider);
      if (result.status === PaymentStatus.EXPIRED || result.status === PaymentStatus.FAILED) count += 1;
      else if (result.status !== PaymentStatus.DISPUTED && !result.fulfilled) {
        await prisma.order.updateMany({
          where: { id: order.id, status: 'PENDING', reservationExpiresAt: { lte: now } },
          data: { reservationExpiresAt: retryAt },
        });
      }
    } catch {
      // Keep the account reserved and defer another provider request if status is unknown.
      await prisma.order.updateMany({
        where: { id: order.id, status: 'PENDING', reservationExpiresAt: { lte: now } },
        data: { reservationExpiresAt: retryAt },
      });
    }
  }
  return count;
}

function mapInstructions(order: {
  id: string;
  status: string;
  resetOfEvaluationId?: string | null;
  amount: Prisma.Decimal;
  currency: string;
  product: { id: string; name: string; size: string; category: string };
  payments: Array<{
    id: string;
    provider: string;
    providerPaymentId: string | null;
    status: string;
    address: string | null;
    senderAddress: string | null;
    payAmount: Prisma.Decimal | null;
    payCurrency: string | null;
    network: string | null;
    payinExtraId: string | null;
    payinExtraIdName: string | null;
    expiresAt: Date | null;
    providerPayload?: Prisma.JsonValue | null;
  }>;
}): CheckoutInstructions | null {
  const payment = order.payments[0];
  if (!payment?.providerPaymentId || !payment.address || !payment.payAmount || !payment.payCurrency) return null;
  const payload = payment.providerPayload;
  const tokenDecimals = payload && typeof payload === 'object' && !Array.isArray(payload) && typeof (payload as Record<string, unknown>).tokenDecimals === 'number'
    ? (payload as Record<string, unknown>).tokenDecimals as number
    : 6;
  const review = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload.review : null;
  const reviewReason = payment.provider === DIRECT_WALLET_PROVIDER && review && typeof review === 'object' && !Array.isArray(review)
    ? review.reason === 'AMBIGUOUS_SHARED_WALLET_MATCH'
      ? 'Your transfer could match more than one checkout on the shared receiving wallet. No account was assigned. Please contact Support and do not pay again.'
      : [PaymentStatus.PENDING, PaymentStatus.DISPUTED].some((status) => status === payment.status) && review.reason === 'POSSIBLE_AMOUNT_MISMATCH'
        ? 'A transfer did not match this order’s exact quote. It may belong to another payment. Do not send again until Support reviews it.'
        : null
    : null;
  const quoteDecimals = payload && typeof payload === 'object' && !Array.isArray(payload) && typeof (payload as Record<string, unknown>).quoteDecimals === 'number'
    ? Math.max(0, Math.min(tokenDecimals, Math.trunc((payload as Record<string, unknown>).quoteDecimals as number)))
    : tokenDecimals;
  return {
    orderId: order.id,
    resetOfEvaluationId: order.resetOfEvaluationId ?? null,
    provider: payment.provider,
    paymentId: payment.providerPaymentId,
    status: order.status === 'CANCELLED' && payment.status !== PaymentStatus.DISPUTED
      ? 'CANCELLED'
      : payment.status,
    amount: Number(order.amount),
    currency: order.currency,
    payAmount: payment.payAmount.toFixed(quoteDecimals),
    quoteDecimals,
    payCurrency: payment.payCurrency,
    network: payment.network,
    address: payment.address,
    senderAddress: payment.senderAddress,
    payinExtraId: payment.payinExtraId,
    payinExtraIdName: payment.payinExtraIdName,
    expiresAt: payment.expiresAt?.toISOString() ?? null,
    reviewReason,
    product: order.product,
  };
}

async function readInstructions(orderId: string, customerId: string): Promise<CheckoutInstructions | null> {
  const prisma = getPrisma();
  if (!prisma) return null;
  const order = await prisma.order.findFirst({
    where: { id: orderId, customerId },
    include: {
      product: { select: { id: true, name: true, size: true, category: true } },
      payments: { where: { provider: { in: CRYPTO_PAYMENT_PROVIDERS } }, orderBy: { createdAt: 'desc' }, take: 1 },
    },
  });
  return order ? mapInstructions(order) : null;
}

export async function getCustomerCheckoutInstructions(orderId: string, customerId: string): Promise<CheckoutInstructions | null> {
  return readInstructions(orderId, customerId);
}

export async function createCryptoCheckout(input: NewCheckout): Promise<CheckoutInstructions> {
  const prisma = getPrisma();
  if (!prisma) throw new CheckoutError('DATABASE_UNAVAILABLE', 'The local database is unavailable.');
  if (!/^[a-z0-9_-]{1,100}$/i.test(input.idempotencyKey)) throw new CheckoutError('IDEMPOTENCY_CONFLICT', 'Refresh checkout and try again.');
  if (!/^[a-z0-9]{2,20}$/i.test(input.payCurrency)) throw new CheckoutError('CHECKOUT_UNAVAILABLE', 'Choose a supported crypto currency.');
  if (!isNowPaymentsConfigured()) throw new CheckoutError('CHECKOUT_UNAVAILABLE', 'Crypto checkout is not configured yet.');
  const requestedDiscount = input.discountCode === undefined || input.discountCode === null || input.discountCode === ''
    ? null
    : normalizeDiscountCode(input.discountCode);
  if (input.discountCode !== undefined && input.discountCode !== null && input.discountCode !== '' && !requestedDiscount) {
    throw new CheckoutError('INVALID_DISCOUNT', 'Enter a valid discount code.');
  }

  await expireCheckoutReservations();

  const existing = await prisma.order.findUnique({
    where: { checkoutKey: input.idempotencyKey },
    include: {
      discountRedemption: { select: { codeValue: true } },
      payments: { where: { provider: PAYMENT_PROVIDER }, orderBy: { createdAt: 'desc' }, take: 1 },
    },
  });
  if (existing) {
    const priorCode = existing.discountRedemption?.codeValue ?? null;
    const priorCurrency = existing.payments[0]?.payCurrency?.toLowerCase() ?? null;
    if (existing.customerId !== input.customerId || existing.productId !== input.productId || priorCode !== requestedDiscount || priorCurrency !== input.payCurrency.toLowerCase()) {
      throw new CheckoutError('IDEMPOTENCY_CONFLICT', 'This checkout request was already used for different payment details. Refresh and try again.');
    }
    const instructions = await readInstructions(existing.id, input.customerId);
    if (instructions) return instructions;
    throw new CheckoutError('PAYMENT_NOT_READY', 'This payment request is still being prepared. Refresh in a few seconds.');
  }

  let orderId = '';
  let paymentId = '';
  let productName = '';
  let finalAmount = '';
  try {
    const created = await prisma.$transaction(async (tx) => {
      const customer = await tx.user.findUnique({ where: { id: input.customerId }, select: { id: true, emailVerified: true } });
      if (!customer?.emailVerified) throw new CheckoutError('INVALID_OFFER', 'Verify your email before checkout.');

      const product = await tx.product.findUnique({
        where: { id: input.productId },
        include: { stages: { orderBy: { stage: 'asc' } } },
      });
      if (!product?.isPublished || product.currency.toUpperCase() !== 'USD') throw new CheckoutError('INVALID_OFFER', 'This offer is not available for crypto checkout.');
      const firstStage = product.stages[0];
      if (product.category !== ProductCategory.DIRECT_FUNDED && !firstStage) throw new CheckoutError('INVALID_OFFER', 'This offer has no published rules.');
      if (product.category === ProductCategory.DIRECT_FUNDED && product.stages.length) throw new CheckoutError('INVALID_OFFER', 'This direct-funded offer has invalid rules.');

      const candidates = await findCheckoutEligibleAccounts(tx, {
        category: product.category,
        size: product.size as AccountSize,
        currency: product.currency,
      });
      let reservedId: string | null = null;
      for (const candidate of candidates) {
        const reserved = await tx.mT5Account.updateMany({
          where: {
            id: candidate.id, status: AccountStatus.AVAILABLE, customerId: null,
            accountMode: MT5AccountMode.DEMO, lastVerifiedAt: { not: null },
            category: product.category, size: product.size, currency: product.currency,
          },
          data: { status: AccountStatus.RESERVED, monitoringStatus: MonitoringStatus.DISABLED },
        });
        if (reserved.count === 1) { reservedId = candidate.id; break; }
      }
      const discount = await reserveDiscountRedemption(tx, {
        codeInput: input.discountCode,
        customerId: customer.id,
        productCategory: product.category,
        currency: product.currency,
        baseAmount: product.price.toString(),
      });
      const amount = discount?.finalAmount ?? product.price.toString();
      if (new Prisma.Decimal(amount).lessThanOrEqualTo(0)) throw new CheckoutError('INVALID_DISCOUNT', 'The discount must leave a positive amount for crypto checkout.');
      const expiresAt = new Date(Date.now() + CHECKOUT_RESERVATION_MS);
      const order = await tx.order.create({
        data: {
          customerId: customer.id,
          productId: product.id,
          checkoutKey: input.idempotencyKey,
          reservedAccountId: reservedId,
          reservationExpiresAt: expiresAt,
          amount,
          currency: product.currency,
          status: 'PENDING',
        },
        select: { id: true },
      });
      if (discount) await tx.discountRedemption.create({ data: {
        codeId: discount.codeId, customerId: customer.id, orderId: order.id, codeValue: discount.codeValue,
        baseAmount: discount.baseAmount, discountAmount: discount.discountAmount, finalAmount: discount.finalAmount,
      } });
      const payment = await tx.payment.create({ data: {
        orderId: order.id, provider: PAYMENT_PROVIDER, status: PaymentStatus.CREATED, amount, currency: product.currency,
      }, select: { id: true } });
      await tx.auditLog.create({ data: {
        userId: customer.id, actorType: 'USER', action: 'CREATE_CRYPTO_CHECKOUT', resource: 'Order', resourceId: order.id,
        details: { productId: product.id, accountId: reservedId, amount, currency: product.currency, payCurrency: input.payCurrency.toLowerCase(), discountCode: discount?.codeValue ?? null },
      } });
      return { orderId: order.id, paymentId: payment.id, productName: product.name, amount };
    }, { isolationLevel: 'Serializable' });
    ({ orderId, paymentId, productName } = created);
    finalAmount = created.amount;
  } catch (error) {
    if (error instanceof CheckoutError) throw error;
    if (error instanceof Error && error.message === 'DISCOUNT_UNAVAILABLE') {
      throw new CheckoutError('INVALID_DISCOUNT', 'This discount code is unavailable. Check the code and try again.');
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new CheckoutError('IDEMPOTENCY_CONFLICT', 'This checkout request was already used. Refresh and try again.');
    throw new CheckoutError('CHECKOUT_UNAVAILABLE', 'Checkout could not be prepared. Refresh and try again.');
  }

  try {
    const provider = await createNowPaymentsPayment({
      orderId,
      description: `VORNIX ${productName}`,
      priceAmount: finalAmount,
      priceCurrency: 'USD',
      payCurrency: input.payCurrency.toLowerCase(),
    });
    await prisma.payment.update({
      where: { id: paymentId },
      data: {
        providerPaymentId: provider.paymentId,
        status: PaymentStatus.PENDING,
        address: provider.payAddress,
        payAmount: provider.payAmount,
        payCurrency: provider.payCurrency,
        network: provider.network,
        payinExtraId: provider.payinExtraId,
        payinExtraIdName: provider.payinExtraIdName,
        expiresAt: provider.expiresAt,
      },
    });
    const fallbackExpiry = new Date(Date.now() + CHECKOUT_RESERVATION_MS);
    const reservationExpiry = provider.expiresAt
      ? new Date(Math.max(fallbackExpiry.getTime(), provider.expiresAt.getTime() + 10 * 60 * 1000))
      : fallbackExpiry;
    await prisma.order.updateMany({ where: { id: orderId, status: 'PENDING' }, data: { reservationExpiresAt: reservationExpiry } });
  } catch (error) {
    await prisma.$transaction(async (tx) => {
      await tx.payment.updateMany({ where: { id: paymentId }, data: { status: PaymentStatus.FAILED } });
      await releaseReservation(tx, orderId, 'FAILED');
    });
    if (error instanceof NowPaymentsError && error.code === 'BELOW_MINIMUM_PAYMENT_AMOUNT') {
      throw new CheckoutError('PAYMENT_BELOW_MINIMUM', error.message);
    }
    throw error;
  }

  const instructions = await readInstructions(orderId, input.customerId);
  if (!instructions) throw new CheckoutError('PAYMENT_NOT_READY', 'Crypto payment was created, but its instructions are still loading. Open your payments page or refresh checkout.');
  return instructions;
}

async function applyVerifiedProviderStatus(orderId: string, customerId: string | null, provider: NowPaymentsPaymentStatus): Promise<{ status: string; fulfilled: boolean }> {
  const prisma = getPrisma();
  if (!prisma) throw new CheckoutError('DATABASE_UNAVAILABLE', 'The local database is unavailable.');
  const order = await prisma.order.findFirst({
    where: { id: orderId, ...(customerId ? { customerId } : {}) },
    include: { payments: { where: { provider: PAYMENT_PROVIDER }, orderBy: { createdAt: 'desc' }, take: 1 } },
  });
  const payment = order?.payments[0];
  if (!order || !payment?.providerPaymentId) throw new CheckoutError('ORDER_NOT_FOUND', 'Order or crypto payment not found.');

  const match = validateProviderPaymentMatch({
    providerPaymentId: provider.paymentId,
    expectedPaymentId: payment.providerPaymentId,
    providerOrderId: provider.orderId,
    expectedOrderId: order.id,
    providerPriceAmount: provider.priceAmount,
    expectedPriceAmount: order.amount.toString(),
    providerPriceCurrency: provider.priceCurrency,
    expectedPriceCurrency: order.currency,
    providerPayAmount: provider.payAmount,
    expectedPayAmount: payment.payAmount?.toString() ?? null,
    providerPayCurrency: provider.payCurrency,
    expectedPayCurrency: payment.payCurrency,
    providerNetwork: provider.network,
    expectedNetwork: payment.network,
  });
  if (!match.valid) {
    await prisma.payment.update({ where: { id: payment.id }, data: { status: PaymentStatus.DISPUTED } });
    await prisma.auditLog.create({ data: { actorType: 'SERVICE', action: 'CRYPTO_PAYMENT_MISMATCH', resource: 'Payment', resourceId: payment.id, details: { orderId: order.id, reason: match.reason } } });
    return { status: PaymentStatus.DISPUTED, fulfilled: false };
  }

  const mapped = mapNowPaymentsStatus(provider.paymentStatus);
  if (!mapped) {
    await prisma.payment.update({ where: { id: payment.id }, data: { status: PaymentStatus.DISPUTED } });
    return { status: PaymentStatus.DISPUTED, fulfilled: false };
  }
  if (mapped === PaymentStatus.REFUNDED) {
    await prisma.payment.update({ where: { id: payment.id }, data: { status: PaymentStatus.DISPUTED } });
    await prisma.auditLog.create({ data: { actorType: 'SERVICE', action: 'CRYPTO_REFUND_REVIEW_REQUIRED', resource: 'Payment', resourceId: payment.id, details: { orderId: order.id, orderStatus: order.status } } });
    return { status: PaymentStatus.DISPUTED, fulfilled: order.status === 'FULFILLED' };
  }
  if (mapped === PaymentStatus.COMPLETED) {
    try {
      const actuallyPaid = provider.actuallyPaid ? new Prisma.Decimal(provider.actuallyPaid) : null;
      const expectedPayAmount = payment.payAmount ? new Prisma.Decimal(payment.payAmount) : null;
      if (!actuallyPaid || !expectedPayAmount || !actuallyPaid.isFinite() || !expectedPayAmount.isFinite() ||
          actuallyPaid.lessThanOrEqualTo(0) || expectedPayAmount.lessThanOrEqualTo(0) || actuallyPaid.lessThan(expectedPayAmount)) {
        await prisma.payment.update({ where: { id: payment.id }, data: { status: PaymentStatus.DISPUTED } });
        await prisma.auditLog.create({ data: { actorType: 'SERVICE', action: 'CRYPTO_PAYMENT_AMOUNT_REVIEW_REQUIRED', resource: 'Payment', resourceId: payment.id, details: { orderId: order.id } } });
        return { status: PaymentStatus.DISPUTED, fulfilled: false };
      }
    } catch {
      await prisma.payment.update({ where: { id: payment.id }, data: { status: PaymentStatus.DISPUTED } });
      return { status: PaymentStatus.DISPUTED, fulfilled: false };
    }
  }
  const finalStates: string[] = [PaymentStatus.COMPLETED, PaymentStatus.OVERPAID, PaymentStatus.EXPIRED, PaymentStatus.FAILED, PaymentStatus.REFUNDED, PaymentStatus.DISPUTED];
  if (finalStates.includes(payment.status)) {
    if (payment.status === PaymentStatus.COMPLETED && (order.status === 'PENDING' || order.status === 'PAID')) return fulfillPaidOrder(order.id);
    if (payment.status !== PaymentStatus.COMPLETED && mapped === PaymentStatus.COMPLETED) {
      await prisma.payment.update({ where: { id: payment.id }, data: { status: PaymentStatus.DISPUTED } });
      await prisma.auditLog.create({ data: { actorType: 'SERVICE', action: 'LATE_CRYPTO_PAYMENT_REVIEW_REQUIRED', resource: 'Payment', resourceId: payment.id, details: { orderId: order.id, priorStatus: payment.status } } });
      return { status: PaymentStatus.DISPUTED, fulfilled: false };
    }
    return { status: payment.status, fulfilled: order.status === 'FULFILLED' };
  }

  if (mapped === PaymentStatus.EXPIRED || mapped === PaymentStatus.FAILED) {
    await prisma.$transaction(async (tx) => {
      await tx.payment.update({ where: { id: payment.id }, data: { status: mapped } });
      await releaseReservation(tx, order.id, mapped);
    }, { isolationLevel: 'Serializable' });
    return { status: mapped, fulfilled: false };
  }

  if (mapped !== PaymentStatus.COMPLETED) {
    await prisma.payment.update({ where: { id: payment.id }, data: { status: mapped } });
    return { status: mapped, fulfilled: false };
  }

  await prisma.payment.update({ where: { id: payment.id }, data: { status: PaymentStatus.COMPLETED, confirmedAt: new Date() } });
  return fulfillPaidOrder(order.id);
}

export async function fulfillPaidOrder(orderId: string): Promise<{ status: string; fulfilled: boolean }> {
  const prisma = getPrisma();
  if (!prisma) throw new CheckoutError('DATABASE_UNAVAILABLE', 'The local database is unavailable.');
  const outcome = await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: {
        customer: { select: { id: true, email: true, name: true } },
        product: { include: { stages: { orderBy: { stage: 'asc' } } } },
        reservedAccount: {
          include: {
            positions: { where: { isOpen: true }, select: { id: true }, take: 1 },
            deals: { where: inventoryTradingDeals(), select: { occurredAt: true }, orderBy: { occurredAt: 'desc' }, take: 1 },
          },
        },
        payments: {
          where: { provider: { in: SETTLED_PAYMENT_PROVIDERS }, status: PaymentStatus.COMPLETED },
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { id: true, provider: true },
        },
        evaluation: { select: { id: true, accountId: true } },
      },
    });
    if (!order) throw new CheckoutError('ORDER_NOT_FOUND', 'Order not found.');
    if (order.status === 'FULFILLED') return { status: 'FULFILLED', fulfilled: true, emailId: null };
    if (order.status !== 'PENDING' && order.status !== 'PAID') {
      await tx.payment.updateMany({ where: { orderId, provider: PAYMENT_PROVIDER }, data: { status: PaymentStatus.DISPUTED } });
      await tx.auditLog.create({ data: { actorType: 'SERVICE', action: 'PAID_CRYPTO_ORDER_REVIEW_REQUIRED', resource: 'Order', resourceId: orderId, details: { orderStatus: order.status } } });
      return { status: PaymentStatus.DISPUTED, fulfilled: false, emailId: null };
    }
    if (order.payments.length === 0) return { status: 'PAYMENT_NOT_SETTLED', fulfilled: false, emailId: null };
    const complimentary = order.payments[0].provider === PROMO_CODE_PROVIDER;

    const account = order.reservedAccount;
    let masterPassword: string | null = null;
    if (account?.password) {
      try { masterPassword = decryptCredential(account.password); }
      catch { masterPassword = null; }
    }
    const snapshot = account ? await tx.accountSnapshot.findFirst({ where: { accountId: account.id }, orderBy: { timestamp: 'desc' }, select: { timestamp: true, balance: true } }) : null;
    const stockReady = Boolean(account && masterPassword && account.status === AccountStatus.RESERVED && !account.customerId &&
      account.accountMode === MT5AccountMode.DEMO && account.monitoringStatus === MonitoringStatus.DISABLED &&
      account.lastVerifiedAt && account.category === order.product.category && account.size === order.product.size &&
      account.currency === order.currency && hasMatchingStartingBalance(snapshot?.balance, order.product.size as AccountSize) &&
      account.positions.length === 0 && !hasTradingSinceReset(account.deals, account.resetConfirmedAt) &&
      (!account.resetConfirmedAt || (snapshot && snapshot.timestamp >= account.resetConfirmedAt && account.lastVerifiedAt >= account.resetConfirmedAt)));
    if (!stockReady || !account || !masterPassword) {
      if (order.reservedAccountId) {
        await tx.mT5Account.updateMany({
          where: { id: order.reservedAccountId, status: AccountStatus.RESERVED, customerId: null },
          data: {
            status: AccountStatus.UNHEALTHY,
            monitoringStatus: MonitoringStatus.ERROR,
            verificationNote: 'Reserved stock failed the final paid-order eligibility check. Review and re-verify before sale.',
          },
        });
        await tx.auditLog.create({ data: {
          actorType: 'SERVICE', action: 'PAID_ORDER_STOCK_RELEASED_FOR_REPLACEMENT', resource: 'Order', resourceId: order.id,
          details: { priorAccountId: order.reservedAccountId, priorAccountStatus: account?.status ?? null },
        } });
      }
      await tx.order.update({ where: { id: order.id }, data: {
        status: 'PAID', reservationExpiresAt: null,
        ...(order.reservedAccountId ? { reservedAccountId: null } : {}),
      } });
      const emailId = await queueCustomerEmail(tx, {
        to: order.customer.email, name: order.customer.name,
        eventKey: `order:${order.id}:payment-confirmed-pending-fulfillment`,
        subject: complimentary ? 'VORNIX complimentary order — account preparation underway' : 'VORNIX payment received — account preparation underway',
        title: complimentary ? 'Complimentary order confirmed' : 'Payment received',
        paragraphs: [complimentary ? 'Your 100% discount code was accepted. No payment is due for this order.' : 'Your crypto payment has been confirmed for this order.', `We are preparing a verified ${order.product.size} ${order.product.category.replaceAll('_', ' ').toLowerCase()} trading account. We will email you when it is assigned. Access begins after verification and activation. The account uses simulated funds; no live trading capital is provided.`],
      });
      await queueCustomerNotification(tx, {
        userId: order.customerId,
        eventKey: `order:${order.id}:payment-confirmed`,
        type: NotificationType.PAYMENT_CONFIRMED,
        title: complimentary ? 'Complimentary order confirmed' : 'Payment confirmed',
        content: complimentary ? `Your ${order.product.name} code was accepted. A matching trading account is being prepared.` : `Your ${order.product.name} payment is confirmed. A matching trading account is being prepared; no second payment is needed.`,
      });
      const administrators = await tx.user.findMany({
        where: { role: { in: ['SUPER_ADMIN', 'ADMIN'] }, emailVerified: { not: null } },
        select: { email: true, name: true },
      });
      const adminEmailIds: string[] = [];
      for (const administrator of administrators) {
        adminEmailIds.push(await queueCustomerEmail(tx, {
          to: administrator.email, name: administrator.name,
          eventKey: `order:${order.id}:stock-preparation:${administrator.email.trim().toLowerCase()}`,
          subject: complimentary ? 'VORNIX complimentary order needs a verified demo account' : 'VORNIX paid order needs a verified demo account',
          title: 'Prepare an account for a confirmed order',
          paragraphs: [
            `Order ${order.id} is confirmed for ${order.product.name}. ${complimentary ? 'A 100% discount code was redeemed; no payment was collected.' : 'A crypto payment was verified.'}`,
            `Required inventory: ${order.product.category.replaceAll('_', ' ')} · ${order.product.size} · ${order.currency}.`,
            'Add and verify a matching MT5 demo account in Admin → Accounts. The oldest matching paid order will be assigned after the first successful verification; monitoring starts on assignment. Review the Payments queue until fulfillment is complete.',
          ],
        }));
      }
      return { status: 'PAID', fulfilled: false, emailId, adminEmailIds };
    }

    const firstStage = order.product.stages[0];
    const directFunded = order.product.category === ProductCategory.DIRECT_FUNDED;
    if ((!firstStage && !directFunded) || (directFunded && order.product.stages.length)) {
      await tx.order.update({ where: { id: order.id }, data: { status: 'PAID' } });
      await tx.auditLog.create({ data: { actorType: 'SERVICE', action: 'PAID_ORDER_RULES_REVIEW_REQUIRED', resource: 'Order', resourceId: order.id, details: { productId: order.productId } } });
      return { status: 'PAID', fulfilled: false, emailId: null };
    }
    const phase = directFunded ? 'FUNDED' : 'EVALUATION';
    const startingBalance = AccountSizeValue[order.product.size as AccountSize];
    const dailyLoss = Number(firstStage?.dailyLoss ?? order.product.dailyDrawdown);
    const overallLoss = Number(firstStage?.overallLoss ?? order.product.maxLoss);
    const floors = calculateRiskFloors(order.product.size as AccountSize, dailyLoss, overallLoss);
    const claimed = await tx.mT5Account.updateMany({
      where: {
        id: account.id,
        status: AccountStatus.RESERVED,
        customerId: null,
        accountMode: MT5AccountMode.DEMO,
        monitoringStatus: MonitoringStatus.DISABLED,
        lastVerifiedAt: { not: null },
      },
      data: {
        status: AccountStatus.ASSIGNED,
        customerId: order.customerId,
        assignedAt: new Date(),
        monitoringStatus: MonitoringStatus.STARTING,
      },
    });
    if (claimed.count !== 1) {
      await tx.order.update({ where: { id: order.id }, data: { status: 'PAID' } });
      return { status: 'PAID', fulfilled: false, emailId: null };
    }
    const evaluation = await tx.evaluation.create({
      data: {
        orderId: order.id,
        customerId: order.customerId,
        productId: order.productId,
        accountId: account.id,
        status: 'PENDING',
        phase,
        currentStage: firstStage?.stage ?? 'ONE',
        startingBalance: String(startingBalance),
        currentBalance: String(startingBalance),
        highestEquity: String(startingBalance),
        dailyLossFloor: String(floors.dailyFloor),
        overallLossFloor: String(floors.overallFloor),
      },
      select: { id: true },
    });
    await tx.evaluationAllocation.create({ data: { evaluationId: evaluation.id, accountId: account.id, phase, stage: directFunded ? null : firstStage?.stage } });
    await tx.order.update({ where: { id: order.id }, data: { status: 'FULFILLED', completedAt: new Date(), reservationExpiresAt: null } });
    await tx.auditLog.create({ data: { actorType: 'SERVICE', action: complimentary ? 'PROMO_ORDER_FULFILLED' : 'CRYPTO_ORDER_FULFILLED', resource: 'Order', resourceId: order.id, details: { paymentId: order.payments[0]?.id ?? null, evaluationId: evaluation.id, accountId: account.id } } });
    const emailId = await queueCustomerEmail(tx, {
      to: order.customer.email, name: order.customer.name,
      eventKey: `order:${order.id}:crypto-fulfilled`,
      subject: complimentary ? 'Your VORNIX complimentary account is assigned' : 'Your VORNIX payment is confirmed · account assigned',
      title: complimentary ? 'Complimentary order · account assigned' : 'Payment confirmed · account assigned',
      action: mt5AccessAction(evaluation.id, false),
      paragraphs: [
        complimentary ? `Your ${order.product.name} complimentary order is confirmed. No payment was collected.` : `Your ${order.product.name} purchase is confirmed.`,
        `Broker: ${account.broker}. Server: ${account.server}.`,
        `MT5 login: ${account.login}. Master password: ${masterPassword}.`,
        `Account size: ${AccountSizeLabel[account.size as AccountSize]} ${account.currency}. This trading account uses simulated funds, not live capital.`,
        'Monitoring has started. We will email you when the first MT5 account check activates your evaluation.',
        mt5AccessInstructions,
      ],
    });
    await queueCustomerNotification(tx, {
      userId: order.customerId,
      eventKey: `order:${order.id}:payment-confirmed`,
      type: NotificationType.PAYMENT_CONFIRMED,
      title: complimentary ? 'Complimentary order confirmed' : 'Payment confirmed',
      content: complimentary ? `Your ${order.product.name} code was accepted. Your assigned trading account is being checked before activation.` : `Your ${order.product.name} payment is confirmed. Your assigned trading account is being checked before activation.`,
    });
    await queueCustomerNotification(tx, {
      userId: order.customerId,
      eventKey: `order:${order.id}:account-assigned`,
      type: NotificationType.ACCOUNT_ASSIGNED,
      title: 'Trading account assigned',
      content: `A ${order.product.size} ${order.product.category.replaceAll('_', ' ').toLowerCase()} trading account has been assigned. Monitoring has started. Open Your Account after activation for account details.`,
    });
    return { status: 'FULFILLED', fulfilled: true, emailId };
  }, { isolationLevel: 'Serializable' });
  if (outcome.emailId) await deliverOutbox([outcome.emailId]);
  if ('adminEmailIds' in outcome && outcome.adminEmailIds?.length) await deliverOutbox(outcome.adminEmailIds);
  return { status: outcome.status, fulfilled: outcome.fulfilled };
}

export async function fulfillPaidCryptoOrdersForAccount(accountId: string): Promise<number> {
  const prisma = getPrisma();
  if (!prisma) return 0;
  // Retry an older order that already reserved this account before claiming a queued order.
  const orders = await prisma.order.findMany({
    where: {
      status: { in: ['PENDING', 'PAID'] },
      reservedAccountId: accountId,
      payments: { some: { provider: { in: SETTLED_PAYMENT_PROVIDERS }, status: PaymentStatus.COMPLETED } },
    },
    select: { id: true },
    take: 20,
  });
  let fulfilled = 0;
  for (const order of orders) {
    try {
      const result = await fulfillPaidOrder(order.id);
      if (result.fulfilled) fulfilled += 1;
    } catch {
      // A later fresh snapshot can retry without changing the confirmed payment.
    }
  }
  if (fulfilled > 0) return fulfilled;

  // A newly verified inventory account can satisfy the oldest paid order for its exact offer.
  // Keep the claim and reservation in one serializable transaction so two agent reports cannot
  // assign the same account or order twice.
  try {
    const queuedOrderId = await prisma.$transaction(async (tx) => {
      const account = await tx.mT5Account.findUnique({
        where: { id: accountId },
        select: { id: true, status: true, customerId: true, accountMode: true, category: true, size: true, currency: true, lastVerifiedAt: true },
      });
      if (!account || account.status !== AccountStatus.AVAILABLE || account.customerId || account.accountMode !== MT5AccountMode.DEMO || !account.lastVerifiedAt) return null;
      const eligible = await findCheckoutEligibleAccounts(tx, { category: account.category, size: account.size, currency: account.currency });
      if (!eligible.some((candidate) => candidate.id === accountId)) return null;
      const pending = await tx.order.findFirst({
        where: paidOrdersAwaitingStock(account),
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: { id: true },
      });
      if (!pending) return null;
      const claimed = await tx.mT5Account.updateMany({
        where: { id: accountId, status: AccountStatus.AVAILABLE, customerId: null, accountMode: MT5AccountMode.DEMO, lastVerifiedAt: { not: null } },
        data: { status: AccountStatus.RESERVED, monitoringStatus: MonitoringStatus.DISABLED },
      });
      if (claimed.count !== 1) throw new Error('Inventory account was claimed concurrently');
      const linked = await tx.order.updateMany({
        where: { id: pending.id, status: { in: ['PENDING', 'PAID'] }, reservedAccountId: null },
        data: { reservedAccountId: accountId },
      });
      if (linked.count !== 1) throw new Error('Paid order was claimed concurrently');
      return pending.id;
    }, { isolationLevel: 'Serializable' });
    if (queuedOrderId && (await fulfillPaidOrder(queuedOrderId)).fulfilled) fulfilled += 1;
  } catch {
    // A concurrent claim or a changed snapshot can be retried on the next verified ingest.
  }
  return fulfilled;
}

export async function reconcilePaidCryptoOrders(requestedLimit = 3): Promise<{ checked: number; fulfilled: number; errors: number }> {
  const prisma = getPrisma();
  if (!prisma) return { checked: 0, fulfilled: 0, errors: 0 };
  const where = {
    status: { in: ['PENDING' as const, 'PAID' as const] },
    payments: { some: { provider: { in: SETTLED_PAYMENT_PROVIDERS }, status: PaymentStatus.COMPLETED } },
  };
  const total = await prisma.order.count({ where });
  if (!total) return { checked: 0, fulfilled: 0, errors: 0 };
  const size = Math.min(Math.max(1, Math.trunc(requestedLimit)), 10, total);
  const cursor = globalThis as typeof globalThis & { __vornixPaidOrderOffset?: number };
  const offset = (cursor.__vornixPaidOrderOffset ?? 0) % total;
  const selection = {
    where, orderBy: [{ createdAt: 'asc' as const }, { id: 'asc' as const }],
    select: { id: true, status: true, reservedAccountId: true, product: { select: { category: true, size: true, currency: true } } },
  };
  const first = await prisma.order.findMany({ ...selection, skip: offset, take: size });
  const orders = first.length === size ? first : [
    ...first, ...await prisma.order.findMany({ ...selection, take: size - first.length }),
  ];
  cursor.__vornixPaidOrderOffset = (offset + orders.length) % total;
  let fulfilled = 0;
  let errors = 0;
  for (const order of orders) {
    try {
      if (order.status === 'PENDING' || order.reservedAccountId) {
        if ((await fulfillPaidOrder(order.id)).fulfilled) fulfilled += 1;
      } else {
        const stock = await findCheckoutEligibleAccounts(prisma, {
          category: order.product.category, size: order.product.size, currency: order.product.currency,
        });
        if (stock[0]) fulfilled += await fulfillPaidCryptoOrdersForAccount(stock[0].id);
      }
    } catch {
      errors += 1;
    }
  }
  return { checked: orders.length, fulfilled, errors };
}

export async function refreshCryptoCheckout(orderId: string, customerId: string): Promise<{ instructions: CheckoutInstructions | null; status: string; fulfilled: boolean }> {
  const prisma = getPrisma();
  if (!prisma) throw new CheckoutError('DATABASE_UNAVAILABLE', 'The local database is unavailable.');
  const order = await prisma.order.findFirst({
    where: { id: orderId, customerId },
    include: { payments: { where: { provider: { in: CRYPTO_PAYMENT_PROVIDERS } }, orderBy: { createdAt: 'desc' }, take: 1 } },
  });
  const payment = order?.payments[0];
  if (!order || !payment?.providerPaymentId) throw new CheckoutError('ORDER_NOT_FOUND', 'Order or crypto payment not found.');
  if (payment.provider === DIRECT_WALLET_PROVIDER) {
    const { refreshDirectWalletCheckout } = await import('./direct-wallet');
    return refreshDirectWalletCheckout(orderId, customerId);
  }
  const provider = await getNowPaymentsPayment(payment.providerPaymentId);
  const result = await applyVerifiedProviderStatus(order.id, customerId, provider);
  return { instructions: await readInstructions(order.id, customerId), ...result };
}

export async function processNowPaymentsWebhook(payload: Record<string, unknown>): Promise<{ status: string; fulfilled: boolean }> {
  const paymentId = typeof payload.payment_id === 'string' || typeof payload.payment_id === 'number' ? String(payload.payment_id) : '';
  if (!paymentId) throw new CheckoutError('ORDER_NOT_FOUND', 'Provider payment id is required.');
  const prisma = getPrisma();
  if (!prisma) throw new CheckoutError('DATABASE_UNAVAILABLE', 'The local database is unavailable.');
  const payment = await prisma.payment.findUnique({ where: { providerPaymentId: paymentId }, select: { orderId: true, provider: true, providerPaymentId: true } });
  if (!payment?.providerPaymentId || payment.provider !== PAYMENT_PROVIDER) throw new CheckoutError('ORDER_NOT_FOUND', 'Provider payment not found.');
  const provider = await getNowPaymentsPayment(payment.providerPaymentId);
  return applyVerifiedProviderStatus(payment.orderId, null, provider);
}
