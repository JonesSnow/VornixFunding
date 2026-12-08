import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@prisma/client';

const mocks = vi.hoisted(() => ({
  getPrisma: vi.fn(),
  orderFindFirst: vi.fn(),
  auditFindMany: vi.fn(),
  auditCreate: vi.fn(),
  paymentUpdateMany: vi.fn(),
  scanWalletTransfer: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({ getPrisma: mocks.getPrisma }));
vi.mock('@/lib/accounts/sale-eligibility', () => ({ findCheckoutEligibleAccounts: vi.fn() }));
vi.mock('@/lib/evaluations/discount-redemption', () => ({ reserveDiscountRedemption: vi.fn() }));
vi.mock('@/lib/discounts/rules', () => ({ normalizeDiscountCode: vi.fn() }));
vi.mock('@/lib/evaluations/return-offer', () => ({ getReturnOffer: vi.fn() }));
vi.mock('@/lib/email/outbox', () => ({ queueCustomerEmail: vi.fn(), deliverEmailOutboxMessage: vi.fn() }));
vi.mock('@/lib/notifications/queue', () => ({ queueCustomerNotification: vi.fn() }));
vi.mock('@/lib/payments/wallet-chain', () => ({
  getDirectWalletAddress: vi.fn(), getWalletQuoteStartBlock: vi.fn(),
  scanWalletTransfer: mocks.scanWalletTransfer, verifyConfirmedBlock: vi.fn(),
}));
vi.mock('@/lib/payments/purchase', () => ({
  CheckoutError: class CheckoutError extends Error {},
  DIRECT_WALLET_PROVIDER: 'DIRECT_WALLET',
  fulfillPaidOrder: vi.fn(), getCustomerCheckoutInstructions: vi.fn(),
  paidOrdersAwaitingStock: vi.fn(), releaseReservation: vi.fn(),
}));
vi.mock('@/lib/payments/direct-wallet-worker', () => ({ shouldStartDirectWalletWorker: vi.fn(), startDirectWalletWorker: vi.fn() }));

import { refreshDirectWalletCheckout } from '@/lib/payments/direct-wallet';

const orderId = 'order-review-1';
const paymentId = 'payment-review-1';
const firstHash = `0x${'a'.repeat(64)}`;
const secondHash = `0x${'b'.repeat(64)}`;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getPrisma.mockReturnValue({
    order: { findFirst: mocks.orderFindFirst },
    auditLog: { findMany: mocks.auditFindMany, create: mocks.auditCreate },
    payment: { updateMany: mocks.paymentUpdateMany },
  });
  mocks.orderFindFirst
    .mockResolvedValueOnce({
      id: orderId,
      status: 'FAILED',
      createdAt: new Date('2026-11-27T21:03:30.586Z'),
      payments: [{
        id: paymentId,
        provider: 'DIRECT_WALLET',
        status: 'EXPIRED',
        address: '0x0000000000000000000000000000000000001234',
        payAmount: new Prisma.Decimal('0.35'),
        payCurrency: 'usdt-bsc',
        network: 'BNB Smart Chain',
        expiresAt: new Date('2026-11-27T22:03:30.585Z'),
        providerPayload: { chainId: 56, networkId: 'bsc', startBlock: '100', nextBlock: '101' },
        onchainTransferId: null,
      }],
    })
    .mockResolvedValueOnce({ status: 'FAILED', payments: [{ status: 'DISPUTED' }] });
  mocks.auditFindMany.mockResolvedValue([
    { createdAt: new Date('2026-11-27T21:08:37.139Z'), details: { expectedAmount: '0.35', observedAmount: '7', transactionHash: firstHash } },
    { createdAt: new Date('2026-11-27T21:18:50.607Z'), details: { expectedAmount: '0.35', observedAmount: '7', transactionHash: secondHash } },
  ]);
  mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });
  mocks.auditCreate.mockResolvedValue({ id: 'audit-restored' });
});

describe('direct-wallet payment review recovery', () => {
  it('restores immutable mismatch evidence as disputed and never scans or credits it', async () => {
    const result = await refreshDirectWalletCheckout(orderId, null);

    expect(result).toMatchObject({ status: 'DISPUTED', fulfilled: false, instructions: null });
    expect(mocks.paymentUpdateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ status: { in: ['PENDING', 'EXPIRED', 'FAILED'] }, onchainTransferId: null }),
      data: expect.objectContaining({
        status: 'DISPUTED',
        providerPayload: expect.objectContaining({
          chainId: 56,
          review: expect.objectContaining({
            reason: 'POSSIBLE_AMOUNT_MISMATCH',
            transactionHashes: [firstHash, secondHash],
          }),
        }),
      }),
    }));
    expect(mocks.auditCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: 'RESTORE_DIRECT_WALLET_REVIEW_FROM_AUDIT', resourceId: paymentId }),
    }));
    expect(mocks.scanWalletTransfer).not.toHaveBeenCalled();
  });
});
