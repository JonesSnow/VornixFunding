import { beforeEach, describe, expect, it, vi } from 'vitest';
import { deliverEmailOutboxMessage, deliverPendingEmailOutbox, queueCustomerEmail } from '@/lib/email/outbox';
import { decryptCredential, encryptCredential } from '@/lib/monitoring/credentials';

const mocks = vi.hoisted(() => ({
  getPrisma: vi.fn(),
  isEmailDeliveryConfigured: vi.fn(() => true),
  sendEmailMessage: vi.fn(),
  shouldStartEmailOutboxWorker: vi.fn(() => false),
  startEmailOutboxWorker: vi.fn(),
  emailOutbox: { updateMany: vi.fn(), findUnique: vi.fn(), update: vi.fn(), findMany: vi.fn() },
}));

vi.mock('@/lib/prisma', () => ({ getPrisma: mocks.getPrisma }));
vi.mock('@/lib/email/mailer', () => ({
  isEmailDeliveryConfigured: mocks.isEmailDeliveryConfigured,
  sendEmailMessage: mocks.sendEmailMessage,
}));
vi.mock('@/lib/email/outbox-worker', () => ({
  shouldStartEmailOutboxWorker: mocks.shouldStartEmailOutboxWorker,
  startEmailOutboxWorker: mocks.startEmailOutboxWorker,
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getPrisma.mockReturnValue({ emailOutbox: mocks.emailOutbox });
  mocks.emailOutbox.updateMany.mockResolvedValue({ count: 0 });
  mocks.emailOutbox.findMany.mockResolvedValue([]);
});

describe('email outbox recovery', () => {
  it('encrypts a trading password while queued and decrypts it only for delivery', async () => {
    const previousKey = process.env.CREDENTIAL_ENCRYPTION_KEY;
    process.env.CREDENTIAL_ENCRYPTION_KEY = '1'.repeat(64);
    try {
      const upsert = vi.fn().mockResolvedValue({ id: 'email-1' });
      expect(await queueCustomerEmail({ emailOutbox: { upsert } } as never, {
        to: 'trader@example.test', eventKey: 'account-assigned-1', subject: 'Account assigned',
        title: 'Account assigned', paragraphs: ['MT5 login: 12345. Master password: example-secret.'],
      })).toBe('email-1');

      const stored = upsert.mock.calls[0][0].create;
      expect(stored.textBody).toMatch(/^enc:v1:/);
      expect(stored.htmlBody).toMatch(/^enc:v1:/);
      expect(JSON.stringify(stored)).not.toContain('example-secret');
      expect(decryptCredential(stored.textBody.slice(4))).toContain('example-secret');

      mocks.emailOutbox.updateMany.mockResolvedValueOnce({ count: 0 }).mockResolvedValueOnce({ count: 1 });
      mocks.emailOutbox.findUnique.mockResolvedValueOnce({ ...stored, id: 'email-1', attempts: 1 });
      mocks.emailOutbox.update.mockResolvedValueOnce({});
      expect(await deliverEmailOutboxMessage('email-1')).toBe('sent');
      expect(mocks.sendEmailMessage).toHaveBeenCalledWith(expect.objectContaining({
        text: expect.stringContaining('example-secret'),
        html: expect.stringContaining('example-secret'),
      }));
      expect(mocks.emailOutbox.update).toHaveBeenCalledWith({
        where: { id: 'email-1' },
        data: expect.objectContaining({ status: 'SENT', htmlBody: null, textBody: expect.not.stringContaining('example-secret') }),
      });
    } finally {
      if (previousKey === undefined) delete process.env.CREDENTIAL_ENCRYPTION_KEY;
      else process.env.CREDENTIAL_ENCRYPTION_KEY = previousKey;
    }
  });

  it('keeps encrypted credentials queued for an SMTP retry', async () => {
    const previousKey = process.env.CREDENTIAL_ENCRYPTION_KEY;
    process.env.CREDENTIAL_ENCRYPTION_KEY = '1'.repeat(64);
    try {
      mocks.emailOutbox.updateMany.mockResolvedValueOnce({ count: 0 }).mockResolvedValueOnce({ count: 1 });
      mocks.emailOutbox.findUnique.mockResolvedValueOnce({
        id: 'email-1', recipientEmail: 'trader@example.test', subject: 'Account assigned',
        textBody: `enc:${encryptCredential('Master password: example-secret.')}`, htmlBody: null, attempts: 1,
      });
      mocks.sendEmailMessage.mockRejectedValueOnce(new Error('SMTP unavailable'));
      mocks.emailOutbox.update.mockResolvedValueOnce({});
      expect(await deliverEmailOutboxMessage('email-1')).toBe('pending');
      expect(mocks.emailOutbox.update).toHaveBeenCalledWith({
        where: { id: 'email-1' },
        data: expect.objectContaining({ status: 'PENDING', lastError: 'SMTP_DELIVERY_FAILED' }),
      });
    } finally {
      if (previousKey === undefined) delete process.env.CREDENTIAL_ENCRYPTION_KEY;
      else process.env.CREDENTIAL_ENCRYPTION_KEY = previousKey;
    }
  });

  it('defers a database claim error so a committed business action can still succeed', async () => {
    mocks.emailOutbox.updateMany.mockResolvedValueOnce({ count: 0 }).mockRejectedValueOnce(new Error('Database temporarily unavailable'));

    expect(await deliverEmailOutboxMessage('email-1')).toBe('pending');
    expect(mocks.sendEmailMessage).not.toHaveBeenCalled();
  });

  it('returns messages abandoned in SENDING to the due queue after the claim lease expires', async () => {
    mocks.emailOutbox.findMany.mockResolvedValueOnce([{ id: 'email-1' }]);
    mocks.emailOutbox.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 }).mockResolvedValueOnce({ count: 1 });
    mocks.emailOutbox.findUnique.mockResolvedValueOnce({
      id: 'email-1', recipientEmail: 'trader@example.test', subject: 'Account ready', textBody: 'Your account is ready', htmlBody: null, attempts: 1,
    });
    mocks.emailOutbox.update.mockResolvedValueOnce({});

    expect(await deliverPendingEmailOutbox()).toEqual({ sent: 1, pending: 0, skipped: 0 });

    expect(mocks.emailOutbox.updateMany).toHaveBeenCalledWith({
      where: { status: 'SENDING', updatedAt: { lt: expect.any(Date) } },
      data: { status: 'PENDING', nextAttemptAt: expect.any(Date) },
    });
    expect(mocks.sendEmailMessage).toHaveBeenCalledWith(expect.objectContaining({ to: 'trader@example.test' }));
  });

  it('does not mislabel an accepted SMTP message as an SMTP failure if recording SENT fails', async () => {
    mocks.emailOutbox.updateMany.mockResolvedValueOnce({ count: 0 }).mockResolvedValueOnce({ count: 1 });
    mocks.emailOutbox.findUnique.mockResolvedValueOnce({
      id: 'email-1', recipientEmail: 'trader@example.test', subject: 'Account ready', textBody: 'Your account is ready', htmlBody: null, attempts: 1,
    });
    mocks.emailOutbox.update.mockRejectedValueOnce(new Error('Database temporarily unavailable'));

    expect(await deliverEmailOutboxMessage('email-1')).toBe('pending');
    expect(mocks.sendEmailMessage).toHaveBeenCalledTimes(1);
    expect(mocks.emailOutbox.update).toHaveBeenCalledTimes(1);
  });

  it('removes a trading password from the stored message after SMTP accepts it', async () => {
    mocks.emailOutbox.updateMany.mockResolvedValueOnce({ count: 0 }).mockResolvedValueOnce({ count: 1 });
    mocks.emailOutbox.findUnique.mockResolvedValueOnce({
      id: 'email-1', recipientEmail: 'trader@example.test', subject: 'Account assigned',
      textBody: 'MT5 login: 12345. Master password: example-secret.', htmlBody: '<p>Master password: example-secret.</p>', attempts: 1,
    });
    mocks.emailOutbox.update.mockResolvedValueOnce({});

    expect(await deliverEmailOutboxMessage('email-1')).toBe('sent');
    expect(mocks.sendEmailMessage).toHaveBeenCalledWith(expect.objectContaining({
      text: expect.stringContaining('example-secret'),
    }));
    expect(mocks.emailOutbox.update).toHaveBeenCalledWith({
      where: { id: 'email-1' },
      data: expect.objectContaining({ status: 'SENT', htmlBody: null, textBody: expect.not.stringContaining('example-secret') }),
    });
  });
});
