import { NextRequest, NextResponse } from 'next/server';
import { UserRole } from '@/types';
import { getPrisma, getUserIdFromSession, getUserRoleFromSession } from '@/lib/prisma';
import { CheckoutError, getCustomerCheckoutInstructions } from '@/lib/payments/purchase';
import { createDirectWalletCheckout } from '@/lib/payments/direct-wallet';
import { createComplimentaryOrder } from '@/lib/payments/promo-order';
import { getDirectWalletAddress } from '@/lib/payments/wallet-chain';
import { allEnabledOptions } from '@/lib/payments/crypto-options';
import { consumeRateLimit } from '@/lib/auth/rate-limit';
import { saleAvailableCount } from '@/lib/payments/sale-availability';
import { getReturnOffer } from '@/lib/evaluations/return-offer';

function checkoutErrorResponse(error: unknown) {
  if (error instanceof CheckoutError) {
    const status = error.code === 'DATABASE_UNAVAILABLE' ? 503
      : error.code === 'ORDER_NOT_FOUND' ? 404
        : error.code === 'PAYMENT_NOT_READY' ? 202
          : error.code === 'PAYMENT_BELOW_MINIMUM' ? 422
            : error.code === 'CHECKOUT_UNAVAILABLE' ? 503 : 400;
    return NextResponse.json({ error: error.message, code: error.code }, { status });
  }
  return NextResponse.json({ error: 'Checkout could not be completed. Refresh and try again.' }, { status: 503 });
}

