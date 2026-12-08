import { expect, test } from '@playwright/test';

test.describe('password sign-in and OTP recovery', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/public/login');
  });

  test('shows a single-step password sign-in form without a second email code', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Welcome back.' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    await expect(page.getByLabel('Email address')).toHaveAttribute('required', '');
    await expect(page.getByLabel('Password')).toHaveAttribute('required', '');
    await expect(page.getByText(/routine sign-in needs only your email and password/i)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
    await expect(page.getByLabel('Six-digit email code')).toHaveCount(0);
    await expect(page.getByText(/send a new code/i)).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Forgot your password?' })).toHaveAttribute('href', '/public/forgot-password');
  });

  test('password recovery is available and reports missing email setup', async ({ page }) => {
    await page.getByRole('link', { name: 'Forgot your password?' }).click();
    await expect(page).toHaveURL(/\/public\/forgot-password/);
    await expect(page.getByRole('heading', { name: 'Reset your password.' })).toBeVisible();
    await expect(page.getByLabel('Email address')).toHaveAttribute('required', '');

    await page.getByLabel('Email address').fill(`e2e-${Date.now()}@example.invalid`);
    await page.getByRole('button', { name: 'Send recovery code' }).click();
    await expect(page.locator('form [role="alert"]')).toContainText('Password recovery is temporarily unavailable.');
  });
});
