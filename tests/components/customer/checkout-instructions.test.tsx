import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { InstructionsView } from '@/components/customer/InstructionsView';
import { cryptoOption } from '@/lib/payments/crypto-options';
import { networkConfig } from '@/lib/payments/network-config';

describe('direct-wallet checkout instructions', () => {
  it('highlights that native network gas is paid separately and keeps cancellation available', () => {
    const html = renderToStaticMarkup(<InstructionsView
      instructions={{
        orderId: 'order-test', paymentId: 'payment-test', status: 'PENDING', amount: 7, currency: 'USD',
        payAmount: '7.00', quoteDecimals: 2, payCurrency: 'usdt-bsc', network: 'BNB Smart Chain',
        address: '0x0000000000000000000000000000000000001234', senderAddress: null,
        payinExtraId: null, payinExtraIdName: null, expiresAt: '2026-11-30T12:00:00.000Z',
        product: { id: 'product-test', name: 'Beginner 5K', size: 'K5', category: 'BEGINNER' },
      }}
      status="PENDING" fulfilled={false} refreshing={false} cancelling={false}
      currentStatus={{ title: 'Waiting for payment', body: 'Send once.' }}
      tokenSymbol="USDT" network={networkConfig('bsc')} paymentOption={cryptoOption('usdt-bsc')}
      copiedItem={null} copyAmount={async () => undefined} copyAddress={async () => undefined}
      copyOrderReference={async () => undefined} updatePaymentStatus={async () => undefined}
      cancelPayment={async () => undefined}
    />);

    expect(html).toContain('Network gas is extra.');
    expect(html).toContain('BNB');
    expect(html).toContain('Cancel payment');
    expect(html).toContain('Need help with this payment?');
  });
});
