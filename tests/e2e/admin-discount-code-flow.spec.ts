import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { loadEnvConfig } from '@next/env';
import bcrypt from 'bcryptjs';
import { afterAll, beforeAll, expect, test } from '@playwright/test';

let prisma: PrismaClient;
let adminId: string | undefined;
let adminEmail: string;
let adminPassword: string;
let traderId: string | undefined;
let traderEmail: string;
let traderPassword: string;
let couponOwnedByTest = false;
const suffix = randomUUID();
const submittedCode = process.env.VORNIX_E2E_COUPON?.trim() || `vornix-flow-${suffix.slice(0, 8)}`;
const normalizedCode = submittedCode.toUpperCase();
const customCoupon = Boolean(process.env.VORNIX_E2E_COUPON?.trim());

beforeAll(async () => {
  loadEnvConfig(process.cwd());
  process.env.VORNIX_DATABASE_MODE = 'local';
  prisma = new PrismaClient({
    datasources: { db: { url: 'postgresql://vornix_app@127.0.0.1:55432/vornix_dev?schema=public' } },
  });
  await prisma.$connect();
  if (await prisma.discountCode.findUnique({ where: { code: normalizedCode }, select: { id: true } })) {
    throw new Error(`Refusing to replace an existing coupon in the isolated browser-test database: ${normalizedCode}`);
  }
  couponOwnedByTest = true;
  adminEmail = `discount-admin-${suffix}@example.invalid`;
  adminPassword = `E2E-discount-${suffix.slice(0, 12)}!`;
  const admin = await prisma.user.create({
    data: {
      email: adminEmail,
      name: 'Discount Flow QA',
      password: await bcrypt.hash(adminPassword, 12),
      emailVerified: new Date(),
      role: 'SUPER_ADMIN',
    },
    select: { id: true },
  });
  adminId = admin.id;
  traderEmail = `discount-trader-${suffix}@example.invalid`;
  traderPassword = `E2E-trader-${suffix.slice(0, 12)}!`;
  const trader = await prisma.user.create({ data: {
    email: traderEmail, name: 'Discount Test Trader', password: await bcrypt.hash(traderPassword, 12),
    emailVerified: new Date(), role: 'CUSTOMER',
  }, select: { id: true } });
  traderId = trader.id;
});

afterAll(async () => {
  if (!prisma) return;
  if (traderId) {
    const orders = await prisma.order.findMany({ where: { customerId: traderId }, select: { id: true } });
    const ids = orders.map(({ id }) => id);
    await prisma.discountRedemption.deleteMany({ where: { orderId: { in: ids } } });
    await prisma.payment.deleteMany({ where: { orderId: { in: ids } } });
    await prisma.order.deleteMany({ where: { customerId: traderId } });
    await prisma.notification.deleteMany({ where: { userId: traderId } });
    await prisma.auditLog.deleteMany({ where: { userId: traderId } });
    await prisma.emailOutbox.deleteMany({ where: { recipientEmail: traderEmail } });
    await prisma.user.delete({ where: { id: traderId } });
  }
  if (adminId) await prisma.auditLog.deleteMany({ where: { userId: adminId } });
  if (couponOwnedByTest) await prisma.discountCode.deleteMany({ where: { code: normalizedCode } });
  if (adminId) {
    await prisma.user.deleteMany({ where: { id: adminId } });
  }
  await prisma.$disconnect();
});

