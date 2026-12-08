import type { Prisma, PrismaClient } from '@prisma/client';
import { EmailOutboxStatus } from '@prisma/client';
import { getPrisma } from '@/lib/prisma';
import { isEmailDeliveryConfigured, sendEmailMessage } from './mailer';
import { buildBrandedEmail } from './templates';
import { shouldStartEmailOutboxWorker, startEmailOutboxWorker } from './outbox-worker';
import { decryptCredential, encryptCredential } from '@/lib/monitoring/credentials';

type EmailWriter = Pick<Prisma.TransactionClient, 'emailOutbox'> | Pick<PrismaClient, 'emailOutbox'>;

export type QueueEmailInput = {
  to: string;
  name?: string | null;
  eventKey: string;
  subject: string;
  title: string;
  paragraphs: string[];
  action?: { label: string; url: string };
};

export async function queueCustomerEmail(writer: EmailWriter, input: QueueEmailInput): Promise<string> {
  const content = buildBrandedEmail(input.title, input.paragraphs, input.action);
  const containsTradingPassword = content.text.includes('Master password:');
  const entry = await writer.emailOutbox.upsert({
    where: { eventKey: input.eventKey },
    create: {
      recipientEmail: input.to.trim().toLowerCase(),
      recipientName: input.name ?? null,
      eventKey: input.eventKey,
      subject: input.subject,
      textBody: containsTradingPassword ? `enc:${encryptCredential(content.text)}` : content.text,
      htmlBody: containsTradingPassword && content.html ? `enc:${encryptCredential(content.html)}` : content.html,
    },
    update: {},
    select: { id: true },
  });
  return entry.id;
}

export async function deliverEmailOutboxMessage(id: string): Promise<'sent' | 'pending' | 'skipped'> {
  const prisma = getPrisma();
  if (!prisma || !isEmailDeliveryConfigured()) return 'pending';

  try {
    const now = new Date();
    const staleSendingBefore = new Date(now.getTime() - 10 * 60 * 1000);
    await prisma.emailOutbox.updateMany({
      where: { id, status: EmailOutboxStatus.SENDING, updatedAt: { lt: staleSendingBefore } },
      data: { status: EmailOutboxStatus.PENDING, nextAttemptAt: now },
    });

    const claim = await prisma.emailOutbox.updateMany({
      where: { id, status: EmailOutboxStatus.PENDING, nextAttemptAt: { lte: now } },
      data: { status: EmailOutboxStatus.SENDING, attempts: { increment: 1 } },
    });
    if (claim.count !== 1) return 'skipped';

    const entry = await prisma.emailOutbox.findUnique({ where: { id } });
    if (!entry) return 'skipped';

    const encryptedCredentials = entry.textBody.startsWith('enc:');
    const textBody = encryptedCredentials ? decryptCredential(entry.textBody.slice(4)) : entry.textBody;
    const htmlBody = entry.htmlBody?.startsWith('enc:') ? decryptCredential(entry.htmlBody.slice(4)) : entry.htmlBody;

    try {
      await sendEmailMessage({
        to: entry.recipientEmail,
        subject: entry.subject,
        text: textBody,
        ...(htmlBody ? { html: htmlBody } : {}),
      });
    } catch {
      const attempts = entry.attempts;
      const failed = attempts >= 5;
      const delayMs = Math.min(60 * 60 * 1000, 30_000 * 2 ** Math.max(0, attempts - 1));
      await prisma.emailOutbox.update({
        where: { id },
        data: {
          status: failed ? EmailOutboxStatus.FAILED : EmailOutboxStatus.PENDING,
          nextAttemptAt: new Date(Date.now() + delayMs),
          lastError: 'SMTP_DELIVERY_FAILED',
        },
      });
      return 'pending';
    }
    await prisma.emailOutbox.update({
      where: { id },
      data: {
        status: EmailOutboxStatus.SENT,
        sentAt: new Date(),
        lastError: null,
        ...(encryptedCredentials || textBody.includes('Master password:') ? {
          textBody: 'Trading account credentials were emailed and removed from VORNIX records after delivery.',
          htmlBody: null,
        } : {}),
      },
    });
    return 'sent';
  } catch {
    // A claim or status write can fail after the caller's business transaction committed.
    // The worker returns abandoned SENDING claims to PENDING after the lease expires.
    console.error('[VORNIX] Email delivery deferred after an outbox database error.');
    return 'pending';
  }
}

export async function deliverPendingEmailOutbox(limit = 20): Promise<{ sent: number; pending: number; skipped: number }> {
  const prisma = getPrisma();
  if (!prisma) return { sent: 0, pending: 0, skipped: 0 };
  const boundedLimit = Math.min(Math.max(1, Math.trunc(limit)), 100);
  const now = new Date();
  await prisma.emailOutbox.updateMany({
    where: { status: EmailOutboxStatus.SENDING, updatedAt: { lt: new Date(now.getTime() - 10 * 60 * 1000) } },
    data: { status: EmailOutboxStatus.PENDING, nextAttemptAt: now },
  });
  const due = await prisma.emailOutbox.findMany({
    where: { status: EmailOutboxStatus.PENDING, nextAttemptAt: { lte: now } },
    orderBy: { createdAt: 'asc' },
    take: boundedLimit,
    select: { id: true },
  });
  const counts = { sent: 0, pending: 0, skipped: 0 };
  for (const entry of due) counts[await deliverEmailOutboxMessage(entry.id)] += 1;
  return counts;
}

if (shouldStartEmailOutboxWorker()) startEmailOutboxWorker(deliverPendingEmailOutbox);
