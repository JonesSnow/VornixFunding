import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { afterAll, beforeAll, expect, test } from '@playwright/test';

const suffix = randomUUID();
const email = `session-revocation-${suffix}@example.invalid`;
const password = `E2E-revoke-${suffix.slice(0, 12)}!`;
const prisma = new PrismaClient({ datasources: { db: { url: 'postgresql://vornix_app@127.0.0.1:55432/vornix_dev?schema=public' } } });
let userId: string | undefined;

beforeAll(async () => {
  const user = await prisma.user.create({ data: {
    email, password: await bcrypt.hash(password, 10), name: 'Disposable Session QA', role: 'SUPER_ADMIN', emailVerified: new Date(),
  }, select: { id: true } });
  userId = user.id;
});
afterAll(async () => {
  if (userId) {
    await prisma.auditLog.deleteMany({ where: { userId } });
    await prisma.user.deleteMany({ where: { id: userId } });
  }
  await prisma.$disconnect();
});

test('password change revokes an existing admin cookie on both the API and rendered workspace', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/public/login');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/dashboard$/);
  expect((await page.request.get('/api/admin/dashboard')).status()).toBe(200);

  await prisma.user.update({ where: { id: userId! }, data: { password: await bcrypt.hash(`E2E-replacement-${suffix}`, 10) } });

  expect((await page.request.get('/api/admin/dashboard')).status()).toBe(401);
  await page.goto('/admin/dashboard');
  await expect(page).toHaveURL(/\/public\/login/);
  await expect(page.getByRole('heading', { name: 'Operations overview' })).toHaveCount(0);
});
