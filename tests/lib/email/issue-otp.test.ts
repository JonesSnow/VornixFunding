import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getPrisma: vi.fn(),
  isEmailDeliveryConfigured: vi.fn(),
  sendEmailMessage: vi.fn(),
  consumeRateLimit: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  getPrisma: mocks.getPrisma,
  PRISMA_TRANSACTION_OPTIONS: { maxWait: 1_000, timeout: 1_000 },
}));
vi.mock('@/lib/auth/rate-limit', () => ({ consumeRateLimit: mocks.consumeRateLimit }));
vi.mock('@/lib/email/mailer', () => ({
  isEmailDeliveryConfigured: mocks.isEmailDeliveryConfigured,
  sendEmailMessage: mocks.sendEmailMessage,
}));

import { issueEmailOtp } from '@/lib/email/otp';

describe('issuing email OTPs', () => {
  const tx = { emailOtp: { findUnique: vi.fn(), upsert: vi.fn() } };
  const prisma = { $transaction: vi.fn(), emailOtp: { deleteMany: vi.fn() } };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.EMAIL_OTP_SECRET = 'a-test-only-secret-that-is-at-least-32-characters';
    mocks.getPrisma.mockReturnValue(prisma);
    mocks.isEmailDeliveryConfigured.mockReturnValue(true);
    mocks.sendEmailMessage.mockResolvedValue(undefined);
    mocks.consumeRateLimit.mockResolvedValue({ status: 'allowed' });
    tx.emailOtp.findUnique.mockResolvedValue(null);
    tx.emailOtp.upsert.mockResolvedValue({ id: 'otp-1' });
    prisma.$transaction.mockImplementation((work: (transaction: typeof tx) => unknown) => work(tx));
  });

  it('limits repeated codes per address and purpose before creating a challenge', async () => {
    mocks.consumeRateLimit.mockResolvedValueOnce({ status: 'limited', retryAfterSeconds: 3_600 });

    await expect(issueEmailOtp({ email: 'Trader@example.com', purpose: 'SIGN_UP' })).resolves.toEqual({ status: 'rate_limited' });
    expect(mocks.consumeRateLimit).toHaveBeenCalledWith({
      scope: 'email-otp-sign-up', identity: 'trader@example.com', limit: 5, windowMs: 60 * 60 * 1000,
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(mocks.sendEmailMessage).not.toHaveBeenCalled();
  });

  it('caps total OTP mail delivery and fails closed when limiter storage is unavailable', async () => {
    mocks.consumeRateLimit.mockResolvedValueOnce({ status: 'allowed' }).mockResolvedValueOnce({ status: 'limited', retryAfterSeconds: 86_400 });

    await expect(issueEmailOtp({ email: 'trader@example.com', purpose: 'SIGN_IN' })).resolves.toEqual({ status: 'rate_limited' });
    expect(mocks.consumeRateLimit).toHaveBeenNthCalledWith(2, {
      scope: 'email-otp-global', identity: 'vornix', limit: 300, windowMs: 24 * 60 * 60 * 1000,
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(mocks.sendEmailMessage).not.toHaveBeenCalled();

    mocks.consumeRateLimit.mockReset().mockResolvedValue({ status: 'unavailable' });
    await expect(issueEmailOtp({ email: 'another@example.com', purpose: 'SIGN_UP' })).resolves.toEqual({ status: 'unavailable' });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('only sends a code after both rate-limit checks and the challenge write succeed', async () => {
    await expect(issueEmailOtp({ email: 'Trader@example.com', purpose: 'SIGN_UP' })).resolves.toEqual({ status: 'sent' });
    expect(prisma.$transaction).toHaveBeenCalledOnce();
    expect(mocks.sendEmailMessage).toHaveBeenCalledOnce();
  });
});
