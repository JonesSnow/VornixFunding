/**
 * VORNIX direct-wallet crypto checkout.
 *
 * Multi-network, multi-token support using one configured owner receiving address.
 * No sender-address matching required: verifies receiving address, network,
 * token/native asset, exact amount, transaction success and finality.
 * Integer base-unit arithmetic with exact token decimals.
 * Dual-RPC verification via wallet-chain.ts.
 */

import { randomUUID } from 'node:crypto';
import { NotificationType, OrderStatus as PrismaOrderStatus, Prisma, PaymentStatus } from '@prisma/client';
import { getPrisma } from '@/lib/prisma';
import { AccountStatus, MT5AccountMode, MonitoringStatus, ProductCategory } from '@/types';
import { findCheckoutEligibleAccounts } from '@/lib/accounts/sale-eligibility';
import { reserveDiscountRedemption } from '@/lib/evaluations/discount-redemption';
import { normalizeDiscountCode } from '@/lib/discounts/rules';
import { getReturnOffer } from '@/lib/evaluations/return-offer';
import { queueCustomerEmail, deliverEmailOutboxMessage } from '@/lib/email/outbox';
import { queueCustomerNotification } from '@/lib/notifications/queue';
import { cryptoOption } from './crypto-options';
import { networkConfig, baseUnitMultiplier } from './network-config';
import { quoteStablecoinAmount } from './quote-amount';
import { isUniquePaymentCandidate } from './quote-matching';
import { getDirectWalletAddress, getWalletQuoteStartBlock, scanWalletTransfer, verifyConfirmedBlock } from './wallet-chain';
import { CheckoutError, DIRECT_WALLET_PROVIDER, fulfillPaidOrder, getCustomerCheckoutInstructions, paidOrdersAwaitingStock, releaseReservation, type CheckoutInstructions } from './purchase';
import { shouldStartDirectWalletWorker, startDirectWalletWorker } from './direct-wallet-worker';
import { getDirectWalletPaymentExpiry } from './payment-window';
import { buildWalletMismatchReview, mergeWalletReviewPayload } from './review-evidence';

type NewCheckout = {
  customerId: string;
  productId: string;
  resetEvaluationId?: string;
  payCurrency: string;
  senderAddress?: string;
  discountCode?: unknown;
  idempotencyKey: string;
};

type WalletPayload = {
  chainId: number;
  tokenContract: string | null;
  tokenDecimals: number;
  quoteDecimals?: number;
  startBlock: string;
  nextBlock: string;
  networkId: string;
  [key: string]: unknown;
};

async function recoverWalletQuote(prisma: NonNullable<ReturnType<typeof getPrisma>>, input: NewCheckout, currency: string, discount: string | null) {
  const existing = await prisma.order.findUnique({
    where: { checkoutKey: input.idempotencyKey },
    include: {
      discountRedemption: { select: { codeValue: true } },
      payments: { where: { provider: DIRECT_WALLET_PROVIDER }, orderBy: { createdAt: 'desc' }, take: 1 },
    },
  });
  if (!existing) return null;
  if (existing.customerId !== input.customerId || existing.productId !== input.productId ||
      existing.resetOfEvaluationId !== (input.resetEvaluationId ?? null) ||
      (existing.discountRedemption?.codeValue ?? null) !== discount || existing.payments[0]?.payCurrency !== currency) {
    throw new CheckoutError('IDEMPOTENCY_CONFLICT', 'This checkout request was already used for different details. Refresh and try again.');
  }
  const instructions = await getCustomerCheckoutInstructions(existing.id, input.customerId);
  if (instructions) return instructions;
  throw new CheckoutError('PAYMENT_NOT_READY', 'This payment request is still being prepared. Try again in a few seconds.');
}

