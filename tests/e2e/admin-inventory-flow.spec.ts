import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { loadEnvConfig } from '@next/env';
import bcrypt from 'bcryptjs';
import { afterAll, beforeAll, expect, test } from '@playwright/test';

let prisma: PrismaClient;
let adminId: string | undefined;
let login: string;
let adminEmail: string;
let adminPassword: string;
const inventoryLogins: string[] = [];
const suffix = randomUUID();

beforeAll(async () => {
  loadEnvConfig(process.cwd());
  process.env.VORNIX_DATABASE_MODE = 'local';
  prisma = new PrismaClient({
    datasources: { db: { url: 'postgresql://vornix_app@127.0.0.1:55432/vornix_dev?schema=public' } },
  });
  await prisma.$connect();
  adminEmail = `inventory-admin-${suffix}@example.invalid`;
  adminPassword = `E2E-inventory-${suffix.slice(0, 12)}!`;
  const admin = await prisma.user.create({
    data: {
      email: adminEmail,
      name: 'Inventory Flow QA',
      password: await bcrypt.hash(adminPassword, 12),
      emailVerified: new Date(),
      role: 'SUPER_ADMIN',
    },
    select: { id: true },
  });
  adminId = admin.id;
  login = String(900_000_000 + Math.floor(Math.random() * 99_999_999));
  inventoryLogins.push(login);
});

afterAll(async () => {
  if (!prisma) return;
  if (inventoryLogins.length) {
    await prisma.mT5Account.deleteMany({ where: { login: { in: inventoryLogins }, server: 'XMGlobal-MT5 10' } });
  }
  if (adminId) {
    await prisma.auditLog.deleteMany({ where: { userId: adminId } });
    await prisma.user.deleteMany({ where: { id: adminId } });
  }
  await prisma.$disconnect();
});

test('admin can register matching demo stock without inventing an internal ID', async ({ page }) => {
  await page.goto('/public/login');
  await page.getByLabel('Email address').fill(adminEmail);
  await page.getByLabel('Password').fill(adminPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/admin\/dashboard$/);

  await page.goto('/admin/accounts');
  await expect(page.getByRole('heading', { name: 'MT5 demo inventory' })).toBeVisible();
  await page.getByLabel('Broker label').fill('XM Global Limited');
  await page.getByLabel('MT5 server').fill('XMGlobal-MT5 10');
  await page.getByLabel('MT5 login').fill(login);
  await page.getByLabel('MT5 demo password').fill('test-only-demo-password');
  await page.getByLabel('Programme category', { exact: true }).selectOption('BEGINNER');
  await page.getByLabel('Account size', { exact: true }).selectOption('K5');
  await page.getByLabel('Account currency', { exact: true }).fill('USD');
  await expect(page.getByText('For $5K, the MT5 balance must be USD 5,000.00 at first verification.')).toBeVisible();
  await page.getByLabel('Leverage (optional)').fill('1000');
  await page.getByRole('button', { name: 'Save as pending verification' }).click();

  await expect(page.getByText(/Demo account saved\. Start a health check/)).toBeVisible();
  const row = page.getByRole('row').filter({ hasText: login });
  await expect(row).toContainText('Pending verification');
  await expect(row).toContainText(/MT5-[0-9a-f-]{36}/i);
  await expect(row.getByRole('button', { name: 'Start health check' })).toBeVisible();
});

