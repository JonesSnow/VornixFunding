import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  getPrisma: vi.fn(),
  getUserIdFromSession: vi.fn(),
  getUserRoleFromSession: vi.fn(),
  getDirectWalletAddress: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  getPrisma: mocks.getPrisma,
  getUserIdFromSession: mocks.getUserIdFromSession,
  getUserRoleFromSession: mocks.getUserRoleFromSession,
}));
vi.mock('@/lib/payments/wallet-chain', () => ({
  getDirectWalletAddress: mocks.getDirectWalletAddress,
}));

import { GET } from '@/app/api/customer/checkout/route';
import { UserRole } from '@/types';

const verifiedAt = new Date(Date.now() - 5_000);
const initialSnapshotTimestamp = new Date(Date.now() - 120_000);
const product = {
  id: 'beginner-5k', name: 'Beginner $5K', category: 'BEGINNER', size: 'K5', currency: 'USD', price: 12,
  profitTarget: 8, dailyDrawdown: 5, maxLoss: 10, stages: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getUserIdFromSession.mockResolvedValue('customer-1');
  mocks.getUserRoleFromSession.mockResolvedValue(UserRole.CUSTOMER);
  mocks.getDirectWalletAddress.mockReturnValue(null);
});

describe('customer checkout readiness', () => {
  it('counts initially verified exact-balance idle stock without requiring a fresh monitoring heartbeat', async () => {
    const findMany = vi.fn().mockResolvedValue([
      { id: 'exact-5k', category: 'BEGINNER', size: 'K5', lastVerifiedAt: verifiedAt, accountSnapshots: [{ timestamp: initialSnapshotTimestamp, balance: 5_000 }] },
      { id: 'off-by-cent', category: 'BEGINNER', size: 'K5', lastVerifiedAt: verifiedAt, accountSnapshots: [{ timestamp: initialSnapshotTimestamp, balance: 4_999.99 }] },
      { id: 'not-initially-verified', category: 'BEGINNER', size: 'K5', lastVerifiedAt: null, accountSnapshots: [{ timestamp: initialSnapshotTimestamp, balance: 5_000 }] },
      { id: 'no-snapshot', category: 'BEGINNER', size: 'K5', lastVerifiedAt: verifiedAt, accountSnapshots: [] },
    ]);
    mocks.getPrisma.mockReturnValue({ product: { findFirst: vi.fn().mockResolvedValue(product) }, mT5Account: { findMany }, order: { count: vi.fn().mockResolvedValue(0) } });

    const response = await GET(new NextRequest('http://127.0.0.1/api/customer/checkout?productId=beginner-5k'));

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ stockCount: 1, cryptoEnabled: false });
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        status: 'AVAILABLE',
        customerId: null,
        accountMode: 'DEMO',
        lastVerifiedAt: { gte: expect.any(Date), lte: expect.any(Date) },
        currency: 'USD',
        size: 'K5',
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
    }));
  });

  it('offers direct-wallet USDC checkout even when matching demo stock is empty', async () => {
    mocks.getPrisma.mockReturnValue({
      product: { findFirst: vi.fn().mockResolvedValue(product) },
      mT5Account: { findMany: vi.fn().mockResolvedValue([]) },
    });
    mocks.getDirectWalletAddress.mockReturnValue('0x0000000000000000000000000000000000001234');

    const response = await GET(new NextRequest('http://127.0.0.1/api/customer/checkout?productId=beginner-5k'));

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      stockCount: 0, cryptoEnabled: true, paymentMethod: 'direct-wallet',
      currencies: ['usdc-ethereum', 'usdc-polygon', 'usdc-base', 'usdc-arbitrum', 'usdc-optimism', 'usdt-ethereum', 'usdt-polygon', 'usdt-arbitrum', 'usdt-optimism', 'usdt-bsc'],
    });
  });
});
