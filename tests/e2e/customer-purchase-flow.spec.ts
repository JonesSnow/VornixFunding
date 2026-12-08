import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { loadEnvConfig } from '@next/env';
import bcrypt from 'bcryptjs';
import { afterAll, beforeAll, expect, test } from '@playwright/test';

let prisma: PrismaClient;
let customerId: string | undefined;
let customerEmail: string;
let customerPassword: string;
let dashboardCustomerEmail: string;
let dashboardCustomerPassword: string;
let dashboardCustomerId: string | undefined;
let activityAccountId: string | undefined;
let productId: string;
const suffix = randomUUID();

beforeAll(async () => {
  loadEnvConfig(process.cwd());
  process.env.VORNIX_DATABASE_MODE = 'local';
  // Keep the fixture pinned to the local VORNIX development database regardless of .env selection.
  prisma = new PrismaClient({
    datasources: { db: { url: 'postgresql://vornix_app@127.0.0.1:55432/vornix_dev?schema=public' } },
  });
  await prisma.$connect();

  customerEmail = `browser-flow-${suffix}@example.invalid`;
  customerPassword = `E2E-password-${suffix.slice(0, 12)}!`;
  const now = new Date();
  const product = await prisma.product.findFirst({
    where: { category: 'BEGINNER', size: 'K5', isPublished: true, archivedAt: null },
    select: { id: true },
  });
  if (!product) throw new Error('The local finalized catalogue must be seeded before this browser flow runs.');
  productId = product.id;

  const customer = await prisma.user.create({
    data: {
      email: customerEmail,
      name: 'E2E Demo Trader',
      password: await bcrypt.hash(customerPassword, 12),
      emailVerified: now,
      role: 'CUSTOMER',
    },
    select: { id: true },
  });
  customerId = customer.id;

  dashboardCustomerEmail = `browser-dashboard-${suffix}@example.invalid`;
  dashboardCustomerPassword = `E2E-dashboard-${suffix.slice(0, 12)}!`;
  const dashboardCustomer = await prisma.user.create({
    data: {
      email: dashboardCustomerEmail,
      name: 'E2E New Trader',
      password: await bcrypt.hash(dashboardCustomerPassword, 12),
      emailVerified: now,
      role: 'CUSTOMER',
    },
    select: { id: true },
  });
  dashboardCustomerId = dashboardCustomer.id;

});

afterAll(async () => {
  if (!prisma) return;
  if (customerId) {
    const orders = await prisma.order.findMany({ where: { customerId }, select: { id: true } });
    const orderIds = orders.map((order) => order.id);
    if (orderIds.length) await prisma.discountRedemption.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.notification.deleteMany({ where: { userId: customerId } });
    await prisma.supportTicket.deleteMany({ where: { customerId } });
    await prisma.evaluation.deleteMany({ where: { customerId } });
    if (activityAccountId) await prisma.mT5Account.delete({ where: { id: activityAccountId } });
    await prisma.order.deleteMany({ where: { customerId } });
    await prisma.auditLog.deleteMany({ where: { userId: customerId } });
    await prisma.user.deleteMany({ where: { id: customerId } });
  }
  if (dashboardCustomerId) {
    await prisma.notification.deleteMany({ where: { userId: dashboardCustomerId } });
    await prisma.auditLog.deleteMany({ where: { userId: dashboardCustomerId } });
    await prisma.user.deleteMany({ where: { id: dashboardCustomerId } });
  }
  if (customerEmail) await prisma.emailOutbox.deleteMany({ where: { recipientEmail: customerEmail } });
  await prisma.$disconnect();
});

