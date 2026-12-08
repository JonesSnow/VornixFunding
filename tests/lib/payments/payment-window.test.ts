import { describe, expect, it } from 'vitest';
import { getDirectWalletPaymentExpiry } from '@/lib/payments/payment-window';

describe('direct wallet checkout window', () => {
  it('keeps the payment request open for two hours', () => {
    const createdAt = new Date('2026-11-28T10:00:00.000Z');
    expect(getDirectWalletPaymentExpiry(createdAt)).toEqual(new Date('2026-11-28T12:00:00.000Z'));
  });
});
