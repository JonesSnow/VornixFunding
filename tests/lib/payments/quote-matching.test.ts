import { describe, expect, it } from 'vitest';
import { isUniquePaymentCandidate } from '@/lib/payments/quote-matching';

describe('shared-wallet quote matching', () => {
  it('only auto-matches when exactly one open quote can claim the transfer', () => {
    expect(isUniquePaymentCandidate([{ id: 'payment-1' }], 'payment-1')).toBe(true);
    expect(isUniquePaymentCandidate([{ id: 'payment-1' }, { id: 'payment-2' }], 'payment-1')).toBe(false);
    expect(isUniquePaymentCandidate([], 'payment-1')).toBe(false);
  });
});