export async function GET(request: NextRequest) {
  const userId = await getUserIdFromSession(request);
  if (!userId) return NextResponse.json({ error: 'Sign in to continue to checkout.' }, { status: 401 });
  if (await getUserRoleFromSession(request) !== UserRole.CUSTOMER) return NextResponse.json({ error: 'Customer access is required.' }, { status: 403 });
  const orderId = request.nextUrl.searchParams.get('orderId');
  if (orderId) {
    const checkout = await getCustomerCheckoutInstructions(orderId, userId);
    return checkout
      ? NextResponse.json({ checkout })
      : NextResponse.json({ error: 'This order has no payment instructions or does not belong to your account.' }, { status: 404 });
  }
  const productId = request.nextUrl.searchParams.get('productId');
  const resetEvaluationId = request.nextUrl.searchParams.get('resetEvaluationId');
  if (!productId || productId.length > 80) return NextResponse.json({ error: 'Choose an account offer first.' }, { status: 400 });
  if (resetEvaluationId && resetEvaluationId.length > 80) return NextResponse.json({ error: 'The return offer is invalid.' }, { status: 400 });
  const prisma = getPrisma();
  if (!prisma) return NextResponse.json({ error: 'The local database is unavailable.' }, { status: 503 });

  try {
    const product = await prisma.product.findFirst({
      where: { id: productId, isPublished: true, archivedAt: null },
      select: {
        id: true, name: true, category: true, size: true, currency: true, price: true,
        profitTarget: true, dailyDrawdown: true, maxLoss: true, terms: true,
        stages: { orderBy: { stage: 'asc' }, select: { id: true, name: true, stage: true, target: true, maxLoss: true, dailyLoss: true, overallLoss: true, overallLossType: true, tradingDays: true } },
      },
    });
    if (!product || product.currency.toUpperCase() !== 'USD') return NextResponse.json({ error: 'This offer is not available for crypto checkout.' }, { status: 404 });
    const returnOffer = resetEvaluationId ? await getReturnOffer(prisma, userId, resetEvaluationId, product.id) : null;
    if (resetEvaluationId && !returnOffer) return NextResponse.json({ error: 'This return offer is unavailable or expired.' }, { status: 404 });
    const stockCount = await saleAvailableCount(prisma, {
      category: product.category,
      size: product.size,
      currency: product.currency,
    });
    const configured = Boolean(getDirectWalletAddress());
    const currencies = configured ? allEnabledOptions().map((option) => option.code) : [];
    const { terms, ...publicProduct } = product;
    const overallLossType = terms && typeof terms === 'object' && !Array.isArray(terms)
      && terms.overallLossType === 'TRAILING' ? 'TRAILING' : 'STATIC';
    return NextResponse.json({
      product: {
        ...publicProduct,
        overallLossType,
        price: Number(product.price),
        profitTarget: product.profitTarget === null ? null : Number(product.profitTarget),
        dailyDrawdown: Number(product.dailyDrawdown),
        maxLoss: Number(product.maxLoss),
        stages: product.stages.map((stage) => ({ ...stage, target: Number(stage.target), dailyLoss: Number(stage.dailyLoss), overallLoss: Number(stage.overallLoss) })),
      },
      returnOffer: returnOffer ? {
        evaluationId: returnOffer.evaluationId,
        percent: returnOffer.percent,
        baseAmount: Number(returnOffer.baseAmount),
        amount: Number(returnOffer.amount),
        expiresAt: returnOffer.expiresAt.toISOString(),
        existingOrderId: returnOffer.existingOrder?.id ?? null,
        existingOrderStatus: returnOffer.existingOrder?.status ?? null,
        newEvaluationId: returnOffer.existingOrder?.evaluation?.id ?? null,
      } : null,
      stockCount,
      cryptoEnabled: configured && currencies.length > 0,
      providerConfigured: configured,
      providerAvailable: null,
      currencies,
      paymentMode: configured ? 'live' : 'disabled',
      paymentMethod: 'direct-wallet',
    });
  } catch {
    return NextResponse.json({ error: 'The selected offer could not be loaded. Try again shortly.' }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  const userId = await getUserIdFromSession(request);
  if (!userId) return NextResponse.json({ error: 'Sign in to continue to checkout.' }, { status: 401 });
  if (await getUserRoleFromSession(request) !== UserRole.CUSTOMER) return NextResponse.json({ error: 'Customer access is required.' }, { status: 403 });
  let body: Record<string, unknown>;
  try {
    const text = await request.text();
    if (text.length > 8_000) return NextResponse.json({ error: 'Checkout request is too large.' }, { status: 413 });
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return NextResponse.json({ error: 'Checkout details are invalid.' }, { status: 400 });
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Checkout details must be valid JSON.' }, { status: 400 });
  }
  const complimentary = body.paymentMethod === 'PROMO_CODE';
  if (typeof body.productId !== 'string' || typeof body.idempotencyKey !== 'string' ||
      (complimentary ? typeof body.discountCode !== 'string' || body.resetEvaluationId !== undefined
        : typeof body.payCurrency !== 'string' || (body.senderAddress !== undefined && typeof body.senderAddress !== 'string')) ||
      (body.discountCode !== undefined && typeof body.discountCode !== 'string') ||
      (body.resetEvaluationId !== undefined && (typeof body.resetEvaluationId !== 'string' || body.resetEvaluationId.length > 80))) {
    return NextResponse.json({ error: 'Choose an offer and USDC network.' }, { status: 400 });
  }
  const limit = await consumeRateLimit({ scope: 'crypto-checkout', identity: userId, limit: 5, windowMs: 10 * 60 * 1000 });
  if (limit.status === 'limited') return NextResponse.json({ error: 'Too many checkout attempts. Wait a few minutes and try again.' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } });
  if (limit.status === 'unavailable') return NextResponse.json({ error: 'Checkout is temporarily unavailable. Try again shortly.' }, { status: 503 });
  try {
    if (complimentary) {
      const order = await createComplimentaryOrder({
        customerId: userId,
        productId: body.productId,
        discountCode: body.discountCode as string,
        idempotencyKey: body.idempotencyKey,
      });
      return NextResponse.json({ complimentaryOrder: order }, { status: 201 });
    }
    const checkout = await createDirectWalletCheckout({
      customerId: userId,
      productId: body.productId,
      resetEvaluationId: body.resetEvaluationId as string | undefined,
      payCurrency: body.payCurrency as string,
      senderAddress: body.senderAddress as string | undefined,
      discountCode: body.discountCode,
      idempotencyKey: body.idempotencyKey,
    });
    return NextResponse.json({ checkout }, { status: 201 });
  } catch (error) {
    return checkoutErrorResponse(error);
  }
}
