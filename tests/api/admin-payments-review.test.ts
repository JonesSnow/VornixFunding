import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { Prisma } from '@prisma/client';

const mocks = vi.hoisted(() => ({
  getUserIdFromSession: vi.fn(), getUserRoleFromSession: vi.fn(), getPrisma: vi.fn(),
  findMany: vi.fn(), count: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  getUserIdFromSession: mocks.getUserIdFromSession,
  getUserRoleFromSession: mocks.getUserRoleFromSession,
  getPrisma: mocks.getPrisma,
}));

import { GET } from '@/app/api/admin/payments/route';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getUserIdFromSession.mockResolvedValue('admin-1');
  mocks.getUserRoleFromSession.mockResolvedValue('ADMIN');
  mocks.getPrisma.mockReturnValue({ payment: { findMany: mocks.findMany }, order: { count: mocks.count } });
  mocks.count.mockResolvedValue(0);
});

describe('admin payment review details', () => {
  it('counts settled complimentary orders in the account preparation queue', async () => {
    mocks.findMany.mockResolvedValue([]);
    mocks.count.mockResolvedValue(1);

    const response = await GET(new NextRequest('http://127.0.0.1/api/admin/payments'));
    const body = await response.json();

    expect(body.preparationCount).toBe(1);
    expect(mocks.count).toHaveBeenCalledWith({ where: { status: 'PAID', payments: { some: {
      provider: { in: expect.arrayContaining(['PROMO_CODE']) }, status: 'COMPLETED',
    } } } });
  });

  it('labels a late direct-wallet transfer without exposing the stored provider payload', async () => {
    mocks.findMany.mockResolvedValue([{
      id: 'payment-1', status: 'DISPUTED', amount: '7', currency: 'USD', provider: 'DIRECT_WALLET',
      providerPaymentId: 'wallet:usdcpolygon:6999999', onchainTransferId: '137:0xhash:0x0',
      providerPayload: { reason: 'TRANSFER_AFTER_QUOTE_EXPIRY', privateDiagnostic: 'do-not-expose' },
      payAmount: new Prisma.Decimal('6.999999'), payCurrency: 'usdcpolygon', network: 'Polygon', senderAddress: '0xsender',
      createdAt: new Date(), confirmedAt: null, refundedAt: null, expiresAt: new Date(),
      order: { id: 'order-1', status: 'FAILED', reservedAccountId: null,
        customer: { id: 'customer-1', name: 'Trader', email: 'trader@example.invalid' },
        product: { name: 'Beginner', size: 'K5', category: 'BEGINNER' } },
    }]);

    const response = await GET(new NextRequest('http://127.0.0.1/api/admin/payments'));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.payments[0].reviewReason).toMatch(/after.*closed/i);
    expect(JSON.stringify(body)).not.toContain('do-not-expose');
  });

  it('shows a possible amount mismatch for review without exposing chain diagnostics', async () => {
    mocks.findMany.mockResolvedValue([{
      id: 'payment-2', status: 'PENDING', amount: '7', currency: 'USD', provider: 'DIRECT_WALLET',
      providerPaymentId: 'wallet:usdcpolygon:6999999', onchainTransferId: null,
      providerPayload: { review: { reason: 'POSSIBLE_AMOUNT_MISMATCH', transactionHash: `0x${'a'.repeat(64)}`, privateDiagnostic: 'do-not-expose' } },
      payAmount: new Prisma.Decimal('6.999999'), payCurrency: 'usdcpolygon', network: 'Polygon', senderAddress: '0xsender',
      createdAt: new Date(), confirmedAt: null, refundedAt: null, expiresAt: new Date(),
      order: { id: 'order-2', status: 'PENDING', reservedAccountId: null,
        customer: { id: 'customer-2', name: 'Trader', email: 'trader@example.invalid' },
        product: { name: 'Beginner', size: 'K5', category: 'BEGINNER' } },
    }]);

    const response = await GET(new NextRequest('http://127.0.0.1/api/admin/payments'));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.payments[0].reviewReason).toMatch(/did not match/i);
    expect(body.payments[0].reviewReason).toContain(`0x${'a'.repeat(64)}`);
    expect(JSON.stringify(body)).not.toContain('do-not-expose');
  });
});
