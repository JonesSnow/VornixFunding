import { expect, test } from '@playwright/test';

test.describe('Protected dashboards', () => {
  test('redirects unauthenticated customers to sign in with the requested destination', async ({ page }) => {
    await page.goto('/customer/dashboard');

    await expect(page).toHaveURL(/\/public\/login/);
    expect(new URL(page.url()).searchParams.get('callbackUrl')).toBe('/customer/dashboard');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  });

  test('redirects unauthenticated admins to sign in with the requested destination', async ({ page }) => {
    await page.goto('/admin/dashboard');

    await expect(page).toHaveURL(/\/public\/login/);
    expect(new URL(page.url()).searchParams.get('callbackUrl')).toBe('/admin/dashboard');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  });

  test('preserves the selected offer when checkout requires sign-in', async ({ page }) => {
    const destination = '/customer/checkout?productId=offer-5k&resetEvaluationId=return-1';
    await page.goto(destination);
    await expect(page).toHaveURL(/\/public\/login/);
    expect(new URL(page.url()).searchParams.get('callbackUrl')).toBe(destination);
  });
});
