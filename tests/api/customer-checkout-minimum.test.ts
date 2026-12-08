import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  getUserIdFromSession: vi.fn(),
  getUserRoleFromSession: vi.fn(),
  consumeRateLimit: vi.fn(),
  createDirectWalletCheckout: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  getUserIdFromSession: mocks.getUserIdFromSession,
  getUserRoleFromSession: mocks.getUserRoleFromSession,
}));
vi.mock('@/lib/auth/rate-limit', () => ({ consumeRateLimit: mocks.consumeRateLimit }));
vi.mock('@/lib/payments/direct-wallet', () => ({ createDirectWalletCheckout: mocks.createDirectWalletCheckout }));

import { POST } from '@/app/api/customer/checkout/route';
import { CheckoutError } from '@/lib/payments/purchase';
import { UserRole } from '@/types';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getUserIdFromSession.mockResolvedValue('customer-1');
  mocks.getUserRoleFromSession.mockResolvedValue(UserRole.CUSTOMER);
  mocks.consumeRateLimit.mockResolvedValue({ status: 'allowed' });
  mocks.createDirectWalletCheckout.mockRejectedValue(new CheckoutError(
    'PAYMENT_BELOW_MINIMUM',
    'This discounted offer is too small for direct wallet checkout.',
  ));
});

describe('customer direct-wallet checkout minimum response', () => {
  it('returns a clear client error for a discounted offer too small to quote', async () => {
    const request = new NextRequest('http://127.0.0.1/api/customer/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: 'product-1', payCurrency: 'usdcpolygon', senderAddress: '0x0000000000000000000000000000000000000001', idempotencyKey: 'checkout-request-0001' }),
    });

    const response = await POST(request);

    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({
      code: 'PAYMENT_BELOW_MINIMUM',
      error: expect.stringContaining('too small for direct wallet checkout'),
    });
  });

  it('accepts a checkout from any compatible wallet without asking for its public address', async () => {
    const request = new NextRequest('http://127.0.0.1/api/customer/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: 'product-1', payCurrency: 'usdcpolygon', idempotencyKey: 'checkout-request-0002' }),
    });

    const response = await POST(request);
    expect(response.status).toBe(422);
    expect(mocks.createDirectWalletCheckout).toHaveBeenCalledWith(expect.objectContaining({ senderAddress: undefined }));
  });
});
