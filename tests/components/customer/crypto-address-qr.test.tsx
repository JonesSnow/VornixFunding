import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CryptoAddressQr } from '@/components/customer/CryptoAddressQr';

describe('crypto checkout address QR', () => {
  it('renders the public receiving address locally and explains the required amount and network', () => {
    const html = renderToStaticMarkup(createElement(CryptoAddressQr, {
      address: '0x0000000000000000000000000000000000001234',
      payinExtraId: null,
    }));

    expect(html).toContain('<svg');
    expect(html).toContain('VORNIX receiving wallet address');
    expect(html).toContain('QR contains the address only');
    expect(html).toContain('exact amount, token and network above');
  });

  it('does not offer an address-only QR when the payment requires a memo', () => {
    const html = renderToStaticMarkup(createElement(CryptoAddressQr, {
      address: '0x0000000000000000000000000000000000001234',
      payinExtraId: 'required-memo-72',
    }));

    expect(html).not.toContain('VORNIX receiving wallet address');
    expect(html).toContain('Payment reference required');
    expect(html).not.toContain('Use the address and payment reference shown below');
  });
});
