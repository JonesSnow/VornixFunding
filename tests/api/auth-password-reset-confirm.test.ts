import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  getPrisma: vi.fn(),
  isMockModeEnabled: vi.fn(),
  hash: vi.fn(),
  consumeEmailOtp: vi.fn(),
  queueCustomerEmail: vi.fn(),
  deliverEmailOutboxMessage: vi.fn(),
}));

vi.mock('bcryptjs', () => ({ default: { hash: mocks.hash } }));
vi.mock('@/lib/prisma', () => ({
  getPrisma: mocks.getPrisma,
  isMockModeEnabled: mocks.isMockModeEnabled,
  PRISMA_TRANSACTION_OPTIONS: { maxWait: 10_000, timeout: 15_000 },
}));
vi.mock('@/lib/email/otp', () => ({ consumeEmailOtp: mocks.consumeEmailOtp }));
vi.mock('@/lib/email/outbox', () => ({
  queueCustomerEmail: mocks.queueCustomerEmail,
  deliverEmailOutboxMessage: mocks.deliverEmailOutboxMessage,
}));

import { POST } from '@/app/api/auth/password-reset/confirm/route';

const email = 'qa-customer@example.com';

function request(body: unknown) {
  return new NextRequest('http://localhost/api/auth/password-reset/confirm', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/auth/password-reset/confirm', () => {
  const user = { update: vi.fn() };
  const tx = { user };
  const prisma = { $transaction: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('NODE_ENV', 'development');
    mocks.getPrisma.mockReturnValue(prisma);
    mocks.isMockModeEnabled.mockReturnValue(false);
    mocks.hash.mockResolvedValue('new-bcrypt-hash');
    mocks.consumeEmailOtp.mockResolvedValue({ userId: 'customer-1' });
    mocks.queueCustomerEmail.mockResolvedValue('password-change-email');
    mocks.deliverEmailOutboxMessage.mockResolvedValue('sent');
    user.update.mockResolvedValue({ id: 'customer-1', email, name: 'QA Customer' });
    prisma.$transaction.mockImplementation(async (callback) => callback(tx));
  });

  afterEach(() => vi.unstubAllEnvs());

  it('updates the password and queues a customer notice after valid recovery', async () => {
    const response = await POST(request({ email, code: '123456', password: 'strong-temporary-password' }));

    expect(response.status).toBe(200);
    expect(mocks.consumeEmailOtp).toHaveBeenCalledWith(tx, { email, purpose: 'PASSWORD_RESET', code: '123456' });
    expect(user.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'customer-1', email },
      data: { password: 'new-bcrypt-hash' },
    }));
    expect(mocks.queueCustomerEmail).toHaveBeenCalledWith(tx, expect.objectContaining({
      to: email,
      subject: 'Your VORNIX password was changed',
    }));
    expect(mocks.deliverEmailOutboxMessage).toHaveBeenCalledWith('password-change-email');
  });

  it('rejects invalid or expired recovery codes', async () => {
    mocks.consumeEmailOtp.mockResolvedValue(null);

    const response = await POST(request({ email, code: '123456', password: 'strong-temporary-password' }));
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.error).toContain('invalid or expired');
    expect(user.update).not.toHaveBeenCalled();
  });

  it('returns only sanitized local diagnostics for unexpected failures', async () => {
    const error = Object.assign(new Error('database URL and request data must not be returned'), { code: 'P1001' });
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    prisma.$transaction.mockRejectedValue(error);

    const response = await POST(request({ email, code: '123456', password: 'strong-temporary-password' }));
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: 'Password recovery is temporarily unavailable.',
      diagnostic: { errorName: 'Error', prismaCode: 'P1001' },
    });
    expect(JSON.stringify(body)).not.toContain('database URL');
    expect(log).toHaveBeenCalledWith('Password reset confirmation failed', { errorName: 'Error', prismaCode: 'P1001' });
    log.mockRestore();
  });
});
