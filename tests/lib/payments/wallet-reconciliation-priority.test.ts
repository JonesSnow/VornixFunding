import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  count: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  getPrisma: () => ({ payment: { count: mocks.count, findMany: mocks.findMany }, order: { findFirst: mocks.findFirst } }),
}));
vi.mock('@/lib/payments/wallet-chain', () => ({ getDirectWalletAddress: () => null }));
vi.mock('@/lib/payments/purchase', () => ({
  DIRECT_WALLET_PROVIDER: 'DIRECT_WALLET',
  CheckoutError: class CheckoutError extends Error {},
}));

import { reconcilePendingDirectWalletCheckouts } from '@/lib/payments/direct-wallet';

beforeEach(() => {
  vi.clearAllMocks();
  const cursor = globalThis as typeof globalThis & {
    __vornixPendingWalletScanOffset?: number;
    __vornixExpiredWalletScanOffset?: number;
  };
  delete cursor.__vornixPendingWalletScanOffset;
  delete cursor.__vornixExpiredWalletScanOffset;
  mocks.count.mockImplementation(async ({ where }) => where.status === 'PENDING' ? 1 : where.status === 'EXPIRED' ? 4 : 5);
  mocks.findMany.mockImplementation(async ({ where, skip = 0, take }) => {
    const active = [{ orderId: 'new-customer-order' }];
    const expired = ['old-order-1', 'old-order-2', 'old-order-3', 'old-order-4'].map((orderId) => ({ orderId }));
    const rows = where.status === 'PENDING' ? active : where.status === 'EXPIRED' ? expired : [...expired, ...active];
    return rows.slice(skip, skip + take);
  });
  // A missing order makes each selected check fail safely while retaining the attempt order.
  mocks.findFirst.mockResolvedValue(null);
});

describe('direct-wallet reconciliation priority', () => {
  it('checks a new pending customer payment before old expired quotes, while still reviewing one old quote', async () => {
    const result = await reconcilePendingDirectWalletCheckouts(1);
    const attempts = mocks.findFirst.mock.calls.map(([query]) => query.where.id);

    expect(attempts).toEqual(['new-customer-order', expect.stringMatching(/^old-order-/)]);
    expect(result).toMatchObject({ checked: 2, errors: 2 });
  });

  it('reserves active capacity and rotates late reviews when both queues are full', async () => {
    const active = [1, 2, 3, 4].map((number) => ({ orderId: `new-order-${number}` }));
    const expired = [1, 2, 3, 4].map((number) => ({ orderId: `old-order-${number}` }));
    mocks.count.mockResolvedValue(4);
    mocks.findMany.mockImplementation(async ({ where, skip = 0, take }) =>
      (where.status === 'PENDING' ? active : expired).slice(skip, skip + take));

    expect(await reconcilePendingDirectWalletCheckouts(3)).toMatchObject({ checked: 4 });
    expect(mocks.findFirst.mock.calls.map(([query]) => query.where.id))
      .toEqual(['new-order-1', 'new-order-2', 'new-order-3', 'old-order-1']);

    mocks.findFirst.mockClear();
    expect(await reconcilePendingDirectWalletCheckouts(3)).toMatchObject({ checked: 4 });
    expect(mocks.findFirst.mock.calls.map(([query]) => query.where.id))
      .toEqual(['new-order-4', 'new-order-1', 'new-order-2', 'old-order-2']);
  });
});