export async function createDirectWalletCheckout(input: NewCheckout): Promise<CheckoutInstructions> {
  const prisma = getPrisma();
  if (!prisma) throw new CheckoutError('DATABASE_UNAVAILABLE', 'The database is unavailable.');
  if (!/^[a-z0-9_-]{1,100}$/i.test(input.idempotencyKey)) throw new CheckoutError('IDEMPOTENCY_CONFLICT', 'Refresh checkout and try again.');
  const option = cryptoOption(input.payCurrency);
  if (!option || !option.token.enabled || !option.token.verified || option.token.kind !== 'erc20' || !['USDC', 'USDT'].includes(option.token.symbol)) {
    throw new CheckoutError('CHECKOUT_UNAVAILABLE', 'Choose an enabled USDC or USDT network.');
  }
  const network = networkConfig(option.network);
  if (!network) throw new CheckoutError('CHECKOUT_UNAVAILABLE', 'Payment network not configured.');

  // Sender address is optional and never used for order matching (requirement 10).
  // If provided, only validate format; never require it.
  const senderAddress = input.senderAddress?.trim().toLowerCase() || null;
  if (senderAddress && (!/^0x[0-9a-f]{40}$/.test(senderAddress) || senderAddress === `0x${'0'.repeat(40)}`)) {
    throw new CheckoutError('INVALID_SENDER', 'Enter a valid wallet address.');
  }

  const requestedDiscount = input.discountCode === undefined || input.discountCode === null || input.discountCode === ''
    ? null : normalizeDiscountCode(input.discountCode);
  if (input.discountCode !== undefined && input.discountCode !== null && input.discountCode !== '' && !requestedDiscount) {
    throw new CheckoutError('INVALID_DISCOUNT', 'Enter a valid discount code.');
  }
  if (input.resetEvaluationId && requestedDiscount) throw new CheckoutError('INVALID_DISCOUNT', 'A return offer cannot be combined with a discount code.');
  const existingQuote = await recoverWalletQuote(prisma, input, option.code, requestedDiscount);
  if (existingQuote) return existingQuote;

  const address = getDirectWalletAddress();
  if (!address) throw new CheckoutError('CHECKOUT_UNAVAILABLE', 'Direct wallet checkout is waiting for the receiving address.');

  let startBlock: bigint;
  try {
    startBlock = await getWalletQuoteStartBlock(network.id);
  } catch (error) {
    const safeFailure = error instanceof Error && [
      'Wallet checks require independent HTTPS RPC endpoints',
      'Wallet network is temporarily unavailable',
      'Wallet network returned an invalid response',
      'Wallet RPC is connected to the wrong network',
    ].includes(error.message) ? error.message : error instanceof Error ? error.name : 'Unknown RPC failure';
    console.warn(`[VORNIX] Direct-wallet quote check failed (${network.id}): ${safeFailure}`);
    throw new CheckoutError('CHECKOUT_UNAVAILABLE', 'This payment network cannot be checked right now. Choose another network or try again later.');
  }

  try {
    const created = await prisma.$transaction(async (tx) => {
      const customer = await tx.user.findUnique({ where: { id: input.customerId }, select: { id: true, emailVerified: true } });
      if (!customer?.emailVerified) throw new CheckoutError('INVALID_OFFER', 'Verify your email before checkout.');
      const product = await tx.product.findUnique({ where: { id: input.productId }, include: { stages: { orderBy: { stage: 'asc' } } } });
      if (!product?.isPublished || product.currency.toUpperCase() !== 'USD') throw new CheckoutError('INVALID_OFFER', 'This offer is not published for checkout.');
      if (product.category !== ProductCategory.DIRECT_FUNDED && !product.stages[0]) throw new CheckoutError('INVALID_OFFER', 'This offer has no published rules.');
      if (product.category === ProductCategory.DIRECT_FUNDED && product.stages.length) throw new CheckoutError('INVALID_OFFER', 'This offer has invalid stage rules.');
      const returnOffer = input.resetEvaluationId
        ? await getReturnOffer(tx, customer.id, input.resetEvaluationId, product.id)
        : null;
      if (input.resetEvaluationId && (!returnOffer || returnOffer.existingOrder)) {
        throw new CheckoutError('INVALID_OFFER', returnOffer?.existingOrder
          ? 'This return offer already has an active checkout. Open Purchases & payments to continue it.'
          : 'This return offer is unavailable or has expired. Review your evaluation history.');
      }

      const candidates = await findCheckoutEligibleAccounts(tx, { category: product.category, size: product.size, currency: product.currency });
      const waiting = candidates.length ? await tx.order.count({ where: paidOrdersAwaitingStock(product) }) : 0;
      let reservedId: string | null = null;
      for (const candidate of candidates.slice(waiting)) {
        const reserved = await tx.mT5Account.updateMany({
          where: { id: candidate.id, status: AccountStatus.AVAILABLE, customerId: null, accountMode: MT5AccountMode.DEMO,
            lastVerifiedAt: { not: null }, category: product.category, size: product.size, currency: product.currency },
          data: { status: AccountStatus.RESERVED, monitoringStatus: MonitoringStatus.DISABLED },
        });
        if (reserved.count === 1) { reservedId = candidate.id; break; }
      }
      const discount = returnOffer ? null : await reserveDiscountRedemption(tx, {
        codeInput: input.discountCode, customerId: customer.id, productCategory: product.category,
        currency: product.currency, baseAmount: product.price.toString(),
      });
      const amount = returnOffer?.amount ?? new Prisma.Decimal(discount?.finalAmount ?? product.price.toString());
      if (amount.lessThanOrEqualTo('0.01')) throw new CheckoutError('PAYMENT_BELOW_MINIMUM', 'This discounted offer is too small for direct wallet checkout.');
      const payAmount = quoteStablecoinAmount(amount);
      const expiresAt = getDirectWalletPaymentExpiry();
      const order = await tx.order.create({ data: {
        customerId: customer.id, productId: product.id, checkoutKey: input.idempotencyKey,
        resetOfEvaluationId: returnOffer?.evaluationId ?? null,
        reservedAccountId: reservedId, reservationExpiresAt: expiresAt, amount, currency: product.currency, status: 'PENDING',
      }, select: { id: true } });
      if (discount) await tx.discountRedemption.create({ data: {
        codeId: discount.codeId, customerId: customer.id, orderId: order.id, codeValue: discount.codeValue,
        baseAmount: discount.baseAmount, discountAmount: discount.discountAmount, finalAmount: discount.finalAmount,
      } });
      const providerPayload = {
        chainId: network.chainId,
        tokenContract: option.token.contract ?? null,
        tokenDecimals: option.token.decimals,
        quoteDecimals: 2,
        startBlock: startBlock.toString(),
        nextBlock: startBlock.toString(),
        networkId: network.id,
      };
      await tx.payment.create({ data: {
        orderId: order.id, provider: DIRECT_WALLET_PROVIDER, providerPaymentId: `wallet:${option.code}:${randomUUID()}`,
        status: PaymentStatus.PENDING, amount, currency: product.currency, network: network.name,
        address, senderAddress, payAmount, payCurrency: option.code, expiresAt,
        providerPayload: providerPayload as unknown as Prisma.InputJsonValue,
      } });
      await tx.auditLog.create({ data: {
        userId: customer.id, actorType: 'USER', action: 'CREATE_DIRECT_WALLET_CHECKOUT', resource: 'Order', resourceId: order.id,
        details: { productId: product.id, resetOfEvaluationId: returnOffer?.evaluationId ?? null, accountId: reservedId,
          amount: amount.toString(), payAmount, payCurrency: option.code, network: network.name, chainId: network.chainId,
          tokenContract: option.token.contract ?? null, tokenDecimals: option.token.decimals, senderAddress },
      } });
      return order.id;
    }, { isolationLevel: 'Serializable' });
    const instructions = await getCustomerCheckoutInstructions(created, input.customerId);
    if (!instructions) throw new CheckoutError('PAYMENT_NOT_READY', 'The wallet payment was created, but its instructions are loading. Refresh checkout.');
    return instructions;
  } catch (error) {
    if (error instanceof CheckoutError) throw error;
    if (error instanceof Error && error.message === 'DISCOUNT_UNAVAILABLE') throw new CheckoutError('INVALID_DISCOUNT', 'This discount code is unavailable.');
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const concurrentQuote = await recoverWalletQuote(prisma, input, option.code, requestedDiscount);
      if (concurrentQuote) return concurrentQuote;
      throw new CheckoutError('IDEMPOTENCY_CONFLICT', 'This checkout request conflicts with another request. Refresh and try again.');
    }
    throw new CheckoutError('CHECKOUT_UNAVAILABLE', 'Wallet checkout could not be prepared. Refresh and try again.');
  }
}

