import { describe, expect, it } from 'vitest';
import { buildWalletMismatchReview, mergeWalletReviewPayload } from '@/lib/payments/review-evidence';

const firstHash = `0x${'a'.repeat(64)}`;
const secondHash = `0x${'b'.repeat(64)}`;

describe('wallet mismatch review evidence recovery', () => {
  it('rebuilds review details from immutable audit rows without treating them as paid', () => {
    const audits = [
      { createdAt: new Date('2026-11-27T21:08:37.139Z'), details: { expectedAmount: '0.350000000000000000', observedAmount: '7.000000000000000000', transactionHash: firstHash } },
      { createdAt: new Date('2026-11-27T21:09:00.818Z'), details: { expectedAmount: '0.070000000000000000', observedAmount: '7.000000000000000000', transactionHash: firstHash } },
      { createdAt: new Date('2026-11-27T21:18:50.607Z'), details: { expectedAmount: '0.350000000000000000', observedAmount: '7.000000000000000000', transactionHash: secondHash } },
      { createdAt: new Date('2026-11-27T21:19:12.528Z'), details: { expectedAmount: '0.070000000000000000', observedAmount: '7.000000000000000000', transactionHash: secondHash } },
    ];

    const review = buildWalletMismatchReview(audits, '0.35');

    expect(review).toEqual({
      reason: 'POSSIBLE_AMOUNT_MISMATCH',
      transactionHash: firstHash,
      transactionHashes: [firstHash, secondHash],
      observedAmount: '7.000000000000000000',
      expectedAmount: '0.35',
      recordedAt: '2026-11-27T21:08:37.139Z',
      lastRecordedAt: '2026-11-27T21:18:50.607Z',
    });
  });

  it('ignores malformed hashes and audit rows for a different quote', () => {
    expect(buildWalletMismatchReview([
      { createdAt: new Date(), details: { expectedAmount: '0.07', observedAmount: '7', transactionHash: secondHash } },
      { createdAt: new Date(), details: { expectedAmount: '0.35', observedAmount: '7', transactionHash: 'broken' } },
    ], '0.35')).toBeNull();
  });

  it('keeps chain configuration when putting recovered evidence back on a payment', () => {
    const review = buildWalletMismatchReview([
      { createdAt: new Date('2026-11-27T21:08:37.139Z'), details: { expectedAmount: '0.35', observedAmount: '7', transactionHash: firstHash } },
    ], '0.35');
    expect(mergeWalletReviewPayload({ chainId: 56, nextBlock: '100' }, review!)).toEqual({
      chainId: 56, nextBlock: '100', review,
    });
  });
});
