import { describe, expect, it } from 'vitest';
import { getSafeCallbackUrl } from '@/lib/auth/redirect';

describe('post-sign-in destination', () => {
  it('keeps the sign-in redirect on the configured app origin', async () => {
    const module = await import('@/lib/auth/redirect');
    const getSignInRedirectUrl = module.getSignInRedirectUrl;

    expect(getSignInRedirectUrl).toBeTypeOf('function');
    if (!getSignInRedirectUrl) return;

    expect(getSignInRedirectUrl(
      'http://localhost:3002/admin/accounts',
      '/admin/accounts',
      'http://127.0.0.1:3002',
    )).toBe('http://127.0.0.1:3002/public/login?callbackUrl=%2Fadmin%2Faccounts');
  });

  it('uses the request origin when no canonical app URL is configured', async () => {
    const module = await import('@/lib/auth/redirect');
    const getSignInRedirectUrl = module.getSignInRedirectUrl;

    expect(getSignInRedirectUrl).toBeTypeOf('function');
    if (!getSignInRedirectUrl) return;

    expect(getSignInRedirectUrl(
      'http://localhost:3002/admin/accounts',
      '/admin/accounts',
      undefined,
    )).toBe('http://localhost:3002/public/login?callbackUrl=%2Fadmin%2Faccounts');
  });

  it('routes admin roles to operations by default and keeps safe requested destinations', async () => {
    const module = await import('@/lib/auth/redirect').catch(() => null);
    const getSignInDestination = module?.getSignInDestination;

    expect(getSignInDestination).toBeTypeOf('function');
    if (!getSignInDestination) return;

    expect(getSignInDestination('SUPER_ADMIN', null)).toBe('/admin/dashboard');
    expect(getSignInDestination('ADMIN', null)).toBe('/admin/dashboard');
    expect(getSignInDestination('CUSTOMER', null)).toBe('/customer/dashboard');
    expect(getSignInDestination('SUPER_ADMIN', '/admin/products')).toBe('/admin/products');
    expect(getSignInDestination('SUPER_ADMIN', '/customer/checkout?productId=k5')).toBe('/admin/dashboard');
    expect(getSignInDestination('CUSTOMER', '/admin/discount-codes')).toBe('/customer/dashboard');
    expect(getSignInDestination('CUSTOMER', '/customer/checkout?productId=k5')).toBe('/customer/checkout?productId=k5');
    expect(getSignInDestination('SUPPORT', '/admin/discount-codes')).toBe('/admin/support');
    expect(getSignInDestination('SUPER_ADMIN', '//outside.example')).toBe('/admin/dashboard');
    expect(getSignInDestination('SUPER_ADMIN', '/\\\\outside.example')).toBe('/admin/dashboard');
  });

  it('keeps only same-site absolute paths as registration callbacks', () => {
    expect(getSafeCallbackUrl('/public/products?productId=offer-1')).toBe('/public/products?productId=offer-1');
    expect(getSafeCallbackUrl(null)).toBeNull();
    expect(getSafeCallbackUrl('https://outside.example')).toBeNull();
    expect(getSafeCallbackUrl('//outside.example')).toBeNull();
    expect(getSafeCallbackUrl('/\\\\outside.example')).toBeNull();
  });
});
