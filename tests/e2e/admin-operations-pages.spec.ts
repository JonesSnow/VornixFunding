import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { loadEnvConfig } from '@next/env';
import bcrypt from 'bcryptjs';
import { afterAll, beforeAll, expect, test } from '@playwright/test';

let prisma: PrismaClient;
let adminId: string | undefined;
let adminEmail: string;
let adminPassword: string;
const suffix = randomUUID();

beforeAll(async () => {
  loadEnvConfig(process.cwd());
  process.env.VORNIX_DATABASE_MODE = 'local';
  prisma = new PrismaClient({
    datasources: { db: { url: 'postgresql://vornix_app@127.0.0.1:55432/vornix_dev?schema=public' } },
  });
  await prisma.$connect();
  adminEmail = `operations-admin-${suffix}@example.invalid`;
  adminPassword = `E2E-operations-${suffix.slice(0, 12)}!`;
  const admin = await prisma.user.create({
    data: {
      email: adminEmail,
      name: 'Operations Pages QA',
      password: await bcrypt.hash(adminPassword, 12),
      emailVerified: new Date(),
      role: 'SUPER_ADMIN',
    },
    select: { id: true },
  });
  adminId = admin.id;
});

afterAll(async () => {
  if (!prisma) return;
  if (adminId) {
    await prisma.auditLog.deleteMany({ where: { userId: adminId } });
    await prisma.user.deleteMany({ where: { id: adminId } });
  }
  await prisma.$disconnect();
});

test('super admin can open every operations screen', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/public/login');
  await page.getByLabel('Email address').fill(adminEmail);
  await page.getByLabel('Password').fill(adminPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/admin\/dashboard$/);
  await expect(page.getByText('Assigned feeds needing attention')).toBeVisible();
  const readiness = page.getByRole('region', { name: 'Customer order readiness' });
  await expect(readiness).toBeVisible();
  await expect(readiness).toContainText('Add DIRECT_WALLET_ADDRESS to .env.local');
  await expect(readiness).toContainText('Gmail delivery is not configured');
  await expect(readiness.getByRole('link', { name: 'Open inventory' })).toHaveAttribute('href', '/admin/accounts');
  await expect(readiness.getByRole('link', { name: 'Open monitoring' })).toHaveAttribute('href', '/admin/monitoring');

  const operationsPaths = [
    '/admin/dashboard',
    '/admin/accounts',
    '/admin/products',
    '/admin/evaluations',
    '/admin/monitoring',
    '/admin/violations',
    '/admin/discount-codes',
    '/admin/users',
    '/admin/support',
    '/admin/logs',
    '/admin/email',
    '/admin/payments',
    '/admin/rewards',
    '/admin/settings',
  ];

  for (const path of operationsPaths) {
    await page.goto(path);
    expect(new URL(page.url()).pathname).toBe(path);
    await expect(page.locator('main h1').first(), `${path} should render its heading`).toBeVisible({ timeout: 15_000 });

  }
});

test('paid evaluations remain assignable after publication ends and show activation blockers', async ({ page }) => {
  await page.goto('/public/login');
  await page.getByLabel('Email address').fill(adminEmail);
  await page.getByLabel('Password').fill(adminPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/admin\/dashboard$/);

  const evaluation = {
    id: 'paid-evaluation-1', traderName: 'Paid Demo Trader', traderEmail: 'paid@example.invalid',
    orderId: 'paid-order-1', orderStatus: 'FULFILLED', status: 'PENDING', phase: 'EVALUATION',
    currentStage: 'ONE', qualifyingDays: 0, currentBalance: 10000, startingBalance: 10000,
    dailyLossFloor: 9500, overallLossFloor: 9000, profit: 0, currency: 'USD', violations: 0,
    durationDays: 0, productId: 'pro-10k', productPublished: false, productCategory: 'PRO',
    accountSize: 'K10', targetPercent: 5, dailyLossPercent: 5, overallLossPercent: 10,
    requiredTradingDays: 3, currentEquity: null, latestViolation: null, accountStatus: null as string | null,
    monitoringStatus: null as string | null, lastHeartbeat: null, createdAt: new Date().toISOString(),
    paidOrderConfirmed: true, activationReady: false,
    activationIssue: 'A matching verified demo account is still needed.',
  };
  await page.route('**/api/admin/evaluations*', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ evaluations: [evaluation], riskEngineAvailable: true }),
  }));

  await page.goto('/admin/evaluations');
  await expect(page.getByText('Offer closed to new sales; this purchase continues.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Assign demo account' })).toBeVisible();
  await expect(page.getByText('A matching verified demo account is still needed.')).toBeVisible();

  evaluation.accountStatus = 'ASSIGNED';
  evaluation.monitoringStatus = 'HEALTHY';
  evaluation.activationIssue = 'Open positions or trading history were detected before activation. Review the account.';
  await page.reload();
  await expect(page.getByText(evaluation.activationIssue)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Activate evaluation' })).toHaveCount(0);

  evaluation.accountStatus = null;
  evaluation.monitoringStatus = null;
  evaluation.paidOrderConfirmed = false;
  evaluation.activationIssue = 'A confirmed purchase or complimentary order is required before allocation or activation.';
  await page.reload();
  await expect(page.getByText(evaluation.activationIssue)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Assign demo account' })).toHaveCount(0);
});

test('payment ledger calls out an expired wallet transfer for review', async ({ page }) => {
  await page.goto('/public/login');
  await page.getByLabel('Email address').fill(adminEmail);
  await page.getByLabel('Password').fill(adminPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/admin\/dashboard$/);

  const reviewReason = 'A transfer was found after the payment request closed. Review it before resolving the order; the customer was notified and no account was assigned.';
  await page.route('**/api/admin/payments*', (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ preparationCount: 0, payments: [{
      id: 'late-payment', status: 'DISPUTED', amount: 7, currency: 'USD', provider: 'DIRECT_WALLET',
      providerPaymentId: 'wallet:usdcpolygon:6999999', onchainTransferId: '137:0xhash:0x0',
      payAmount: '6.999999', payCurrency: 'usdcpolygon', network: 'Polygon', senderAddress: null,
      reviewReason, createdAt: new Date().toISOString(), confirmedAt: null, refundedAt: null,
      expiresAt: new Date().toISOString(), order: { id: 'closed-order', status: 'FAILED', reservedAccountId: null,
        product: { name: 'Beginner', size: 'K5', category: 'BEGINNER' } },
      customer: { id: 'customer-1', name: 'Trader', email: 'trader@example.invalid' },
    }] }),
  }));
  await page.goto('/admin/payments');
  await expect(page.getByRole('alert').filter({ hasText: reviewReason })).toBeVisible();
  await expect(page.getByText('On-chain transfer: 137:0xhash:0x0')).toBeVisible();
});
