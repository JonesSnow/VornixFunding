import { describe, expect, it, vi } from 'vitest';
import { findCheckoutEligibleAccounts } from '@/lib/accounts/sale-eligibility';

describe('checkout-eligible demo inventory', () => {
  it('uses the one-time verified balance for idle stock and applies the reservation safety filters', async () => {
    const now = new Date('2026-11-16T12:00:00.000Z');
    const verifiedAt = new Date('2026-11-15T12:00:00.000Z');
    const findMany = vi.fn().mockResolvedValue([
      { id: 'exact-5k', category: 'BEGINNER', size: 'K5', lastVerifiedAt: verifiedAt, accountSnapshots: [{ timestamp: verifiedAt, balance: 5_000 }] },
      { id: 'within-cent', category: 'BEGINNER', size: 'K5', lastVerifiedAt: verifiedAt, accountSnapshots: [{ timestamp: verifiedAt, balance: 4_999.995 }] },
      { id: 'off-by-cent', category: 'BEGINNER', size: 'K5', lastVerifiedAt: verifiedAt, accountSnapshots: [{ timestamp: verifiedAt, balance: 4_999.99 }] },
      { id: 'not-verified', category: 'BEGINNER', size: 'K5', lastVerifiedAt: null, accountSnapshots: [{ timestamp: verifiedAt, balance: 5_000 }] },
      { id: 'no-snapshot', category: 'BEGINNER', size: 'K5', lastVerifiedAt: verifiedAt, accountSnapshots: [] },
      { id: 'stale-check', category: 'BEGINNER', size: 'K5', lastVerifiedAt: new Date('2026-11-13T12:00:00.000Z'), accountSnapshots: [{ timestamp: verifiedAt, balance: 5_000 }] },
    ]);
    const client = { mT5Account: { findMany } } as never;

    const result = await findCheckoutEligibleAccounts(client, { category: 'BEGINNER' }, now);

    expect(result.map((account) => account.id)).toEqual(['exact-5k', 'within-cent']);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        status: 'AVAILABLE',
        customerId: null,
        accountMode: 'DEMO',
        evaluations: { none: { status: { notIn: ['FAILED', 'COMPLETED', 'CANCELLED'] } } },
        lastVerifiedAt: { gte: new Date('2026-11-14T12:00:00.000Z'), lte: now },
        currency: 'USD',
        category: 'BEGINNER',
        positions: { none: { isOpen: true } },
        OR: [{ resetConfirmedAt: { not: null } }, { deals: { none: { type: { notIn: expect.any(Array) } } } }],
        accountSnapshots: { some: {} },
      }),
      select: {
        id: true,
        category: true,
        size: true,
        lastVerifiedAt: true,
        resetConfirmedAt: true,
        deals: { where: { type: { notIn: expect.any(Array) } }, orderBy: { occurredAt: 'desc' }, take: 1, select: { occurredAt: true } },
        accountSnapshots: { orderBy: { timestamp: 'desc' }, take: 1, select: { timestamp: true, balance: true } },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    }));
  });
});
