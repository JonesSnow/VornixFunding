import { Prisma } from '@prisma/client';

export function quoteStablecoinAmount(amount: Prisma.Decimal): string {
  if (!amount.isFinite() || amount.lessThanOrEqualTo(0)) throw new Error('Payment amount must be positive.');
  return amount.toFixed(2);
}
