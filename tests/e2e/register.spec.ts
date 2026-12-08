import { expect, test } from '@playwright/test';

test.describe('Email-verified registration', () => {
  test('keeps the account uncreated and explains that email setup is required', async ({ page }) => {
    await page.goto('/public/register');
    await expect(page.getByRole('heading', { name: 'Create your VORNIX account.' })).toBeVisible();
    await expect(page.getByLabel('Full name')).toHaveAttribute('required', '');
    await expect(page.getByLabel('Email address')).toHaveAttribute('required', '');

    await page.getByLabel('Full name').fill('VORNIX Browser Check');
    await page.getByLabel('Email address').fill(`e2e-${Date.now()}@example.invalid`);
    await page.getByLabel('Password', { exact: true }).fill('valid-test-password');
    await page.getByLabel('Confirm password').fill('valid-test-password');
    await page.locator('form').getByRole('button', { name: 'Create account', exact: true }).click();

    await expect(page.locator('form [role="alert"]')).toContainText('Email verification is temporarily unavailable. No account was created.');
    await expect(page.getByLabel('Six-digit email code')).toHaveCount(0);
  });

  test('fits on a phone viewport without horizontal scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/public/register');
    const dimensions = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      document: document.documentElement.scrollWidth,
      input: document.querySelector<HTMLInputElement>('#email')?.getBoundingClientRect().width ?? 0,
    }));
    expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport);
    expect(dimensions.input).toBeGreaterThan(300);
  });
});
