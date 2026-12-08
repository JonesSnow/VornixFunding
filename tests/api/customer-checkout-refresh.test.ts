import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  getUserIdFromSession: vi.fn(),
  getUserRoleFromSession: vi.fn(),
  refreshDirectWalletCheckout: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  getUserIdFromSession: mocks.getUserIdFromSession,
  getUserRoleFromSession: mocks.getUserRoleFromSession,
}));
vi.mock('@/lib/payments/direct-wallet', () => ({ refreshDirectWalletCheckout: mocks.refreshDirectWalletCheckout }));

import { GET } from '@/app/api/customer/checkout/[orderId]/route';
import { UserRole } from '@/types';

describe('customer wallet checkout refresh', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdFromSession.mockResolvedValue('customer-1');
    mocks.getUserRoleFromSession.mockResolvedValue(UserRole.CUSTOMER);
    mocks.refreshDirectWalletCheckout.mockResolvedValue({ status: 'PENDING', fulfilled: false, instructions: null });
  });

  it('scans direct wallet transfers for the signed-in customer order', async () => {
    const response = await GET(new NextRequest('http://127.0.0.1/api/customer/checkout/order-1'), {
      params: Promise.resolve({ orderId: 'order-1' }),
    });

    expect(response.status).toBe(200);
    expect(mocks.refreshDirectWalletCheckout).toHaveBeenCalledWith('order-1', 'customer-1');
  });
});
