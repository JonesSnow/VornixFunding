import { AccountStatus, MT5AccountMode, MonitoringStatus, PaymentStatus, Prisma } from '@prisma/client';
import { getPrisma } from '@/lib/prisma';
import { findCheckoutEligibleAccounts } from '@/lib/accounts/sale-eligibility';
import { reserveDiscountRedemption } from '@/lib/evaluations/discount-redemption';
import { normalizeDiscountCode } from '@/lib/discounts/rules';
import { paidOrdersAwaitingStock } from '@/lib/payments/sale-availability';
import { CheckoutError, fulfillPaidOrder, PROMO_CODE_PROVIDER } from '@/lib/payments/purchase';

type PromoOrderInput = {
  customerId: string;
  productId: string;
  discountCode: string;
  idempotencyKey: string;
};

export async function createComplimentaryOrder(input: PromoOrderInput): Promise<{ orderId: string; status: string; fulfilled: boolean }> {
  const prisma = getPrisma();
  if (!prisma) throw new CheckoutError('DATABASE_UNAVAILABLE', 'The database is unavailable.');
  if (!/^[a-z0-9_-]{1,100}$/i.test(input.idempotencyKey)) throw new CheckoutError('IDEMPOTENCY_CONFLICT', 'Refresh checkout and try again.');
  const code = normalizeDiscountCode(input.discountCode);
  if (!code) throw new CheckoutError('INVALID_DISCOUNT', 'Enter a valid 100% discount code.');

  const resume = async () => {
    const order = await prisma.order.findUnique({
      where: { checkoutKey: input.idempotencyKey },
      select: { id: true, customerId: true, productId: true, amount: true,
        discountRedemption: { select: { codeValue: true } },
        payments: { where: { provider: PROMO_CODE_PROVIDER, status: PaymentStatus.COMPLETED }, select: { id: true }, take: 1 },
      },
    });
    if (!order) return null;
    if (order.customerId !== input.customerId || order.productId !== input.productId ||
        !order.amount.equals(0) || order.discountRedemption?.codeValue !== code || !order.payments.length) {
      throw new CheckoutError('IDEMPOTENCY_CONFLICT', 'This checkout key belongs to another order. Start a new checkout.');
    }
    return order.id;
  };

  let orderId = await resume();
  if (!orderId) {
    try {
      orderId = await prisma.$transaction(async (tx) => {
        const customer = await tx.user.findUnique({ where: { id: input.customerId }, select: { emailVerified: true } });
        if (!customer?.emailVerified) throw new CheckoutError('INVALID_OFFER', 'Verify your email before checkout.');
        const product = await tx.product.findUnique({ where: { id: input.productId }, include: { stages: true } });
        if (!product?.isPublished || product.archivedAt || product.currency.toUpperCase() !== 'USD' ||
            (product.category !== 'DIRECT_FUNDED' && !product.stages.length) ||
            (product.category === 'DIRECT_FUNDED' && product.stages.length)) {
          throw new CheckoutError('INVALID_OFFER', 'This offer is not published for checkout.');
        }

        const discount = await reserveDiscountRedemption(tx, {
          codeInput: code, customerId: input.customerId, productCategory: product.category,
          currency: product.currency, baseAmount: product.price.toString(),
        });
        if (!discount || new Prisma.Decimal(discount.finalAmount).greaterThan(0)) {
          throw new CheckoutError('INVALID_DISCOUNT', 'This code does not cover the full programme fee.');
        }

        const candidates = await findCheckoutEligibleAccounts(tx, { category: product.category, size: product.size, currency: product.currency });
        const waiting = candidates.length ? await tx.order.count({ where: paidOrdersAwaitingStock(product) }) : 0;
        let reservedId: string | null = null;
        for (const candidate of candidates.slice(waiting)) {
          const reserved = await tx.mT5Account.updateMany({
            where: { id: candidate.id, status: AccountStatus.AVAILABLE, customerId: null, accountMode: MT5AccountMode.DEMO,
              category: product.category, size: product.size, currency: product.currency, lastVerifiedAt: { not: null } },
            data: { status: AccountStatus.RESERVED, monitoringStatus: MonitoringStatus.DISABLED },
          });
          if (reserved.count === 1) { reservedId = candidate.id; break; }
        }

        const order = await tx.order.create({ data: {
          customerId: input.customerId, productId: product.id, checkoutKey: input.idempotencyKey,
          reservedAccountId: reservedId, amount: '0.00', currency: product.currency, status: 'PENDING',
        }, select: { id: true } });
        await tx.discountRedemption.create({ data: {
          codeId: discount.codeId, customerId: input.customerId, orderId: order.id, codeValue: discount.codeValue,
          baseAmount: discount.baseAmount, discountAmount: discount.discountAmount, finalAmount: discount.finalAmount,
        } });
        await tx.payment.create({ data: {
          orderId: order.id, provider: PROMO_CODE_PROVIDER, providerPaymentId: `promo:${order.id}`,
          status: PaymentStatus.COMPLETED, confirmedAt: new Date(), amount: '0.00', currency: product.currency,
          providerPayload: { discountCodeId: discount.codeId, noTransferRequired: true },
        } });
        await tx.auditLog.create({ data: {
          userId: input.customerId, actorType: 'USER', action: 'REDEEM_FULL_DISCOUNT_ORDER',
          resource: 'Order', resourceId: order.id,
          details: { productId: product.id, discountCodeId: discount.codeId, reservedAccountId: reservedId, amount: '0.00' },
        } });
        return order.id;
      }, { isolationLevel: 'Serializable' });
    } catch (error) {
      if (error instanceof CheckoutError) throw error;
      if (error instanceof Error && error.message === 'DISCOUNT_UNAVAILABLE') throw new CheckoutError('INVALID_DISCOUNT', 'This discount code is unavailable.');
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        orderId = await resume();
        if (!orderId) throw new CheckoutError('IDEMPOTENCY_CONFLICT', 'The offer changed during checkout. Try again.');
      } else {
        throw new CheckoutError('CHECKOUT_UNAVAILABLE', 'The complimentary order could not be prepared. Try again.');
      }
    }
  }
  try {
    const result = await fulfillPaidOrder(orderId);
    return { orderId, ...result };
  } catch {
    // The $0 order and code redemption are already committed. Maintenance can retry assignment.
    await prisma.order.updateMany({ where: { id: orderId, status: 'PENDING' }, data: { status: 'PAID' } });
    const order = await prisma.order.findUnique({ where: { id: orderId }, select: { status: true } });
    if (!order) throw new CheckoutError('CHECKOUT_UNAVAILABLE', 'The complimentary order could not be loaded. Try again.');
    return { orderId, status: order.status, fulfilled: order.status === 'FULFILLED' };
  }
}