function parseWalletPayload(value: Prisma.JsonValue): WalletPayload | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const payload = value as Record<string, unknown>;
  if (typeof payload.chainId !== 'number' ||
      typeof payload.startBlock !== 'string' || !/^\d+$/.test(payload.startBlock) ||
      typeof payload.nextBlock !== 'string' || !/^\d+$/.test(payload.nextBlock) ||
      typeof payload.networkId !== 'string') return null;
  if (BigInt(payload.nextBlock) < BigInt(payload.startBlock)) return null;
  return {
    chainId: payload.chainId,
    tokenContract: typeof payload.tokenContract === 'string' ? payload.tokenContract : null,
    tokenDecimals: typeof payload.tokenDecimals === 'number' ? payload.tokenDecimals : 6,
    ...(typeof payload.quoteDecimals === 'number' ? { quoteDecimals: payload.quoteDecimals } : {}),
    startBlock: payload.startBlock,
    nextBlock: payload.nextBlock,
    networkId: payload.networkId,
  };
}

async function restoreWalletMismatchReviewFromAudit(
  prisma: NonNullable<ReturnType<typeof getPrisma>>,
  payment: { id: string; orderId: string; status: PaymentStatus; payAmount: Prisma.Decimal | null; providerPayload: Prisma.JsonValue | null },
): Promise<boolean> {
  const recoverableStatuses: string[] = [PaymentStatus.PENDING, PaymentStatus.EXPIRED, PaymentStatus.FAILED];
  if (!payment.payAmount || !recoverableStatuses.includes(payment.status)) return false;
  const audits = await prisma.auditLog.findMany({
    where: { resource: 'Payment', resourceId: payment.id, action: 'DIRECT_WALLET_AMOUNT_REVIEW_REQUIRED' },
    select: { createdAt: true, details: true },
    orderBy: { createdAt: 'asc' },
  });
  const review = buildWalletMismatchReview(audits, payment.payAmount.toString());
  if (!review) return false;
  const restored = await prisma.payment.updateMany({
    where: {
      id: payment.id,
      provider: DIRECT_WALLET_PROVIDER,
      status: { in: [PaymentStatus.PENDING, PaymentStatus.EXPIRED, PaymentStatus.FAILED] },
      onchainTransferId: null,
    },
    data: {
      status: PaymentStatus.DISPUTED,
      providerPayload: mergeWalletReviewPayload(payment.providerPayload, review) as Prisma.InputJsonValue,
    },
  });
  if (restored.count !== 1) return false;
  await prisma.auditLog.create({
    data: {
      actorType: 'SERVICE',
      action: 'RESTORE_DIRECT_WALLET_REVIEW_FROM_AUDIT',
      resource: 'Payment',
      resourceId: payment.id,
      details: { orderId: payment.orderId, evidenceCount: review.transactionHashes.length, reason: review.reason },
    },
  });
  return true;
}

