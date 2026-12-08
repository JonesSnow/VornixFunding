import { expect, test } from '@playwright/test';

test.describe('Locale-stable catalogue pricing', () => {
  test.use({ locale: 'en-GB' });

  test('shows the same USD fee after browser hydration and programme changes', async ({ page }) => {
    const hydrationErrors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error' && message.text().includes('Hydration failed')) hydrationErrors.push(message.text());
    });
    await page.goto('/public/products');
    await page.getByRole('button', { name: 'Pro', exact: true }).click();

    await expect(page.locator('p').filter({ hasText: 'Program fee:' }).first()).toContainText('Program fee: $19.00');
    expect(hydrationErrors).toEqual([]);
  });
});

test.describe('Public program discovery flow', () => {
  test('keeps purchase available without exposing live stock counts', async ({ page }) => {
    const requests: URL[] = [];
    await page.route('**/api/v1/inventory?*', (route) => {
      const url = new URL(route.request().url());
      requests.push(url);
      return route.fulfill({ json: { count: 0 } });
    });

    await page.goto('/public/products');
    await expect(page.getByText(/Account access begins after payment confirmation, assignment and verification/).first()).toBeVisible();
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    expect(requests).toHaveLength(0);
    await expect(page.getByRole('button', { name: '$5K' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('link', { name: /sign in to buy this account/i }).first()).toBeVisible();
  });

  test('fits the programme showcase at phone, tablet, laptop and desktop widths', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    for (const width of [320, 390, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 820 });
      const art = page.locator('[data-program-showcase]');
      await expect(art.getByRole('heading', { name: 'Choose your path' })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Explore programmes', exact: true })).toBeVisible();
      const bounds = await art.boundingBox();
      expect(bounds).not.toBeNull();
      expect(bounds!.x).toBeGreaterThanOrEqual(0);
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width + 1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  });

  test('shows offer rules and the purchase route at desktop size', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/public/products');

    await expect(page.getByRole('button', { name: '$5K' })).toBeInViewport();
    await expect(page.getByText(/Account access begins after payment confirmation, assignment and verification/).first()).toBeVisible();
    await expect(page.getByRole('link', { name: /sign in to buy this account/i }).first()).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Evaluation stages' })).toBeVisible();
    await expect(page.getByRole('row', { name: /Stage 1/ })).toBeVisible();
  });

  test('keeps the sign-in purchase route when the offer has no verified stock', async ({ page }) => {
    await page.goto('/public/products');
    await expect(page.getByText(/Account access begins after payment confirmation, assignment and verification/).first()).toBeVisible();
    await page.getByRole('link', { name: /sign in to buy this account/i }).first().click();
    await expect(page).toHaveURL(/\/public\/login\?callbackUrl=/);
  });

  test('keeps the selected account and its rules visible while stock is unavailable', async ({ page }) => {
    await page.goto('/public/products');
    await page.getByRole('group', { name: 'Beginner account sizes' }).getByRole('button', { name: '$25K', exact: true }).click();

    await expect(page.getByRole('heading', { name: '$25K' })).toBeVisible();
    await expect(page.getByText(/Account access begins after payment confirmation, assignment and verification/).first()).toBeVisible();
    await expect(page.getByRole('link', { name: /sign in to buy this account/i }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Create an account' }).first()).toBeVisible();
    if ((page.viewportSize()?.width ?? 1280) < 640) {
      const stageRules = page.getByRole('list', { name: 'Beginner $25K stage rules' });
      await expect(stageRules).toBeVisible();
      await expect(stageRules.getByRole('listitem').first()).toContainText('Profit target');
    } else {
      await expect(page.getByRole('row', { name: /Stage 1/ })).toBeVisible();
    }
  });

  test('takes a visitor from account sizes to rules, profile creation and sign-in', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'Explore programmes' }).click();

    await expect(page).toHaveURL(/\/public\/products$/);
    await expect(page.getByRole('heading', { name: 'Compare account sizes and rules.' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Choose your programme' })).toBeVisible();
    await expect(page.getByRole('group', { name: 'Program path' })).toBeVisible();
    await expect(page.getByRole('button', { name: '$5K' })).toBeVisible();
    await expect(page.getByText(/Account access begins after payment confirmation, assignment and verification/).first()).toBeVisible();
    await expect(page.getByRole('link', { name: /sign in to buy this account/i }).first()).toBeVisible();

    await page.getByRole('button', { name: '$25K' }).click();
    await expect(page.getByRole('heading', { name: '$25K' })).toBeVisible();
    await expect(page.locator('#program-details tbody tr')).toHaveCount(3);
    await page.getByRole('button', { name: 'Pro', exact: true }).click();
    await expect(page.locator('#program-details tbody tr')).toHaveCount(2);
    await expect(page.locator('#program-details tbody tr').first()).toContainText('8%');
    await page.getByRole('button', { name: '$60K' }).click();
    await expect(page.getByRole('heading', { name: '$60K' })).toBeVisible();
    await page.getByRole('button', { name: 'Expert', exact: true }).click();
    await expect(page.locator('#program-details tbody tr').first()).toContainText('10%');
    await expect(page.locator('#program-details tbody tr').first()).toContainText('trailing');
    await page.getByRole('button', { name: 'Direct-Funded', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Direct-Funded rules' })).toBeVisible();
    await expect(page.locator('#program-details')).toContainText('14 calendar days');
    await expect(page.getByText(/Account access begins after payment confirmation, assignment and verification/).first()).toBeVisible();
    await expect(page.getByRole('link', { name: /sign in to buy this account/i }).first()).toBeVisible();

    await page.getByRole('link', { name: 'Full rulebook' }).click();
    await expect(page).toHaveURL(/\/public\/trading-rules$/);
    await expect(page.getByRole('heading', { name: 'Know the rule before you place the trade.' })).toBeVisible();
    await expect(page.getByText(/Account size is the starting simulated balance, not the fee/i)).toBeVisible();

    await page.getByRole('link', { name: 'See the customer journey' }).click();
    await expect(page).toHaveURL(/\/how-it-works$/);
    await expect(page.getByRole('heading', { name: 'Know what you are buying. Know what comes next.' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'What is a prop firm?' })).toBeVisible();
    await page.getByRole('link', { name: 'Create a profile' }).click();
    await expect(page).toHaveURL(/\/public\/register$/);
    await expect(page.getByRole('heading', { name: 'Create your VORNIX account.' })).toBeVisible();
    await expect(page.getByText(/verify your email once, then sign in with your password/i)).toBeVisible();
    await page.getByRole('link', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/public\/login$/);
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
    await expect(page.getByLabel('Six-digit email code')).toHaveCount(0);
  });

  test('keeps the proposal readable on a phone without horizontal page scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/public/products');

    const layout = await page.evaluate(() => {
      const viewport = document.documentElement.clientWidth;
      const overflow = Array.from(document.querySelectorAll<HTMLElement>('body *'))
        .map((element) => ({
          tag: element.tagName.toLowerCase(),
          id: element.id,
          className: typeof element.className === 'string' ? element.className : '',
          width: Math.round(element.getBoundingClientRect().width),
          right: Math.round(element.getBoundingClientRect().right),
          scrollWidth: element.scrollWidth,
          clientWidth: element.clientWidth,
        }))
        .filter((element) => element.right > viewport + 1 || element.scrollWidth > element.clientWidth + 1)
        .slice(0, 12);
      return { viewport, document: document.documentElement.scrollWidth, overflow };
    });
    expect(layout.document, JSON.stringify(layout.overflow)).toBeLessThanOrEqual(layout.viewport);
    const programButtonsFit = await page.getByRole('group', { name: 'Program path' })
      .getByRole('button').evaluateAll((buttons) => buttons.every((button) => {
        const { left, right, height } = button.getBoundingClientRect();
        return left >= 0 && right <= document.documentElement.clientWidth + 1 && height >= 40;
      }));
    expect(programButtonsFit).toBe(true);
    await expect(page.getByRole('button', { name: '$5K' })).toBeVisible();
    const sizeButtonsFit = await page.getByRole('group', { name: 'Beginner account sizes' })
      .getByRole('button').evaluateAll((buttons) => buttons.every((button) => {
        const { left, right, height } = button.getBoundingClientRect();
        return left >= 0 && right <= document.documentElement.clientWidth + 1 && height >= 40;
      }));
    expect(sizeButtonsFit).toBe(true);
    await expect(page.getByText(/Account access begins after payment confirmation, assignment and verification/).first()).toBeVisible();
    await expect(page.locator('#program-details table')).toBeHidden();
    const mobileStages = page.getByRole('list', { name: 'Beginner $5K stage rules' });
    await expect(mobileStages).toBeVisible();
    const firstStage = mobileStages.getByRole('listitem').first();
    await expect(firstStage).toContainText('Profit target');
    await expect(firstStage).toContainText('Daily loss');
    await expect(firstStage).toContainText('Overall loss');
    await expect(firstStage).toContainText('Minimum days');
  });
});