test('admin inventory summary exposes every stock status and filters the account list', async ({ page }) => {
  const statuses = [
    'PENDING_VERIFICATION',
    'AVAILABLE',
    'RESERVED',
    'ASSIGNED',
    'UNHEALTHY',
    'SUSPENDED',
    'RETIRED',
  ] as const;
  const statusLabels = {
    PENDING_VERIFICATION: 'Pending verification',
    AVAILABLE: 'Available',
    RESERVED: 'Reserved',
    ASSIGNED: 'Assigned',
    UNHEALTHY: 'Needs attention',
    SUSPENDED: 'Suspended',
    RETIRED: 'Retired',
  } as const;
  const existingAccounts = await prisma.mT5Account.findMany({ select: { status: true } });
  const testAccounts = statuses.map((status, index) => {
    const accountLogin = String(800_000_000 + Math.floor(Math.random() * 99_999_999) + index);
    inventoryLogins.push(accountLogin);
    return {
      accountId: `QA-${suffix}-${status}`,
      broker: 'QA Demo Broker',
      server: 'XMGlobal-MT5 10',
      login: accountLogin,
      size: 'K5' as const,
      category: 'BEGINNER' as const,
      currency: 'USD',
      status,
      verificationNote: status === 'UNHEALTHY'
        ? 'The demo account balance does not match its registered account size. Detected USD 9,500.00; expected USD 10,000.00 for $10K.'
        : null,
    };
  });
  await prisma.mT5Account.createMany({ data: testAccounts });

  await page.goto('/public/login');
  await page.getByLabel('Email address').fill(adminEmail);
  await page.getByLabel('Password').fill(adminPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/admin\/dashboard$/);
  const saleReadyMetric = page.locator('dt').filter({ hasText: 'Sale-ready accounts' }).locator('xpath=following-sibling::dd');
  await expect(saleReadyMetric).toHaveText('0');

  await page.goto('/admin/accounts');
  await expect(page.getByRole('heading', { name: 'MT5 demo inventory' })).toBeVisible();
  const totalCount = existingAccounts.length + statuses.length;
  await expect(page.getByRole('button', { name: new RegExp(`Registered.*${totalCount}`) })).toBeVisible();
  for (const status of statuses) {
    const statusCount = existingAccounts.filter((account) => account.status === status).length + 1;
    await expect(page.getByRole('button', { name: new RegExp(`${statusLabels[status]}.*${statusCount}`) })).toBeVisible();
  }

  const unhealthyCount = existingAccounts.filter((account) => account.status === 'UNHEALTHY').length + 1;
  await page.getByRole('button', { name: new RegExp(`Needs attention.*${unhealthyCount}`) }).click();
  const unhealthyRow = page.getByRole('row').filter({ hasText: testAccounts[4].login });
  await expect(unhealthyRow).toContainText('Needs attention');
  await expect(unhealthyRow).toContainText('Detected USD 9,500.00; expected USD 10,000.00 for $10K.');
  await expect(page.getByText(`Showing ${unhealthyCount} of ${totalCount} accounts`)).toBeVisible();

  await page.getByLabel('Filter by programme category').selectOption('PRO');
  await expect(page.getByText(`Showing 0 of ${totalCount} accounts`)).toBeVisible();
  await page.getByRole('button', { name: new RegExp(`Registered.*${totalCount}`) }).click();
  await expect(page.getByText(`Showing ${totalCount} of ${totalCount} accounts`)).toBeVisible();
});

test('admin can requeue an unhealthy account and the action is persisted in the audit log', async ({ page }) => {
  const unhealthyLogin = String(700_000_000 + Math.floor(Math.random() * 99_999_999));
  inventoryLogins.push(unhealthyLogin);
  const account = await prisma.mT5Account.create({
    data: {
      accountId: `MT5-${randomUUID()}`,
      broker: 'QA Demo Broker',
      server: 'XMGlobal-MT5 10',
      login: unhealthyLogin,
      size: 'K5',
      category: 'BEGINNER',
      currency: 'USD',
      accountMode: 'DEMO',
      monitoringStatus: 'ERROR',
      status: 'UNHEALTHY',
      verificationNote: 'QA account requires a fresh terminal check.',
    },
    select: { id: true, accountId: true },
  });

  await page.goto('/public/login');
  await page.getByLabel('Email address').fill(adminEmail);
  await page.getByLabel('Password').fill(adminPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/admin\/dashboard$/);
  await page.goto('/admin/accounts');

  const row = page.getByRole('row').filter({ hasText: unhealthyLogin });
  await expect(row).toContainText('Needs attention');
  await row.getByRole('button', { name: 'Recheck health' }).click();

  await expect(page.getByText(/Health check queued/)).toBeVisible();
  await expect(row).toContainText('Pending verification');
  await expect(row).toContainText('MT5 unverified · starting');
  await expect(row).toContainText('Queued for verification by the local MT5 desktop agent.');

  const persisted = await prisma.mT5Account.findUnique({ where: { id: account.id } });
  expect(persisted).toMatchObject({
    status: 'PENDING_VERIFICATION',
    accountMode: 'UNVERIFIED',
    monitoringStatus: 'STARTING',
    verificationNote: 'Queued for verification by the local MT5 desktop agent.',
  });
  const audit = await prisma.auditLog.findFirst({
    where: { userId: adminId, action: 'QUEUE_MT5_ACCOUNT_VERIFICATION', resourceId: account.id },
    select: { details: true },
  });
  expect(audit?.details).toMatchObject({ result: 'QUEUED', previousStatus: 'UNHEALTHY' });
});