async function flagAmbiguousWalletMatch(
  prisma: NonNullable<ReturnType<typeof getPrisma>>,
  candidates: Array<{
    id: string;
    orderId: string;
    providerPayload: Prisma.JsonValue | null;
    order: { id: string; customerId: string; customer: { email: string; name: string | null } };
  }>,
  input: { network: string; symbol: string; amount: string; transactionHash: string; transferId: string; blockTime: Date },
): Promise<void> {
  const emailIds = await prisma.$transaction(async (tx) => {
    const notifiedOrderIds: string[] = [];
    const queuedEmailIds: string[] = [];
    for (const candidate of candidates) {
      const previous = candidate.providerPayload && typeof candidate.providerPayload === 'object' && !Array.isArray(candidate.providerPayload)
        ? candidate.providerPayload as Record<string, unknown>
        : {};
      const updated = await tx.payment.updateMany({
        where: { id: candidate.id, provider: DIRECT_WALLET_PROVIDER, status: PaymentStatus.PENDING, onchainTransferId: null },
        data: { status: PaymentStatus.DISPUTED, providerPayload: {
          ...previous,
          review: { reason: 'AMBIGUOUS_SHARED_WALLET_MATCH', transactionHash: input.transactionHash,
            transferId: input.transferId, amount: input.amount, network: input.network,
            blockTime: input.blockTime.toISOString(), potentialOrderIds: candidates.map((item) => item.orderId) },
        } as unknown as Prisma.InputJsonValue },
      });
      if (updated.count !== 1) continue;
      notifiedOrderIds.push(candidate.orderId);
      await tx.auditLog.create({ data: {
        actorType: 'SERVICE', action: 'AMBIGUOUS_DIRECT_WALLET_PAYMENT_REVIEW_REQUIRED',
        resource: 'Payment', resourceId: candidate.id,
        details: { orderId: candidate.orderId, network: input.network, transactionHash: input.transactionHash,
          potentialOrderIds: candidates.map((item) => item.orderId) },
      } });
      await queueCustomerNotification(tx, {
        userId: candidate.order.customerId,
        eventKey: `order:${candidate.orderId}:ambiguous-wallet-transfer:${input.transferId}`,
        type: NotificationType.PAYMENT_REVIEW,
        title: 'Payment needs a quick review',
        content: `A ${input.symbol} transfer matches more than one open checkout. No account was assigned automatically. Please do not send another payment; contact Support with your order reference.`,
      });
      const emailId = await queueCustomerEmail(tx, {
        to: candidate.order.customer.email, name: candidate.order.customer.name,
        eventKey: `order:${candidate.orderId}:ambiguous-wallet-transfer:${input.transferId}`,
        subject: 'VORNIX payment needs review', title: 'Your transfer is being reviewed',
        paragraphs: [
          `A ${input.symbol} transfer on ${input.network} matches more than one open checkout, so it has not been assigned to an order or trading account.`,
          `Order: ${candidate.orderId}. Transaction: ${input.transactionHash}.`,
          'Please do not send another payment. Contact Support and include your order reference so we can review the transfer.',
        ],
      });
      await releaseReservation(tx, candidate.orderId, 'EXPIRED');
      if (emailId) queuedEmailIds.push(emailId);
    }

    const admins = await tx.user.findMany({ where: { role: { in: ['SUPER_ADMIN', 'ADMIN'] }, emailVerified: { not: null } }, select: { email: true, name: true } });
    const orderIds = [...new Set(notifiedOrderIds)];
    if (orderIds.length) for (const admin of admins) {
      const emailId = await queueCustomerEmail(tx, {
        to: admin.email, name: admin.name,
        eventKey: `payment:ambiguous-wallet-transfer:${input.transferId}:${admin.email.toLowerCase()}`,
        subject: 'Ambiguous wallet payment needs review', title: 'Payment match needs review',
        paragraphs: [
          `A ${input.amount} ${input.symbol} transfer on ${input.network} could match more than one open VORNIX order. No order was paid and no account was assigned automatically.`,
          `Potential orders: ${orderIds.join(', ')}. Transaction: ${input.transactionHash}.`,
          'Review the chain transaction and contact the relevant customer before resolving any order.',
        ],
      });
      if (emailId) queuedEmailIds.push(emailId);
    }
    return queuedEmailIds;
  }, { isolationLevel: 'Serializable' });
  for (const emailId of emailIds) {
    try { await deliverEmailOutboxMessage(emailId); }
    catch { console.error('[VORNIX] Ambiguous wallet review email deferred; the outbox worker will retry.'); }
  }
}