test('public catalogue keeps the buy route when matching stock is being prepared', async ({ page }) => {
  await page.goto('/public/products');
  await expect(page.getByRole('heading', { name: 'Compare account sizes and rules.' })).toBeVisible();
  await expect(page.getByRole('link', { name: /sign in to buy this account/i }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Create an account' }).first()).toBeVisible();
});

test('trader can open the evaluation activity from the dashboard', async ({ page }) => {
  test.setTimeout(65_000);
  const timestamp = new Date();
  const assignedAt = new Date(timestamp.getTime() - 60_000);
  const account = await prisma.mT5Account.create({ data: {
    broker: 'Browser QA', server: `Demo-${suffix}`, login: '100028', accountMode: 'DEMO',
    category: 'BEGINNER', size: 'K5', status: 'ASSIGNED', monitoringStatus: 'HEALTHY', customerId, assignedAt,
  } });
  activityAccountId = account.id;
  const evaluation = await prisma.evaluation.create({ data: {
    customerId: customerId!, productId, accountId: account.id, status: 'ACTIVE', startDate: assignedAt,
    startingBalance: 5000, currentBalance: 5200, dailyLossFloor: 4800, overallLossFloor: 4500,
    allocations: { create: { accountId: account.id, phase: 'EVALUATION', stage: 'ONE', assignedAt } },
  } });
  const snapshot = await prisma.accountSnapshot.create({ data: {
    accountId: account.id, agentId: `browser-activity-${suffix}`, timestamp, balance: 5200, equity: 5250,
    profit: 50, margin: 10, freeMargin: 5240, terminalConnected: true,
  } });
  await prisma.riskCalculation.create({ data: {
    evaluationId: evaluation.id, snapshotId: snapshot.id, rulebookVersion: 'test', status: 'WITHIN_LIMITS',
    rules: {}, inputs: {}, result: { dailyFloor: 4800, overallFloor: 4500 },
  } });
  await prisma.mT5Position.create({ data: {
    accountId: account.id, ticket: 'open-test', symbol: 'GBPUSD', side: 'BUY', volume: 0.1,
    openPrice: 1.2, currentPrice: 1.21, profit: 50, openedAt: timestamp,
  } });
  await prisma.mT5Deal.create({ data: {
    accountId: account.id, ticket: 'deal-test', symbol: 'EURUSD', type: '1', entry: '1',
    volume: 0.1, price: 1.1, profit: 203, commission: -3, occurredAt: timestamp,
  } });
  await page.goto('/public/login');
  await page.getByLabel('Email address').fill(customerEmail);
  await page.getByLabel('Password').fill(customerPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/customer\/dashboard$/, { timeout: 20_000 });
  await page.goto('/public/products');
  if ((page.viewportSize()?.width ?? 1280) < 768) {
    await page.getByRole('button', { name: 'Open menu' }).click();
  }
  await expect(page.getByRole('link', { name: 'My dashboard' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Log in' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Create profile' })).toHaveCount(0);
  await page.getByRole('link', { name: 'My dashboard' }).click();
  await expect(page).toHaveURL(/\/customer\/dashboard$/);
  await expect(page.getByRole('heading', { name: '$5,250.00', exact: true })).toBeVisible();
  // Only the local fixture changes. Leave the dashboard untouched until its own timer reads the new report.
  await prisma.accountSnapshot.create({ data: {
    accountId: account.id, agentId: `browser-activity-${suffix}`, timestamp: new Date(),
    balance: 5200, equity: 5251, profit: 51, margin: 10, freeMargin: 5241, terminalConnected: true,
    riskCalculations: { create: {
      evaluationId: evaluation.id, rulebookVersion: 'test', status: 'WITHIN_LIMITS',
      rules: { stage: { targetPercent: 8 }, overallLossType: 'STATIC' },
      inputs: { startingBalance: 5000, openingEquity: 5000 },
      result: { dailyFloor: 4800, overallFloor: 4500 },
    } },
  } });
  await expect(page.getByRole('heading', { name: '$5,251.00', exact: true })).toBeVisible({ timeout: 28_000 });
  await page.getByText('View targets and risk limits').click();
  await expect(page.getByRole('progressbar', { name: 'Stage net profit' })).toHaveAttribute('aria-valuenow', '50');
  await expect(page.getByRole('progressbar', { name: 'Daily loss headroom' })).toHaveAttribute('aria-valuetext', /451\.00/);
  await expect(page.getByRole('progressbar', { name: 'Overall loss headroom' })).toHaveAttribute('aria-valuetext', /751\.00/);
  const activityPath = `/customer/evaluations/${evaluation.id}`;
  const activityLink = page.locator(`a[href="${activityPath}"]`).and(page.getByRole('link', { name: 'View activity' }));
  await activityLink.click();
  await expect(page).toHaveURL(url => url.pathname === activityPath, { timeout: 20_000 });
  await expect(page.getByRole('heading', { name: 'Evaluation timeline' })).toBeVisible();
  await expect(page.getByText('Account login ending in 0028')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'GBPUSD' })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'EURUSD' })).toBeVisible();
  await expect(page.getByText('$451.00', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test('customer sees an account update and can mark it read', async ({ page }) => {
  const notice = await prisma.notification.create({ data: {
    userId: customerId!, eventKey: `browser:account:${suffix}`, type: 'ACCOUNT_ASSIGNED',
    title: 'Demo account assigned', content: 'Your demo account is ready for an activation check.',
  } });
  await page.goto('/public/login');
  await page.getByLabel('Email address').fill(customerEmail);
  await page.getByLabel('Password').fill(customerPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/customer\/dashboard$/);
  await page.goto('/customer/notifications');
  const row = page.getByRole('article').filter({ hasText: 'Demo account assigned' });
  await expect(row).toBeVisible();
  await expect(row.getByRole('link', { name: 'View related record' })).toHaveAttribute('href', '/customer/account');
  await row.getByRole('button', { name: 'Mark read' }).click();
  await expect(row.getByRole('button', { name: 'Mark read' })).toHaveCount(0);
  expect((await prisma.notification.findUnique({ where: { id: notice.id }, select: { read: true } }))?.read).toBe(true);
});

test('customer support request appears in notifications', async ({ page }) => {
  await page.goto('/public/login');
  await page.getByLabel('Email address').fill(customerEmail);
  await page.getByLabel('Password').fill(customerPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/customer\/dashboard$/);
  await page.goto('/customer/support');
  await page.getByLabel('Subject').fill('Question about my evaluation');
  await page.getByLabel('What do you need help with?').fill('Please explain when the next evaluation stage begins.');
  await page.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByText('Your support request was saved.')).toBeVisible();
  await page.goto('/customer/notifications');
  const row = page.getByRole('article').filter({ hasText: 'Support request received' });
  await expect(row).toBeVisible();
  await expect(row.getByRole('link', { name: 'View related record' })).toHaveAttribute('href', '/customer/support');
  expect(await prisma.notification.count({ where: { userId: customerId, type: 'SUPPORT_UPDATED' } })).toBe(1);
});

test('checkout without ready stock still issues a payment address and explains account preparation', async ({ page }) => {
  await page.route('**/api/customer/checkout?productId=*', (route) => route.fulfill({ json: {
    product: {
      id: productId, name: 'Beginner 5K', description: null, category: 'BEGINNER', size: 'K5', currency: 'USD',
      price: 7, profitTarget: 8, dailyDrawdown: 5, maxLoss: 10,
      stages: [{ id: 'stage-1', name: 'Evaluation', stage: 'ONE', target: 8, dailyLoss: 5, overallLoss: 10, overallLossType: 'STATIC', tradingDays: 5 }],
    },
    stockCount: 0, cryptoEnabled: true, providerConfigured: true, providerAvailable: true,
    currencies: ['usdc-polygon'], paymentMode: 'live',
  } }));
  await page.route('**/api/customer/checkout', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    expect(route.request().postDataJSON().senderAddress).toBeUndefined();
    await route.fulfill({ json: { checkout: {
      orderId: 'order-qr-test', paymentId: 'payment-qr-test', status: 'PENDING', amount: 7, currency: 'USD',
      payAmount: '6.99', quoteDecimals: 2, payCurrency: 'usdc-polygon', network: 'Polygon', address: '0x0000000000000000000000000000000000001234', senderAddress: null,
      payinExtraId: null, payinExtraIdName: null, expiresAt: '2026-11-16T12:00:00.000Z',
      product: { id: productId, name: 'Beginner 5K', size: 'K5', category: 'BEGINNER' },
    } } });
  });

  await page.goto('/public/login');
  await page.getByLabel('Email address').fill(customerEmail);
  await page.getByLabel('Password').fill(customerPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/customer\/dashboard$/);
  await page.goto(`/customer/checkout?productId=${productId}`);

  await expect(page.getByText(/after payment confirmation, we assign and verify a matching trading account/i)).toBeVisible();
  await expect(page.getByRole('option', { name: 'USDC · Polygon' })).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Show payment address & QR' })).toBeEnabled();
  await page.getByRole('button', { name: 'Show payment address & QR' }).click();
  await expect(page.getByRole('heading', { name: 'Send this amount' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'VORNIX receiving wallet address' })).toBeVisible();
  await expect(page.getByText('6.99 USDC')).toBeVisible();
  await expect(page.getByText('USDC · Polygon', { exact: true })).toBeVisible();
  await expect(page.getByText('0x0000000000000000000000000000000000001234')).toBeVisible();
  await expect(page.getByText('This QR contains the address only. Confirm the exact amount, token and network above in your wallet before approving the transfer.')).toBeVisible();
});

