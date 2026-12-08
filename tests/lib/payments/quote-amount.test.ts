import { describe, expect, it } from 'vitest';
import { Prisma } from '@prisma/client';
import { quoteStablecoinAmount } from '@/lib/payments/quote-amount';

describe('stablecoin checkout quotes', () => {
  it('shows the USD fee as an exact two-decimal transfer amount', () => {
    expect(quoteStablecoinAmount(new Prisma.Decimal('7.00'))).toBe('7.00');
  });

  it('rejects a non-positive fee', () => {
    expect(() => quoteStablecoinAmount(new Prisma.Decimal('0.00'))).toThrow('positive');
  });
});