export async function refreshDirectWalletCheckout(orderId: string, customerId: string | null): Promise<{ instructions: CheckoutInstructions | null; status: string; fulfilled: boolean }> {
  const prisma = getPrisma();
  if (!prisma) throw new CheckoutError('DATABASE_UNAVAILABLE', 'The database is unavailable.');
  const order = await prisma.order.findFirst({
    where: { id: orderId, ...(customerId ? { customerId } : {}) },
    include: {
      customer: { select: { email: true, name: true } },
      payments: { where: { provider: DIRECT_WALLET_PROVIDER }, orderBy: { createdAt: 'desc' }, take: 1 },
    },
  });
  const payment = order?.payments[0];
  if (!order || !payment || !payment.address || !payment.payAmount || !payment.payCurrency || !payment.expiresAt) {
    throw new CheckoutError('ORDER_NOT_FOUND', 'Wallet payment was not found.');
  }
  const instructions = () => customerId ? getCustomerCheckoutInstructions(orderId, customerId) : Promise.resolve(null);
  const paymentId = payment.id;
  const currentResult = async () => {
    const current = await prisma.order.findFirst({
      where: { id: orderId, ...(customerId ? { customerId } : {}) },
      select: { status: true, payments: { where: { id: paymentId }, select: { status: true } } },
    });
    if (!current?.payments[0]) throw new CheckoutError('ORDER_NOT_FOUND', 'Wallet payment was not found.');
    let status: string = current.payments[0].status;
    let fulfilled = current.status === 'FULFILLED';
    if (fulfilled) status = 'FULFILLED';
    else if (current.status === 'CANCELLED' && status !== PaymentStatus.DISPUTED) status = 'CANCELLED';
    else if (status === PaymentStatus.COMPLETED) {
      try { ({ status, fulfilled } = await fulfillPaidOrder(orderId)); }
      catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034')) throw error;
        ({ status, fulfilled } = await fulfillPaidOrder(orderId));
      }
    }
    return { instructions: current.status === 'CANCELLED' ? null : await instructions(), status, fulfilled };
  };
  if (payment.provider === DIRECT_WALLET_PROVIDER && await restoreWalletMismatchReviewFromAudit(prisma, payment)) {
    return currentResult();
  }
  if (order.status === 'FULFILLED' || payment.status === PaymentStatus.COMPLETED) return currentResult();
  const cancelledOrder = order.status === 'CANCELLED';
  const awaitingPayment = payment.status === PaymentStatus.PENDING && ['PENDING', 'CANCELLED'].includes(order.status);
  const watchingExpiredPayment = payment.status === PaymentStatus.EXPIRED && ['FAILED', 'CANCELLED'].includes(order.status);
  if (!awaitingPayment && !watchingExpiredPayment) {
    return currentResult();
  }
  const option = cryptoOption(payment.payCurrency);
  const payload = parseWalletPayload(payment.providerPayload);
  if (!option || !payload) {
    throw new CheckoutError('CHECKOUT_UNAVAILABLE', 'Wallet payment data needs operations review before any account is assigned.');
  }
  const network = networkConfig(payload.networkId);
  if (!network) throw new CheckoutError('CHECKOUT_UNAVAILABLE', 'Payment network not configured.');

  // Compute expected raw amount using token decimals from the payload.
  const multiplier = baseUnitMultiplier(option.token);
  const expectedRaw = BigInt(new Prisma.Decimal(payment.payAmount).mul(new Prisma.Decimal(multiplier.toString())).toFixed(0));

  const scan = await scanWalletTransfer({
    networkId: payload.networkId,
    token: option.token,
    walletAddress: payment.address,
    nextBlock: BigInt(payload.nextBlock),
    expectedAmountRaw: expectedRaw,
    createdAt: order.createdAt,
    expiresAt: payment.expiresAt,
  });

  if (scan.transfer) {
    if (!scan.transfer.inWindow || watchingExpiredPayment || cancelledOrder) {
      const emailIds = await prisma.$transaction(async (tx) => {
        const changed = await tx.payment.updateMany({
          where: { id: payment.id, status: payment.status, onchainTransferId: null },
          data: { status: PaymentStatus.DISPUTED, onchainTransferId: scan.transfer!.id,
            providerPayload: { ...payload, nextBlock: scan.nextBlock.toString(), transactionHash: scan.transfer!.hash,
              blockNumber: scan.transfer!.blockNumber.toString(), blockTime: scan.transfer!.blockTime.toISOString(),
              reason: (watchingExpiredPayment || cancelledOrder) && scan.transfer!.inWindow ? 'TRANSFER_FOUND_AFTER_ORDER_CLOSED' : 'TRANSFER_AFTER_QUOTE_EXPIRY' } },
        });
        if (changed.count !== 1) return [] as string[];
        await releaseReservation(tx, orderId, 'EXPIRED');
        await tx.auditLog.create({ data: { actorType: 'SERVICE', action: 'LATE_DIRECT_WALLET_TRANSFER_REVIEW_REQUIRED', resource: 'Payment', resourceId: payment.id,
          details: { orderId, chainId: network.chainId, transactionHash: scan.transfer!.hash } } });
        const admins = await tx.user.findMany({ where: { role: { in: ['SUPER_ADMIN', 'ADMIN'] }, emailVerified: { not: null } }, select: { email: true, name: true } });
        const ids: string[] = [];
        ids.push(await queueCustomerEmail(tx, {
          to: order.customer.email, name: order.customer.name,
          eventKey: `order:${orderId}:late-wallet-transfer-review`,
          subject: 'VORNIX transfer needs review', title: 'Transfer review in progress',
          paragraphs: [
            `A ${option.token.symbol} transfer matching your closed checkout request was detected. Our team needs to review it before your order can be resolved.`,
            `Order: ${orderId}. Network: ${network.name}. Transaction: ${scan.transfer!.hash}.`,
            'No demo account has been assigned from this closed request. Please do not send another payment while this transfer is being reviewed. We will email you with the next step.',
          ],
        }));
        await queueCustomerNotification(tx, {
          userId: order.customerId,
          eventKey: `order:${orderId}:late-wallet-transfer-review`,
          type: NotificationType.PAYMENT_REVIEW,
          title: 'Wallet transfer needs review',
          content: `A matching ${option.token.symbol} transfer was detected after your checkout closed. No demo account was assigned. Please do not send another payment while the operations team reviews this transfer.`,
        });
        for (const admin of admins) ids.push(await queueCustomerEmail(tx, {
          to: admin.email, name: admin.name, eventKey: `payment:${payment.id}:late-transfer:${admin.email.toLowerCase()}`,
          subject: 'VORNIX late wallet transfer needs review', title: 'Late wallet transfer',
          paragraphs: [`Order ${orderId} has a verified transfer on a closed payment request.`, `Network: ${network.name}. Transaction: ${scan.transfer!.hash}.`, 'Review the payment before any manual resolution. The customer was notified; no account was assigned automatically.'],
        }));
        return ids;
      }, { isolationLevel: 'ReadCommitted' });
      for (const emailId of emailIds) {
        try { await deliverEmailOutboxMessage(emailId); }
        catch { console.error('[VORNIX] Wallet review email delivery deferred; the outbox worker will retry.'); }
      }
      return currentResult();
    }
    const matchingQuotes = await prisma.payment.findMany({
      where: {
        provider: DIRECT_WALLET_PROVIDER, status: PaymentStatus.PENDING, onchainTransferId: null,
        address: payment.address, network: payment.network, payCurrency: option.code, payAmount: payment.payAmount,
        createdAt: { lte: scan.transfer.blockTime }, expiresAt: { gte: scan.transfer.blockTime },
        order: { status: 'PENDING' },
      },
      select: {
        id: true, orderId: true, providerPayload: true,
        order: { select: { id: true, customerId: true, customer: { select: { email: true, name: true } } } },
      },
    });
    if (!isUniquePaymentCandidate(matchingQuotes, payment.id)) {
      if (matchingQuotes.length > 1) await flagAmbiguousWalletMatch(prisma, matchingQuotes, {
        network: network.name, symbol: option.token.symbol, amount: payment.payAmount.toFixed(2),
        transactionHash: scan.transfer.hash, transferId: scan.transfer.id, blockTime: scan.transfer.blockTime,
      });
      return currentResult();
    }
    try {
      await prisma.$transaction(async (tx) => {
        const updated = await tx.payment.updateMany({
          where: { id: payment.id, provider: DIRECT_WALLET_PROVIDER, status: PaymentStatus.PENDING, onchainTransferId: null },
          data: {
            status: PaymentStatus.COMPLETED, confirmedAt: new Date(), onchainTransferId: scan.transfer!.id,
            providerPayload: { ...payload, nextBlock: scan.nextBlock.toString(), transactionHash: scan.transfer!.hash,
              blockNumber: scan.transfer!.blockNumber.toString(), blockTime: scan.transfer!.blockTime.toISOString(),
              confirmedBlockHash: scan.transfer!.blockHash, confirmedBlockNumber: scan.transfer!.blockNumber.toString() },
          },
        });
        if (updated.count === 1) await tx.auditLog.create({ data: {
          actorType: 'SERVICE', action: 'VERIFY_DIRECT_WALLET_PAYMENT', resource: 'Payment', resourceId: payment.id,
          details: { orderId, chainId: network.chainId, transactionHash: scan.transfer!.hash, amount: payment.payAmount!.toString(), payCurrency: option.code,
            confirmedBlockHash: scan.transfer!.blockHash, confirmedBlockNumber: scan.transfer!.blockNumber.toString() },
        } });
      }, { isolationLevel: 'ReadCommitted' });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        await prisma.$transaction(async (tx) => {
          const disputed = await tx.payment.updateMany({ where: { id: payment.id, status: PaymentStatus.PENDING, onchainTransferId: null }, data: { status: PaymentStatus.DISPUTED } });
          if (disputed.count !== 1) return;
          await releaseReservation(tx, orderId, 'EXPIRED');
          await tx.auditLog.create({ data: { actorType: 'SERVICE', action: 'DUPLICATE_WALLET_TRANSFER_REVIEW_REQUIRED', resource: 'Payment', resourceId: payment.id, details: { orderId } } });
        }, { isolationLevel: 'ReadCommitted' });
        return currentResult();
      }
      throw error;
    }
  } else if (scan.amountMismatch && awaitingPayment) {
    const mismatch = scan.amountMismatch;
    const observedAmount = new Prisma.Decimal(mismatch.amountRaw.toString()).div(new Prisma.Decimal(multiplier.toString()));
    const anotherQuote = await prisma.payment.findFirst({
      where: { id: { not: payment.id }, provider: DIRECT_WALLET_PROVIDER,
        address: payment.address, payCurrency: option.code,
        payAmount: observedAmount.toFixed(option.token.decimals), createdAt: { lte: mismatch.blockTime } },
      select: { id: true },
    });
    if (anotherQuote) {
      await prisma.payment.updateMany({
        where: { id: payment.id, provider: DIRECT_WALLET_PROVIDER, status: payment.status,
          providerPayload: { path: ['nextBlock'], equals: payload.nextBlock } },
        data: { providerPayload: { ...payload, nextBlock: scan.nextBlock.toString() } },
      });
    } else {
      const emailIds = await prisma.$transaction(async (tx) => {
        const updated = await tx.payment.updateMany({
          where: { id: payment.id, provider: DIRECT_WALLET_PROVIDER, status: payment.status,
            providerPayload: { path: ['nextBlock'], equals: payload.nextBlock } },
              data: { status: PaymentStatus.DISPUTED,
                providerPayload: { ...payload, nextBlock: scan.nextBlock.toString(),
            review: { reason: 'POSSIBLE_AMOUNT_MISMATCH', direction: mismatch.direction,
              transactionHash: mismatch.hash, transferId: mismatch.id,
              observedAmount: observedAmount.toFixed(option.token.decimals), expectedAmount: payment.payAmount!.toFixed(option.token.decimals),
              observedAt: mismatch.blockTime.toISOString() } } },
        });
        if (updated.count !== 1) return [] as string[];
        await tx.auditLog.create({ data: { actorType: 'SERVICE', action: 'DIRECT_WALLET_AMOUNT_REVIEW_REQUIRED',
          resource: 'Payment', resourceId: payment.id,
          details: { orderId, chainId: network.chainId, transactionHash: mismatch.hash,
            observedAmount: observedAmount.toFixed(option.token.decimals), expectedAmount: payment.payAmount!.toFixed(option.token.decimals) } } });
        await queueCustomerNotification(tx, { userId: order.customerId,
          eventKey: `order:${orderId}:wallet-amount-review:${mismatch.id}`,
          type: NotificationType.PAYMENT_REVIEW, title: 'Wallet transfer needs review',
          content: `A confirmed ${option.token.symbol} transfer differs from this order’s exact quote. It may belong to another payment. Do not send again until support reviews it.` });
        const ids = [await queueCustomerEmail(tx, { to: order.customer.email, name: order.customer.name,
          eventKey: `order:${orderId}:wallet-amount-review:${mismatch.id}`,
          subject: 'VORNIX wallet transfer needs review', title: 'Transfer needs review',
          paragraphs: [
            `A confirmed ${option.token.symbol} transfer differs from this order’s exact quote. It may belong to another payment, so it has not been credited to this order.`,
            `Order: ${orderId}. Network: ${network.name}. Observed: ${observedAmount.toFixed(option.token.decimals)} ${option.token.symbol}. Quote: ${payment.payAmount!.toFixed(option.token.decimals)} ${option.token.symbol}. Transaction: ${mismatch.hash}.`,
            'Please do not send another transfer until our team reviews it. Contact support with your order reference.',
          ] })];
        const admins = await tx.user.findMany({ where: { role: { in: ['SUPER_ADMIN', 'ADMIN'] }, emailVerified: { not: null } }, select: { email: true, name: true } });
        for (const admin of admins) ids.push(await queueCustomerEmail(tx, {
          to: admin.email, name: admin.name,
          eventKey: `payment:${payment.id}:amount-review:${mismatch.id}:${admin.email.toLowerCase()}`,
          subject: 'VORNIX wallet amount needs review', title: 'Possible amount mismatch',
          paragraphs: [`Order ${orderId} has a confirmed ${observedAmount.toFixed(option.token.decimals)} ${option.token.symbol} transfer; the quote is ${payment.payAmount!.toFixed(option.token.decimals)} ${option.token.symbol}.`,
            `Network: ${network.name}. Transaction: ${mismatch.hash}.`,
            'This is possible order evidence, not an automatic payment match. No account has been assigned from this transfer.'],
        }));
        return ids;
      }, { isolationLevel: 'ReadCommitted' });
      for (const emailId of emailIds) {
        try { await deliverEmailOutboxMessage(emailId); }
        catch { console.error('[VORNIX] Wallet amount-review email deferred; the outbox worker will retry.'); }
      }
    }
  } else if (awaitingPayment && scan.scannedThroughTime && scan.scannedThroughTime >= payment.expiresAt) {
    await prisma.$transaction(async (tx) => {
      const expired = await tx.payment.updateMany({
        where: { id: payment.id, status: PaymentStatus.PENDING, onchainTransferId: null }, data: { status: PaymentStatus.EXPIRED },
      });
      if (expired.count === 1) await releaseReservation(tx, orderId, 'EXPIRED');
    }, { isolationLevel: 'ReadCommitted' });
  } else if (scan.nextBlock > BigInt(payload.nextBlock)) {
    await prisma.payment.updateMany({
      where: { id: payment.id, provider: DIRECT_WALLET_PROVIDER, status: payment.status, providerPayload: { path: ['nextBlock'], equals: payload.nextBlock } },
      data: { providerPayload: { ...payload, nextBlock: scan.nextBlock.toString() } },
    });
  }
  return currentResult();
}