test('customer can retry checkout after a payment setup failure', async ({ page }) => {
  const requestKeys: string[] = [];
  await page.route('**/api/customer/checkout?productId=*', (route) => route.fulfill({ json: {
    product: {
      id: productId, name: 'Beginner 5K', description: null, category: 'BEGINNER', size: 'K5', currency: 'USD',
      price: 7, profitTarget: 8, dailyDrawdown: 5, maxLoss: 10,
      stages: [{ id: 'stage-1', name: 'Evaluation', stage: 'ONE', target: 8, dailyLoss: 5, overallLoss: 10, overallLossType: 'STATIC', tradingDays: 5 }],
    },
    stockCount: 1, cryptoEnabled: true, providerConfigured: true, providerAvailable: true,
    currencies: ['usdc-base'], paymentMode: 'live',
  } }));
  await page.route('**/api/customer/checkout', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    requestKeys.push(String(route.request().postDataJSON().idempotencyKey));
    if (requestKeys.length === 1) {
      return route.fulfill({ status: 503, json: { error: 'Payment setup failed. Please try again.', code: 'CHECKOUT_UNAVAILABLE' } });
    }
    return route.fulfill({ status: 201, json: { checkout: {
      orderId: 'order-retry-test', paymentId: 'payment-retry-test', status: 'PENDING', amount: 7, currency: 'USD',
      payAmount: '6.997821', payCurrency: 'usdc-base', network: 'Base', address: '0x0000000000000000000000000000000000001234',
      payinExtraId: null, payinExtraIdName: null, expiresAt: null,
      product: { id: productId, name: 'Beginner 5K', size: 'K5', category: 'BEGINNER' },
    } } });
  });

  await page.goto('/public/login');
  await page.getByLabel('Email address').fill(customerEmail);
  await page.getByLabel('Password').fill(customerPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/customer\/dashboard$/);
  await page.goto(`/customer/checkout?productId=${productId}`);

  await page.getByRole('button', { name: 'Show payment address & QR' }).click();
  await expect(page.locator('p[role="alert"]')).toContainText('Payment setup failed');
  await page.getByRole('button', { name: 'Show payment address & QR' }).click();

  await expect(page.getByRole('heading', { name: 'Send this amount' })).toBeVisible();
  expect(requestKeys).toHaveLength(2);
  expect(requestKeys[1]).not.toBe(requestKeys[0]);
});