test('admin activates a 100% code and a trader redeems it into a persisted complimentary order', async ({ page, browser }) => {
  test.setTimeout(90_000);
  // Use a catalogue row with no sale-ready stock so this browser run can't reserve an operator's account.
  const products = await prisma.product.findMany({
    where: { category: 'BEGINNER', isPublished: true, archivedAt: null },
    select: { id: true, size: true, currency: true, price: true }, orderBy: { price: customCoupon ? 'asc' : 'desc' },
  });
  const offers = [];
  for (const product of products) {
    if (await prisma.mT5Account.count({ where: { category: 'BEGINNER', size: product.size, currency: product.currency, status: 'AVAILABLE' } }) === 0) offers.push(product);
  }
  const offer = offers[0];
  if (!offer) throw new Error('This test requires one published local Beginner offer without an AVAILABLE account.');
  await page.goto('/public/login');
  await page.getByLabel('Email address').fill(adminEmail);
  await page.getByLabel('Password').fill(adminPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/admin\/dashboard$/, { timeout: 20_000 });

  await page.goto('/admin/discount-codes');
  await expect(page.getByRole('heading', { name: 'Discount codes' })).toBeVisible();
  await page.getByLabel('Code', { exact: true }).fill(submittedCode);
  await page.getByLabel('Offer type').selectOption('PERCENTAGE');
  await page.getByLabel('Percent off').fill('100');
  if (!customCoupon) {
    await page.getByLabel('Program category').selectOption('BEGINNER');
    await page.getByLabel('Total uses').fill('5');
  }
  await page.getByLabel('Uses per customer').fill('1');
  await page.getByRole('button', { name: 'Create inactive code' }).click();

  const codeEntry = page.locator('article').filter({ hasText: normalizedCode });
  await expect(page.locator('[role="status"]').filter({ hasText: `${normalizedCode} was created inactive` })).toBeVisible();
  await expect(codeEntry.getByText('100% off')).toBeVisible();
  await expect(codeEntry.getByRole('button', { name: 'Activate' })).toBeVisible();
  const createdCode = await prisma.discountCode.findUnique({ where: { code: normalizedCode }, select: { id: true } });
  expect(createdCode).not.toBeNull();
  if (!createdCode) throw new Error('Created discount code was not persisted');

  await codeEntry.getByRole('button', { name: 'Activate' }).click();
  await expect(page.locator('[role="status"]').filter({ hasText: `${normalizedCode} is now active` })).toBeVisible();
  await expect(codeEntry.getByRole('button', { name: 'Deactivate' })).toBeVisible();

  const [storedCode, auditCount] = await Promise.all([
    prisma.discountCode.findUnique({ where: { id: createdCode.id }, select: { isActive: true, kind: true, value: true, maxRedemptions: true, maxRedemptionsPerCustomer: true, productCategory: true } }),
    prisma.auditLog.count({ where: { userId: adminId, resourceId: createdCode.id } }),
  ]);
  expect(storedCode).toMatchObject({
    isActive: true,
    kind: 'PERCENTAGE',
    maxRedemptions: customCoupon ? null : 5,
    maxRedemptionsPerCustomer: 1,
    productCategory: customCoupon ? null : 'BEGINNER',
  });
  expect(Number(storedCode?.value)).toBe(100);
  expect(auditCount).toBe(2);

  const customerContext = await browser.newContext();
  try {
    const customer = await customerContext.newPage();
    await customer.goto(new URL('/', page.url()).href);
    await expect(customer.getByRole('heading', { name: /Make trading your profession/i })).toBeVisible();
    await customer.getByRole('link', { name: /Explore programmes/i }).click();
    await expect(customer).toHaveURL(/\/public\/products$/);
    await customer.goto(new URL('/public/products?productId=' + offer.id, page.url()).href);
    await customer.getByRole('link', { name: /sign in to buy this account/i }).first().click();
    await customer.getByLabel('Email address').fill(traderEmail);
    await customer.getByLabel('Password').fill(traderPassword);
    await customer.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(customer).toHaveURL(/\/customer\/checkout\?productId=/, { timeout: 20_000 });
    const partial = 'PARTIAL-' + suffix.slice(0, 8).toUpperCase();
    await prisma.discountCode.create({ data: { code: partial, value: 50, kind: 'PERCENTAGE', isActive: true, maxRedemptionsPerCustomer: 1 } });
    try {
      await customer.getByLabel('Discount code').fill(partial);
      await customer.getByRole('button', { name: 'Apply', exact: true }).click();
      await expect(customer.getByRole('status').filter({ hasText: partial + ' applied' })).toBeVisible();
      await expect(customer.getByRole('button', { name: 'Confirm complimentary order' })).toHaveCount(0);
      await customer.getByLabel('Discount code').fill(submittedCode);
      await customer.getByRole('button', { name: 'Apply', exact: true }).click();
      await expect(customer.getByRole('button', { name: 'Confirm complimentary order' })).toBeEnabled();
      await expect(customer.getByLabel('Your sending wallet address')).toHaveCount(0);
      await customer.getByRole('button', { name: 'Confirm complimentary order' }).click();
      await expect(customer.getByRole('heading', { name: 'Complimentary order confirmed' })).toBeVisible();
      await customer.getByRole('link', { name: 'View purchases' }).click();
      await expect(customer).toHaveURL(/\/customer\/payments$/);
      const order = await prisma.order.findFirst({ where: { customerId: traderId, productId: offer.id }, include: { payments: true, discountRedemption: true } });
      expect(order?.status).toBe('PAID');
      expect(order?.amount.toString()).toBe('0');
      expect(order?.payments).toEqual([expect.objectContaining({ provider: 'PROMO_CODE', status: 'COMPLETED' })]);
      expect(order?.discountRedemption?.codeId).toBe(createdCode.id);
      expect(await prisma.discountCode.findUnique({ where: { id: createdCode.id }, select: { redeemedCount: true } })).toEqual({ redeemedCount: 1 });
      if (!order) throw new Error('The complimentary order was not created.');
      await page.goto('/admin/payments');
      const adminOrder = page.locator('article').filter({ hasText: order.id });
      await expect(page.getByRole('heading', { name: 'Orders & payment ledger' })).toBeVisible();
      await expect(adminOrder).toContainText('Complimentary code · completed');
      await expect(adminOrder).toContainText('Account preparation');
      await expect(adminOrder).toContainText(`Add matching verified stock · BEGINNER / ${offer.size}`);
    } finally {
      await prisma.discountCode.delete({ where: { code: partial } });
    }
  } finally {
    await customerContext.close();
  }

  await page.goto('/admin/discount-codes');
  const refreshedCodeEntry = page.locator('article').filter({ hasText: normalizedCode });
  await refreshedCodeEntry.getByRole('button', { name: 'Deactivate' }).click();
  await expect(page.getByRole('status').filter({ hasText: `${normalizedCode} is now inactive` })).toBeVisible();
  expect(await prisma.discountCode.findUnique({ where: { code: normalizedCode }, select: { isActive: true } })).toEqual({ isActive: false });

  await refreshedCodeEntry.getByRole('button', { name: 'Remove' }).click();
  await expect(refreshedCodeEntry.getByText(/existing orders and audit history stay intact/i)).toBeVisible();
  await refreshedCodeEntry.getByRole('button', { name: 'Confirm remove' }).click();
  await expect(page.getByRole('status').filter({ hasText: `${normalizedCode} was archived` })).toBeVisible();
  expect(await prisma.discountCode.findUnique({ where: { code: normalizedCode }, select: { archivedAt: true, isActive: true } })).toEqual({ archivedAt: expect.any(Date), isActive: false });
  expect(await prisma.discountRedemption.count({ where: { codeId: createdCode.id } })).toBe(1);
  await page.getByRole('button', { name: 'Archived' }).click();
  await expect(page.locator('article').filter({ hasText: normalizedCode })).toBeVisible();

  await page.getByRole('button', { name: 'Current' }).click();
  const unusedCode = `UNUSED-${suffix.slice(0, 8)}`.toUpperCase();
  await page.getByLabel('Code', { exact: true }).fill(unusedCode);
  await page.getByLabel('Percent off').fill('10');
  await page.getByRole('button', { name: 'Create inactive code' }).click();
  const unusedEntry = page.locator('article').filter({ hasText: unusedCode });
  await unusedEntry.getByRole('button', { name: 'Remove' }).click();
  await expect(unusedEntry.getByText(/deleted permanently/i)).toBeVisible();
  await unusedEntry.getByRole('button', { name: 'Confirm remove' }).click();
  await expect(page.getByRole('status').filter({ hasText: `${unusedCode} was deleted` })).toBeVisible();
  expect(await prisma.discountCode.findUnique({ where: { code: unusedCode } })).toBeNull();
});