export async function reconcilePendingDirectWalletCheckouts(limit = 10): Promise<{ checked: number; fulfilled: number; pending: number; errors: number }> {
  const prisma = getPrisma();
  if (!prisma) return { checked: 0, fulfilled: 0, pending: 0, errors: 0 };
  const pendingWhere: Prisma.PaymentWhereInput = {
    provider: DIRECT_WALLET_PROVIDER, status: PaymentStatus.PENDING,
    order: { is: { status: { in: [PrismaOrderStatus.PENDING, PrismaOrderStatus.CANCELLED] } } },
  };
  const expiredWhere: Prisma.PaymentWhereInput = {
    provider: DIRECT_WALLET_PROVIDER, status: PaymentStatus.EXPIRED,
    order: { is: { status: { in: [PrismaOrderStatus.FAILED, PrismaOrderStatus.CANCELLED] } } },
  };
  const [pendingTotal, expiredTotal] = await Promise.all([
    prisma.payment.count({ where: pendingWhere }),
    prisma.payment.count({ where: expiredWhere }),
  ]);
  if (!pendingTotal && !expiredTotal) return { checked: 0, fulfilled: 0, pending: 0, errors: 0 };
  const pendingSize = Math.min(Math.max(1, Math.trunc(limit)), 25, pendingTotal);
  const expiredSize = Math.min(1, expiredTotal);
  const cursor = globalThis as typeof globalThis & {
    __vornixPendingWalletScanOffset?: number;
    __vornixExpiredWalletScanOffset?: number;
  };
  const orderBy = [{ createdAt: 'asc' as const }, { id: 'asc' as const }];
  const selectBatch = async (where: typeof pendingWhere | typeof expiredWhere, total: number, size: number, offset: number) => {
    if (!total || !size) return [];
    const selection = { where, orderBy, select: { orderId: true } };
    const first = await prisma.payment.findMany({ ...selection, skip: offset, take: size });
    return first.length === size ? first : [
      ...first,
      ...await prisma.payment.findMany({ ...selection, take: size - first.length }),
    ];
  };
  const pendingPayments = await selectBatch(pendingWhere, pendingTotal, pendingSize,
    pendingTotal ? (cursor.__vornixPendingWalletScanOffset ?? 0) % pendingTotal : 0);
  const expiredPayments = await selectBatch(expiredWhere, expiredTotal, expiredSize,
    expiredTotal ? (cursor.__vornixExpiredWalletScanOffset ?? 0) % expiredTotal : 0);
  if (pendingTotal) cursor.__vornixPendingWalletScanOffset = ((cursor.__vornixPendingWalletScanOffset ?? 0) + pendingPayments.length) % pendingTotal;
  if (expiredTotal) cursor.__vornixExpiredWalletScanOffset = ((cursor.__vornixExpiredWalletScanOffset ?? 0) + expiredPayments.length) % expiredTotal;
  const payments = [...pendingPayments, ...expiredPayments];
  let fulfilled = 0;
  let pending = 0;
  let errors = 0;
  for (const payment of payments) {
    try { const result = await refreshDirectWalletCheckout(payment.orderId, null); if (result.fulfilled) fulfilled += 1; else pending += 1; }
    catch { errors += 1; }
  }
  return { checked: payments.length, fulfilled, pending, errors };
}

