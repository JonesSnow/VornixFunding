import { describe, expect, it } from 'vitest';
import { calculateDiscount, normalizeDiscountCode, validateDiscountCodeInput } from '@/lib/discounts/rules';

describe('discount-code rules', () => {
  it('normalizes codes and rejects malformed codes', () => {
    expect(normalizeDiscountCode('  summer_20  ')).toBe('SUMMER_20');
    expect(normalizeDiscountCode('ab')).toBeNull();
    expect(normalizeDiscountCode('SPRING 20')).toBeNull();
    expect(normalizeDiscountCode(null)).toBeNull();
  });

  it('calculates a percentage discount in cents and records the matching final amount', () => {
    expect(calculateDiscount({ kind: 'PERCENTAGE', value: '12.5', baseAmount: '7.00' })).toEqual({
      baseAmount: '7.00',
      discountAmount: '0.88',
      finalAmount: '6.12',
    });
  });

  it.each([30, 50, 60, 100])('applies an admin-created %i%% offer to the exact checkout total', (percent) => {
    const result = calculateDiscount({ kind: 'PERCENTAGE', value: String(percent), baseAmount: '40.00' });
    expect(result.finalAmount).toBe((40 * (100 - percent) / 100).toFixed(2));
    expect(Number(result.discountAmount) + Number(result.finalAmount)).toBe(40);
  });

  it('caps a fixed discount at the fee instead of creating a negative order', () => {
    expect(calculateDiscount({ kind: 'FIXED', value: '20.00', baseAmount: '7.00' })).toEqual({
      baseAmount: '7.00',
      discountAmount: '7.00',
      finalAmount: '0.00',
    });
  });

  it('rejects non-positive values and invalid percentage rates', () => {
    expect(() => calculateDiscount({ kind: 'FIXED', value: '0', baseAmount: '7.00' })).toThrow();
    expect(() => calculateDiscount({ kind: 'PERCENTAGE', value: '100.01', baseAmount: '7.00' })).toThrow();
    expect(() => calculateDiscount({ kind: 'PERCENTAGE', value: '10', baseAmount: '-1' })).toThrow();
  });

  it('validates persisted terms and defaults customer use to one', () => {
    expect(validateDiscountCodeInput({ code: ' welcome-10 ', kind: 'PERCENTAGE', value: 10 })).toEqual({
      valid: true,
      data: {
        code: 'WELCOME-10',
        kind: 'PERCENTAGE',
        value: '10.00',
        maxRedemptions: null,
        maxRedemptionsPerCustomer: 1,
        productCategory: null,
        startsAt: null,
        expiresAt: null,
      },
    });
  });

  it('rejects limits and date windows that cannot be enforced', () => {
    expect(validateDiscountCodeInput({ code: 'WELCOME-10', kind: 'PERCENTAGE', value: 10, maxRedemptions: 0 }).valid).toBe(false);
    expect(validateDiscountCodeInput({
      code: 'WELCOME-10',
      kind: 'FIXED',
      value: 5,
      startsAt: '2026-12-02T00:00:00.000Z',
      expiresAt: '2026-12-01T00:00:00.000Z',
    }).valid).toBe(false);
  });
});