test('customer can retry the same crypto currency after a below-minimum rejection', async ({ page }) => {
  const requestKeys: string[] = [];
  await page.route('**/api/customer/checkout?productId=*', (route) => route.fulfill({ json: {
    product: {
      id: productId, name: 'Beginner 5K', description: null, category: 'BEGINNER', size: 'K5', currency: 'USD',
      price: 7, profitTarget: 8, dailyDrawdown: 5, maxLoss: 10,
      stages: [{ id: 'stage-1', name: 'Evaluation', stage: 'ONE', target: 8, dailyLoss: 5, overallLoss: 10, overallLossType: 'STATIC', tradingDays: 5 }],
    },
    stockCount: 1, cryptoEnabled: true, providerConfigured: true, providerAvailable: true,
    currencies: ['usdc-base'], paymentMode: 'live',
  } }));
  await page.route('**/api/customer/checkout', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    requestKeys.push(String(route.request().postDataJSON().idempotencyKey));
    if (requestKeys.length === 1) {
      return route.fulfill({ status: 422, json: {
        error: 'This discounted offer is too small for direct wallet checkout.',
        code: 'PAYMENT_BELOW_MINIMUM',
      } });
    }
    return route.fulfill({ status: 201, json: { checkout: {
      orderId: 'order-minimum-retry-test', paymentId: 'payment-minimum-retry-test', status: 'PENDING', amount: 7, currency: 'USD',
      payAmount: '6.997821', payCurrency: 'usdc-base', network: 'Base', address: '0x0000000000000000000000000000000000001234',
      payinExtraId: null, payinExtraIdName: null, expiresAt: null,
      product: { id: productId, name: 'Beginner 5K', size: 'K5', category: 'BEGINNER' },
    } } });
  });

  await page.goto('/public/login');
  await page.getByLabel('Email address').fill(customerEmail);
  await page.getByLabel('Password').fill(customerPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/customer\/dashboard$/);
  await page.goto(`/customer/checkout?productId=${productId}`);

  await page.getByRole('button', { name: 'Show payment address & QR' }).click();
  await expect(page.locator('p[role="alert"]')).toContainText('too small for direct wallet checkout');
  await page.getByRole('button', { name: 'Show payment address & QR' }).click();

  await expect(page.getByRole('heading', { name: 'Send this amount' })).toBeVisible();
  expect(requestKeys).toHaveLength(2);
  expect(requestKeys[1]).not.toBe(requestKeys[0]);
});

