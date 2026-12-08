import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { PurchaseAccountButton } from '@/components/products/PurchaseAccountButton';

describe('public account purchase action', () => {
  it('routes signed-in customers into crypto checkout with the selected price', () => {
    const html = renderToStaticMarkup(<PurchaseAccountButton productId="published-product" baseFee={39} currency="USD" isAuthenticated checkoutConfigured />);

    expect(html).toContain('Buy this account');
    expect(html).toContain('/customer/checkout?productId=published-product');
    expect(html).toContain('$39.00');
    expect(html).toContain('Payment options and discount codes');
    expect(html).toContain('Account access begins after payment confirmation');
    expect(html).not.toContain('Offer code');
    expect(html).not.toContain('Request demo account');
    expect(html).not.toContain('no payment is collected');
    expect(html).not.toContain('before any offer');
  });

  it('gives signed-out visitors a direct route to sign in or create an account before purchase', () => {
    const html = renderToStaticMarkup(<PurchaseAccountButton productId="published-product" baseFee={39} currency="USD" isAuthenticated={false} checkoutConfigured />);

    expect(html).toContain('Sign in to buy this account');
    expect(html).toContain('callbackUrl=%2Fcustomer%2Fcheckout%3FproductId%3Dpublished-product');
    expect(html).toContain('Create an account');
    expect(html).toContain('Payment options and discount codes');
    expect(html).not.toContain('unpaid');
  });

  it('does not expose inventory counts in the public purchase action', () => {
    const html = renderToStaticMarkup(<PurchaseAccountButton productId="published-product" baseFee={39} currency="USD" isAuthenticated={false} checkoutConfigured />);

    expect(html).toContain('Sign in to buy this account');
    expect(html).not.toMatch(/\b\d+ ready\b/i);
    expect(html).toContain('/public/login');
  });

  it('keeps the checkout route when inventory availability cannot be checked', () => {
    const html = renderToStaticMarkup(<PurchaseAccountButton productId="published-product" baseFee={39} currency="USD" isAuthenticated checkoutConfigured />);

    expect(html).toContain('Buy this account');
    expect(html).toContain('/customer/checkout');
  });

  it('links to checkout but explains when the provider is not configured', () => {
    const html = renderToStaticMarkup(<PurchaseAccountButton productId="published-product" baseFee={39} currency="USD" isAuthenticated={false} checkoutConfigured={false} />);

    expect(html).toContain('Sign in to buy this account');
    expect(html).toContain('Crypto payment setup is in progress');
    expect(html).toContain('/public/login');
  });
});
