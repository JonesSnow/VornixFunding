import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { loadEnvConfig } from '@next/env';
import bcrypt from 'bcryptjs';
import { afterAll, beforeAll, expect, test } from '@playwright/test';

const suffix = randomUUID();
const adminEmail = `delete-admin-${suffix}@example.invalid`;
const adminPassword = `E2E-delete-${suffix.slice(0, 12)}!`;
const customerEmail = `delete-customer-${suffix}@example.invalid`;
let prisma: PrismaClient;
let adminId: string;
let customerId: string;
let ticketId: string;

beforeAll(async () => {
  loadEnvConfig(process.cwd());
  process.env.VORNIX_DATABASE_MODE = 'local';
  prisma = new PrismaClient({
    datasources: { db: { url: 'postgresql://vornix_app@127.0.0.1:55432/vornix_dev?schema=public' } },
  });
  await prisma.$connect();
  const [admin, customer] = await Promise.all([
    prisma.user.create({ data: {
      email: adminEmail, name: 'Delete Flow Admin', password: await bcrypt.hash(adminPassword, 12),
      emailVerified: new Date(), role: 'SUPER_ADMIN',
    }, select: { id: true } }),
    prisma.user.create({ data: {
      email: customerEmail, name: 'Delete Flow Customer', emailVerified: new Date(), role: 'CUSTOMER',
    }, select: { id: true } }),
  ]);
  adminId = admin.id;
  customerId = customer.id;
  const ticket = await prisma.supportTicket.create({ data: {
    customerId, subject: 'Disposable account check', description: 'Verify business history is retained.',
  }, select: { id: true } });
  ticketId = ticket.id;
});

afterAll(async () => {
  if (!prisma) return;
  if (ticketId) await prisma.supportTicket.deleteMany({ where: { id: ticketId } });
  if (adminId || customerId) {
    const ids = [adminId, customerId].filter(Boolean);
    await prisma.auditLog.deleteMany({ where: { userId: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
  }
  await prisma.$disconnect();
});

test('admin Delete removes customer access while retaining support history', async ({ page }) => {
  await page.goto('/public/login');
  await page.getByLabel('Email address').fill(adminEmail);
  await page.getByLabel('Password').fill(adminPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/admin\/dashboard$/);

  await page.goto('/admin/users');
  await page.getByPlaceholder('Search by email or name...').fill(customerEmail);
  const customerRow = page.locator('div.border-b').filter({ has: page.getByText(customerEmail, { exact: true }) }).first();
  const deleteButton = customerRow.getByRole('button', { name: 'Delete' });
  await expect(deleteButton).toBeVisible();
  page.once('dialog', (dialog) => dialog.accept());
  const deleteResponse = page.waitForResponse((response) =>
    response.url().includes('/api/admin/users?id=') && response.request().method() === 'DELETE');
  await deleteButton.click();
  expect((await deleteResponse).status()).toBe(200);
  await expect(page.getByText(customerEmail, { exact: true })).toHaveCount(0);

  const [customer, ticket] = await Promise.all([
    prisma.user.findUnique({ where: { id: customerId }, select: { email: true, password: true, emailVerified: true } }),
    prisma.supportTicket.findUnique({ where: { id: ticketId }, select: { customerId: true } }),
  ]);
  expect(customer?.email).toMatch(/@privacy\.invalid$/);
  expect(customer?.password).toBeNull();
  expect(customer?.emailVerified).toBeNull();
  expect(ticket?.customerId).toBe(customerId);
});
