import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ getPrisma: vi.fn(), order: { findFirst: vi.fn() } }));
vi.mock('@/lib/prisma', () => ({ getPrisma: mocks.getPrisma }));

import { getCustomerCheckoutInstructions, validateProviderPaymentMatch } from '@/lib/payments/purchase';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getPrisma.mockReturnValue({ order: mocks.order });
});

describe('crypto payment to order matching', () => {
  const valid = {
    providerPaymentId: 'provider-123',
    expectedPaymentId: 'provider-123',
    providerOrderId: 'order-123',
    expectedOrderId: 'order-123',
    providerPriceAmount: '39.00',
    expectedPriceAmount: '39',
    providerPriceCurrency: 'USD',
    expectedPriceCurrency: 'USD',
    providerPayAmount: '0.00125',
    expectedPayAmount: '0.0012500',
    providerPayCurrency: 'btc',
    expectedPayCurrency: 'BTC',
    providerNetwork: 'bitcoin',
    expectedNetwork: 'bitcoin',
  };

  it('accepts the exact provider payment and USD order amount', () => {
    expect(validateProviderPaymentMatch(valid)).toEqual({ valid: true });
  });

  it.each([
    ['payment id', { providerPaymentId: 'other' }],
    ['order id', { providerOrderId: 'other' }],
    ['price', { providerPriceAmount: '39.01' }],
    ['currency', { providerPriceCurrency: 'EUR' }],
    ['quoted crypto amount', { providerPayAmount: '0.00124' }],
    ['crypto currency', { providerPayCurrency: 'eth' }],
    ['network', { providerNetwork: 'ethereum' }],
  ])('rejects a mismatched %s', (_name, override) => {
    expect(validateProviderPaymentMatch({ ...valid, ...override })).toMatchObject({ valid: false });
  });

  it.each([
    ['provider network', { providerNetwork: null }],
    ['expected network', { expectedNetwork: null }],
  ])('rejects a payment when the %s is missing', (_name, override) => {
    expect(validateProviderPaymentMatch({ ...valid, ...override })).toEqual({ valid: false, reason: 'missing_network' });
  });

  it('rejects malformed and non-finite provider amounts', () => {
    expect(validateProviderPaymentMatch({ ...valid, providerPriceAmount: 'NaN' })).toMatchObject({ valid: false });
    expect(validateProviderPaymentMatch({ ...valid, providerPriceAmount: '-39' })).toMatchObject({ valid: false });
  });

  it('shows a cancelled wallet order as cancelled after the checkout page is reopened', async () => {
    const { Prisma } = await import('@prisma/client');
    mocks.order.findFirst.mockResolvedValue({
      id: 'order-1', status: 'CANCELLED', resetOfEvaluationId: null,
      amount: new Prisma.Decimal('7'), currency: 'USD',
      product: { id: 'product-1', name: 'Beginner', size: 'K5', category: 'BEGINNER' },
      payments: [{
        id: 'payment-1', provider: 'DIRECT_WALLET', providerPaymentId: 'wallet-order-1', status: 'PENDING',
        address: '0x0000000000000000000000000000000000000001', senderAddress: null,
        payAmount: new Prisma.Decimal('7.00'), payCurrency: 'USDT', network: 'BSC',
        payinExtraId: null, payinExtraIdName: null, expiresAt: new Date(), providerPayload: { quoteDecimals: 2 },
      }],
    });

    await expect(getCustomerCheckoutInstructions('order-1', 'customer-1')).resolves.toMatchObject({
      status: 'CANCELLED',
      orderId: 'order-1',
    });
  });

  it('keeps a cancelled order visible as disputed when transfer evidence needs review', async () => {
    const { Prisma } = await import('@prisma/client');
    mocks.order.findFirst.mockResolvedValue({
      id: 'order-1', status: 'CANCELLED', resetOfEvaluationId: null,
      amount: new Prisma.Decimal('7'), currency: 'USD',
      product: { id: 'product-1', name: 'Beginner', size: 'K5', category: 'BEGINNER' },
      payments: [{
        id: 'payment-1', provider: 'DIRECT_WALLET', providerPaymentId: 'wallet-order-1', status: 'DISPUTED',
        address: '0x0000000000000000000000000000000000000001', senderAddress: null,
        payAmount: new Prisma.Decimal('7.00'), payCurrency: 'USDT', network: 'BSC',
        payinExtraId: null, payinExtraIdName: null, expiresAt: new Date(), providerPayload: { quoteDecimals: 2 },
      }],
    });

    await expect(getCustomerCheckoutInstructions('order-1', 'customer-1')).resolves.toMatchObject({ status: 'DISPUTED' });
  });
});
