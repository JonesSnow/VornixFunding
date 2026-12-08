import { NextRequest, NextResponse } from 'next/server';
import { getPrisma, getUserIdFromSession, getUserRoleFromSession } from '@/lib/prisma';
import { UserRole } from '@/types';
import { calculateDiscount, normalizeDiscountCode } from '@/lib/discounts/rules';
import { consumeRateLimit } from '@/lib/auth/rate-limit';

export async function POST(request: NextRequest) {
  const userId = await getUserIdFromSession(request);
  if (!userId) return NextResponse.json({ error: 'Sign in to check a discount.' }, { status: 401 });
  if (await getUserRoleFromSession(request) !== UserRole.CUSTOMER) return NextResponse.json({ error: 'Customer access is required.' }, { status: 403 });
  let body: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (raw.length > 2_000) return NextResponse.json({ error: 'Discount request is too large.' }, { status: 413 });
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return NextResponse.json({ error: 'Enter a valid discount code.' }, { status: 400 });
    body = parsed as Record<string, unknown>;
  } catch { return NextResponse.json({ error: 'Enter a valid discount code.' }, { status: 400 }); }
  const productId = typeof body.productId === 'string' ? body.productId : '';
  const code = normalizeDiscountCode(body.code);
  if (!productId || productId.length > 80 || !code) return NextResponse.json({ error: 'Enter a valid discount code.' }, { status: 400 });
  const limit = await consumeRateLimit({ scope: 'crypto-discount', identity: userId, limit: 12, windowMs: 10 * 60 * 1000 });
  if (limit.status === 'limited') return NextResponse.json({ error: 'Too many code checks. Wait a few minutes and try again.' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } });
  if (limit.status === 'unavailable') return NextResponse.json({ error: 'Discount checking is temporarily unavailable.' }, { status: 503 });
  const prisma = getPrisma();
  if (!prisma) return NextResponse.json({ error: 'The local database is unavailable.' }, { status: 503 });
  try {
    const product = await prisma.product.findFirst({ where: { id: productId, isPublished: true, archivedAt: null }, select: { category: true, currency: true, price: true } });
    const discount = await prisma.discountCode.findUnique({ where: { code } });
    const now = new Date();
    if (!product || !discount || product.currency.toUpperCase() !== 'USD' || !discount.isActive || discount.archivedAt ||
        (discount.startsAt && discount.startsAt > now) || (discount.expiresAt && discount.expiresAt <= now) ||
        (discount.productCategory && discount.productCategory !== product.category) ||
        (discount.kind === 'FIXED' && product.currency.toUpperCase() !== 'USD') ||
        (discount.maxRedemptions !== null && discount.redeemedCount >= discount.maxRedemptions)) {
      return NextResponse.json({ error: 'This discount code is not available for the selected offer.' }, { status: 409 });
    }
    const useCount = await prisma.discountRedemption.count({ where: { codeId: discount.id, customerId: userId } });
    if (useCount >= discount.maxRedemptionsPerCustomer) return NextResponse.json({ error: 'This discount code has already been used for your account.' }, { status: 409 });
    const calculation = calculateDiscount({ kind: discount.kind, value: discount.value.toString(), baseAmount: product.price.toString() });
    return NextResponse.json({ valid: true, code: discount.code, currency: product.currency, ...calculation });
  } catch {
    return NextResponse.json({ error: 'Discount could not be checked. Try again shortly.' }, { status: 503 });
  }
}
