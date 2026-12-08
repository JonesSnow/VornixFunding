import { randomUUID } from 'node:crypto';
import { PrismaClient, Role } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { expect, test, type Page } from '@playwright/test';

async function signIn(page: Page, email: string, password: string, destination: string) {
  await page.goto('/public/login');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(new RegExp(`${destination}$`));
}

test('support staff and the ticket owner can exchange private replies', async ({ page, browser, baseURL }) => {
  const prisma = new PrismaClient({
    datasources: { db: { url: 'postgresql://vornix_app@127.0.0.1:55432/vornix_dev?schema=public' } },
  });
  const suffix = randomUUID();
  const password = `Support-${suffix}!`;
  const hash = await bcrypt.hash(password, 12);
  const userIds: string[] = [];
  let ticketId: string | undefined;
  const staffContext = await browser.newContext({ baseURL });
  const outsiderContext = await browser.newContext({ baseURL });
  try {
    async function addUser(label: string, role: Role) {
      const user = await prisma.user.create({ data: {
        email: `${label}-${suffix}@example.invalid`, name: label, password: hash, role, emailVerified: new Date(),
      } });
      userIds.push(user.id);
      return user;
    }
    const owner = await addUser('support-owner', Role.CUSTOMER);
    const staff = await addUser('support-staff', Role.SUPPORT);
    const outsider = await addUser('support-outsider', Role.CUSTOMER);
    const subject = `Evaluation question ${suffix}`;
    const ticket = await prisma.supportTicket.create({ data: {
      customerId: owner.id, subject, description: 'When will the next stage be available?',
    } });
    ticketId = ticket.id;
    const endpoint = `/api/support/${ticket.id}/messages`;
    const origin = (url: string) => new URL(endpoint, url).toString();
    const staffPage = await staffContext.newPage();
    await signIn(staffPage, staff.email, password, '/admin/support');
    const adminTicket = staffPage.getByRole('article').filter({ hasText: subject });
    await adminTicket.getByRole('button', { name: 'View conversation' }).click();
    await adminTicket.getByLabel('Write a reply').fill('Your next stage starts after the MT5 check.');
    await adminTicket.getByRole('button', { name: 'Send reply' }).click();
    await expect(adminTicket.getByText('Your next stage starts after the MT5 check.')).toBeVisible();

    await signIn(page, owner.email, password, '/customer/dashboard');
    await page.goto('/customer/notifications');
    await expect(page.getByRole('heading', { name: 'Support team replied' })).toBeVisible();
    await page.goto('/customer/support');
    const ownerTicket = page.getByRole('article').filter({ hasText: subject });
    await ownerTicket.getByRole('button', { name: 'View conversation' }).click();
    await expect(ownerTicket.getByText('Your next stage starts after the MT5 check.')).toBeVisible();
    await ownerTicket.getByLabel('Write a reply').fill('Thanks for the update.');
    await ownerTicket.getByRole('button', { name: 'Send reply' }).click();
    await expect(ownerTicket.getByText('Thanks for the update.')).toBeVisible();
    await expect(ownerTicket.getByText(/open · normal priority/i)).toBeVisible();
    expect(await prisma.emailOutbox.count({ where: { recipientEmail: owner.email, subject: 'A reply to your VORNIX support request' } })).toBe(1);

    const outsiderPage = await outsiderContext.newPage();
    await signIn(outsiderPage, outsider.email, password, '/customer/dashboard');
    expect((await outsiderPage.request.get(origin(page.url()))).status()).toBe(404);
    expect((await outsiderPage.request.post(origin(page.url()), { data: { message: 'Unrelated request' } })).status()).toBe(404);
    await prisma.supportTicket.update({ where: { id: ticket.id }, data: { status: 'CLOSED' } });
    expect((await page.request.post(origin(page.url()), { data: { message: 'A late reply' } })).status()).toBe(409);
    expect(await prisma.supportMessage.count({ where: { ticketId: ticket.id } })).toBe(2);
  } finally {
    await staffContext.close();
    await outsiderContext.close();
    if (ticketId) {
      await prisma.emailOutbox.deleteMany({ where: { eventKey: { startsWith: `support:${ticketId}:` } } });
      await prisma.supportTicket.deleteMany({ where: { id: ticketId } });
    }
    await prisma.notification.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.auditLog.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  }
});