test('a 100% code confirms an order without asking for a wallet', async ({ page }) => {
  let submitted: Record<string, unknown> | null = null;
  await page.route('**/api/customer/checkout?productId=*', (route) => route.fulfill({ json: {
    product: {
      id: productId, name: 'Beginner 5K', description: null, category: 'BEGINNER', size: 'K5', currency: 'USD',
      price: 7, profitTarget: 8, dailyDrawdown: 5, maxLoss: 10,
      stages: [{ id: 'stage-1', name: 'Evaluation', stage: 'ONE', target: 8, dailyLoss: 5, overallLoss: 10, overallLossType: 'STATIC', tradingDays: 5 }],
    },
    stockCount: 0, cryptoEnabled: false, providerConfigured: false, providerAvailable: false,
    currencies: [], paymentMode: 'disabled', returnOffer: null,
  } }));
  await page.route('**/api/customer/checkout/discount', (route) => route.fulfill({ json: {
    valid: true, code: 'FRIEND100', currency: 'USD', baseAmount: '7.00', discountAmount: '7.00', finalAmount: '0.00',
  } }));
  await page.route('**/api/customer/checkout', (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    submitted = route.request().postDataJSON();
    return route.fulfill({ status: 201, json: { complimentaryOrder: { orderId: 'free-order-test', status: 'PAID', fulfilled: false } } });
  });
  await page.goto('/public/login');
  await page.getByLabel('Email address').fill(customerEmail);
  await page.getByLabel('Password').fill(customerPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/customer\/dashboard$/, { timeout: 20_000 });
  await page.goto(`/customer/checkout?productId=${productId}`);
  await page.getByLabel('Discount code').fill('FRIEND100');
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(page.getByText('Complimentary order ready')).toBeVisible();
  await expect(page.getByLabel('Your sending wallet address')).toHaveCount(0);
  await page.getByRole('button', { name: 'Confirm complimentary order' }).click();
  await expect(page.getByRole('heading', { name: 'Complimentary order confirmed' })).toBeVisible();
  await page.getByRole('link', { name: 'View purchases' }).click();
  await expect(page).toHaveURL(/\/customer\/payments$/, { timeout: 20_000 });
  expect(submitted).toMatchObject({ productId, discountCode: 'FRIEND100', paymentMethod: 'PROMO_CODE' });
});

test('a customer can reach checkout from an empty dashboard even while stock is being prepared', async ({ page }) => {
  await page.goto('/public/login');
  await page.getByLabel('Email address').fill(dashboardCustomerEmail);
  await page.getByLabel('Password').fill(dashboardCustomerPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();

  await expect(page).toHaveURL(/\/customer\/dashboard$/);
  await expect(page.getByRole('heading', { name: 'No evaluation is linked to your account yet.' })).toBeVisible();
  await page.getByRole('link', { name: 'View catalogue' }).click();

  await expect(page).toHaveURL(/\/public\/products$/);
  await expect(page.getByRole('heading', { name: 'Compare account sizes and rules.' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Buy this account' }).first()).toBeVisible();
});

test('keeps the same buy route when the customer opens localhost', async ({ page }) => {
  const origin = `http://localhost:${process.env.VORNIX_E2E_PORT || '4317'}`;
  await page.goto(`${origin}/public/login`);
  await page.getByLabel('Email address').fill(dashboardCustomerEmail);
  await page.getByLabel('Password').fill(dashboardCustomerPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();

  await expect(page).toHaveURL(/\/customer\/dashboard$/);
  await page.goto(`${origin}/public/products`);

  await expect(page.getByRole('link', { name: 'Buy this account' }).first()).toBeVisible();
});

test('checkout explains receiving wallet setup without blocking the offer for stock', async ({ page }) => {
  await page.goto('/public/login');
  await page.getByLabel('Email address').fill(customerEmail);
  await page.getByLabel('Password').fill(customerPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/customer\/dashboard$/);

  await page.goto(`/customer/checkout?productId=${productId}`);
  await expect(page.getByRole('heading', { name: 'Purchase your account' })).toBeVisible();
  await expect(page.getByText('Payment temporarily unavailable')).toBeVisible();
  await expect(page.getByText(/payment options are temporarily unavailable/i)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show payment address & QR' })).toBeDisabled();
  await expect(page.getByText(/preparation time may vary/i)).toBeVisible();
});