/**
 * Reorg detection: checks all completed payments for blockchain reorganisation.
 * For each COMPLETED payment with a confirmed block hash, re-verifies the block
 * still exists with the same hash on both independent RPCs. If a reorg is detected,
 * the payment is reversed (REVERSED status, MT5 reservation released).
 */
export async function checkCompletedPaymentsForReorg(): Promise<{ checked: number; reversed: number; errors: number }> {
  const prisma = getPrisma();
  if (!prisma) return { checked: 0, reversed: 0, errors: 0 };
  const completedPayments = await prisma.payment.findMany({
    where: {
      provider: DIRECT_WALLET_PROVIDER,
      status: PaymentStatus.COMPLETED,
    },
    select: {
      id: true, orderId: true, providerPayload: true, payCurrency: true, network: true,
    },
    take: 50,
  });
  let checked = 0;
  let reversed = 0;
  let errors = 0;
  for (const payment of completedPayments) {
    checked += 1;
    try {
      const payload = payment.providerPayload as Record<string, unknown> | null;
      if (!payload || typeof payload !== 'object') continue;
      const confirmedBlockHash = typeof payload.confirmedBlockHash === 'string' ? payload.confirmedBlockHash : null;
      const confirmedBlockNumber = typeof payload.confirmedBlockNumber === 'string' ? BigInt(payload.confirmedBlockNumber) : null;
      const chainId = typeof payload.chainId === 'number' ? payload.chainId : null;
      const networkId = typeof payload.networkId === 'string' ? payload.networkId : null;
      if (!confirmedBlockHash || !confirmedBlockNumber || !chainId || !networkId) continue;
      const network = networkConfig(networkId);
      if (!network || network.chainId !== chainId) continue;
      const stillValid = await verifyConfirmedBlock(networkId, confirmedBlockNumber, confirmedBlockHash);
      if (stillValid === null) {
        errors += 1;
        continue;
      }
      if (!stillValid) {
        await reverseDirectWalletPayment(payment.id, payment.orderId, networkId, confirmedBlockHash);
        reversed += 1;
      }
    } catch {
      errors += 1;
    }
  }
  return { checked, reversed, errors };
}

