import Decimal from 'decimal.js';

export const DISCOUNT_CATEGORIES = ['BEGINNER', 'PRO', 'EXPERT', 'DIRECT_FUNDED'] as const;
export type DiscountCategory = typeof DISCOUNT_CATEGORIES[number];
export type DiscountKind = 'PERCENTAGE' | 'FIXED';
type DecimalInput = string | number;

export type DiscountCodeTerms = {
  code: string;
  kind: DiscountKind;
  value: string;
  maxRedemptions: number | null;
  maxRedemptionsPerCustomer: number;
  productCategory: DiscountCategory | null;
  startsAt: Date | null;
  expiresAt: Date | null;
};

export type DiscountCalculation = {
  baseAmount: string;
  discountAmount: string;
  finalAmount: string;
};

export function normalizeDiscountCode(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toUpperCase();
  return /^[A-Z0-9_-]{3,32}$/.test(normalized) ? normalized : null;
}

function decimalValue(value: DecimalInput, field: string): Decimal {
  try {
    const decimal = new Decimal(value);
    if (!decimal.isFinite()) throw new Error();
    return decimal;
  } catch {
    throw new Error(`${field} must be a finite decimal amount`);
  }
}

export function calculateDiscount(input: {
  kind: DiscountKind;
  value: DecimalInput;
  baseAmount: DecimalInput;
}): DiscountCalculation {
  const base = decimalValue(input.baseAmount, 'Base amount').toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const value = decimalValue(input.value, 'Discount value');
  if (base.isNegative()) throw new Error('Base amount cannot be negative');
  if (value.lessThanOrEqualTo(0) || value.decimalPlaces() > 2) throw new Error('Discount value must be positive and have at most two decimal places');

  let discount: Decimal;
  if (input.kind === 'PERCENTAGE') {
    if (value.greaterThan(100)) throw new Error('Percentage discounts cannot exceed 100%');
    discount = base.mul(value).div(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  } else if (input.kind === 'FIXED') {
    discount = value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  } else {
    throw new Error('Discount type is invalid');
  }

  if (discount.greaterThan(base)) discount = base;
  const final = base.minus(discount);
  return {
    baseAmount: base.toFixed(2),
    discountAmount: discount.toFixed(2),
    finalAmount: final.toFixed(2),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function positiveInteger(value: unknown, fallback: number | null): number | null | undefined {
  if (value === undefined) return fallback;
  if (value === null && fallback === null) return null;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) return undefined;
  return value;
}

function optionalDate(value: unknown): Date | null | undefined {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export function validateDiscountCodeInput(input: unknown):
  | { valid: true; data: DiscountCodeTerms }
  | { valid: false; error: string } {
  if (!isRecord(input)) return { valid: false, error: 'Discount details must be an object' };

  const code = normalizeDiscountCode(input.code);
  if (!code) return { valid: false, error: 'Code must be 3–32 letters, numbers, underscores, or hyphens' };
  if (input.kind !== 'PERCENTAGE' && input.kind !== 'FIXED') return { valid: false, error: 'Choose a percentage or fixed-amount discount' };

  let value: Decimal;
  try {
    if (typeof input.value !== 'number' && typeof input.value !== 'string') throw new Error();
    value = decimalValue(input.value, 'Discount value');
  } catch {
    return { valid: false, error: 'Discount value must be a positive number' };
  }
  if (value.lessThanOrEqualTo(0) || value.decimalPlaces() > 2) return { valid: false, error: 'Discount value must be positive and use at most two decimal places' };
  if (input.kind === 'PERCENTAGE' && value.greaterThan(100)) return { valid: false, error: 'Percentage discounts cannot exceed 100%' };

  const maxRedemptions = positiveInteger(input.maxRedemptions, null);
  const maxRedemptionsPerCustomer = positiveInteger(input.maxRedemptionsPerCustomer, 1);
  if (maxRedemptions === undefined || maxRedemptionsPerCustomer === undefined || typeof maxRedemptionsPerCustomer !== 'number') {
    return { valid: false, error: 'Redemption limits must be positive whole numbers' };
  }

  const category = input.productCategory === undefined || input.productCategory === null || input.productCategory === ''
    ? null
    : input.productCategory;
  if (category !== null && !DISCOUNT_CATEGORIES.includes(category as DiscountCategory)) {
    return { valid: false, error: 'Choose a supported program category' };
  }

  const startsAt = optionalDate(input.startsAt);
  const expiresAt = optionalDate(input.expiresAt);
  if (startsAt === undefined || expiresAt === undefined) return { valid: false, error: 'Enter valid start and expiry dates' };
  if (startsAt && expiresAt && expiresAt <= startsAt) return { valid: false, error: 'Expiry must be after the start date' };

  return {
    valid: true,
    data: {
      code,
      kind: input.kind,
      value: value.toFixed(2),
      maxRedemptions,
      maxRedemptionsPerCustomer,
      productCategory: category as DiscountCategory | null,
      startsAt,
      expiresAt,
    },
  };
}
