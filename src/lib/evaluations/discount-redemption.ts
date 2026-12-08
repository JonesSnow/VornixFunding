import { Prisma, type ProductCategory } from '@prisma/client';
import type { Prisma as PrismaTypes } from '@prisma/client';
import { calculateDiscount, normalizeDiscountCode } from '@/lib/discounts/rules';

export type ReservedDiscount = {
  codeId: string;
  codeValue: string;
  baseAmount: string;
  discountAmount: string;
  finalAmount: string;
};

/**
 * Claim one use while holding a row lock on the code. The caller must create
 * the order and redemption in this same transaction so a failure releases the
 * use count automatically.
 */
export async function reserveDiscountRedemption(
  tx: PrismaTypes.TransactionClient,
  input: {
    codeInput: unknown;
    customerId: string;
    productCategory: ProductCategory;
    currency: string;
    baseAmount: string | number;
    now?: Date;
  },
): Promise<ReservedDiscount | null> {
  if (input.codeInput === undefined || input.codeInput === null || input.codeInput === '') return null;
  const normalized = normalizeDiscountCode(input.codeInput);
  if (!normalized) throw new Error('DISCOUNT_UNAVAILABLE');

  const initial = await tx.discountCode.findUnique({ where: { code: normalized }, select: { id: true } });
  if (!initial) throw new Error('DISCOUNT_UNAVAILABLE');

  await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "DiscountCode" WHERE "id" = ${initial.id} FOR UPDATE`);
  const code = await tx.discountCode.findUnique({ where: { id: initial.id } });
  if (!code) throw new Error('DISCOUNT_UNAVAILABLE');

  const now = input.now ?? new Date();
  if (!code.isActive || code.archivedAt || (code.startsAt && code.startsAt > now) || (code.expiresAt && code.expiresAt <= now) ||
      (code.productCategory && code.productCategory !== input.productCategory) ||
      (code.kind === 'FIXED' && input.currency.toUpperCase() !== 'USD') ||
      (code.maxRedemptions !== null && code.redeemedCount >= code.maxRedemptions)) {
    throw new Error('DISCOUNT_UNAVAILABLE');
  }

  const customerUseCount = await tx.discountRedemption.count({
    where: { codeId: code.id, customerId: input.customerId },
  });
  if (customerUseCount >= code.maxRedemptionsPerCustomer) throw new Error('DISCOUNT_UNAVAILABLE');

  const calculation = calculateDiscount({
    kind: code.kind,
    value: code.value.toString(),
    baseAmount: input.baseAmount,
  });

  const claimed = await tx.discountCode.updateMany({
    where: { id: code.id, isActive: true, redeemedCount: code.redeemedCount },
    data: { redeemedCount: { increment: 1 } },
  });
  if (claimed.count !== 1) throw new Error('DISCOUNT_UNAVAILABLE');

  return {
    codeId: code.id,
    codeValue: code.code,
    ...calculation,
  };
}