/**
 * Reverses a payment due to blockchain reorganisation.
 * Changes status to REVERSED, releases the MT5 reservation, audits the event,
 * and notifies the customer and administrators.
 */
async function reverseDirectWalletPayment(paymentId: string, orderId: string, networkId: string, confirmedBlockHash: string): Promise<void> {
  const prisma = getPrisma();
  if (!prisma) throw new Error('Database unavailable for payment reversal');
  await prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({
      where: { id: paymentId },
      select: { id: true, status: true, orderId: true, payCurrency: true, providerPayload: true },
    });
    if (!payment || payment.status !== PaymentStatus.COMPLETED) return;
    const order = await tx.order.findUnique({ where: { id: orderId }, select: { id: true, status: true, customerId: true, customer: { select: { email: true, name: true } } } });
    if (!order) return;
    const alreadyIssued = order.status === 'FULFILLED';
    await tx.payment.update({
      where: { id: paymentId },
      data: {
        status: alreadyIssued ? PaymentStatus.DISPUTED : PaymentStatus.REVERSED,
        providerPayload: { ...((payment.providerPayload as Record<string, unknown> | null) ?? {}), reorgDetectedAt: new Date().toISOString(), reorgBlockHash: confirmedBlockHash, reorgReviewRequired: alreadyIssued } as Prisma.InputJsonValue,
      },
    });
    // An account already issued to a trader must never be silently returned to stock.
    if (!alreadyIssued) await releaseReservation(tx, orderId, 'EXPIRED');
    // Audit log
    await tx.auditLog.create({
      data: {
        actorType: 'SERVICE', action: alreadyIssued ? 'FLAG_DIRECT_WALLET_PAYMENT_REORG_REVIEW' : 'REVERSE_DIRECT_WALLET_PAYMENT_REORG', resource: 'Payment', resourceId: paymentId,
        details: { orderId, networkId, confirmedBlockHash, accountAlreadyIssued: alreadyIssued, reason: 'BLOCKCHAIN_REORGANISATION' },
      },
    });
    // Notify customer
    if (order) {
      await queueCustomerNotification(tx, {
        userId: order.customerId,
        eventKey: `order:${orderId}:payment-reversed-reorg`,
        type: NotificationType.PAYMENT_REVIEW,
        title: alreadyIssued ? 'Payment needs administrator review' : 'Payment reversed due to blockchain reorganisation',
        content: alreadyIssued
          ? 'A chain reorganisation affected a payment after your account was issued. Your account remains unchanged while an administrator reviews the payment.'
          : 'A confirmed payment on your order was reversed due to a blockchain reorganisation. No account was assigned. Please start a new checkout.',
      });
      await queueCustomerEmail(tx, {
        to: order.customer.email, name: order.customer.name,
        eventKey: `order:${orderId}:payment-reversed-reorg`,
        subject: alreadyIssued ? 'VORNIX payment needs administrator review' : 'VORNIX payment reversed due to reorganisation',
        title: alreadyIssued ? 'Payment needs review' : 'Payment reversed',
        paragraphs: [
          alreadyIssued
            ? 'A chain reorganisation affected the payment after the account was issued. The account has not been automatically changed; an administrator will review the payment.'
            : 'A confirmed payment on your order has been reversed due to a blockchain reorganisation.',
          `Order: ${orderId}. Network: ${networkId}. Transaction: ${confirmedBlockHash}.`,
          alreadyIssued ? 'Please wait for the operations team to contact you.' : 'No account was assigned from this payment. The account reservation has been released. Please start a new checkout.',
        ],
      });
    }
    // Notify administrators
    const admins = await tx.user.findMany({ where: { role: { in: ['SUPER_ADMIN', 'ADMIN'] }, emailVerified: { not: null } }, select: { email: true, name: true } });
    for (const admin of admins) {
      await queueCustomerEmail(tx, {
        to: admin.email, name: admin.name,
        eventKey: `payment:${paymentId}:reversed-reorg:${admin.email.toLowerCase()}`,
        subject: alreadyIssued ? 'VORNIX payment needs administrator review' : 'VORNIX payment reversed due to reorganisation',
        title: alreadyIssued ? 'Payment needs review' : 'Payment reversed',
        paragraphs: [`Order ${orderId} had a confirmed payment affected by a blockchain reorganisation on network ${networkId}. Transaction hash: ${confirmedBlockHash}.`, alreadyIssued ? 'The trader account remains active and must be reviewed manually.' : 'No account was assigned. The reservation has been released.'],
      });
    }
  }, { isolationLevel: 'ReadCommitted' });
}

if (shouldStartDirectWalletWorker() && getDirectWalletAddress()) {
  startDirectWalletWorker(reconcilePendingDirectWalletCheckouts);
}
