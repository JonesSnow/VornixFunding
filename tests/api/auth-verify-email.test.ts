import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  getPrisma: vi.fn(),
  isMockModeEnabled: vi.fn(),
  consumeEmailOtp: vi.fn(),
  queueCustomerEmail: vi.fn(),
  deliverEmailOutboxMessage: vi.fn(),
}));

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

import { POST } from '@/app/api/auth/verify-email/route';

const email = 'qa-customer@example.com';

function request(body: unknown) {
  return new NextRequest('http://localhost/api/auth/verify-email', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/auth/verify-email', () => {
  const user = { create: vi.fn() };
  const tx = { user };
  const prisma = { $transaction: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('NODE_ENV', 'development');
    mocks.getPrisma.mockReturnValue(prisma);
    mocks.isMockModeEnabled.mockReturnValue(false);
    mocks.consumeEmailOtp.mockResolvedValue({ name: 'QA Customer', passwordHash: 'bcrypt-hash' });
    mocks.queueCustomerEmail.mockResolvedValue('welcome-email-id');
    mocks.deliverEmailOutboxMessage.mockResolvedValue('sent');
    user.create.mockResolvedValue({ id: 'customer-1', email, name: 'QA Customer', role: 'CUSTOMER', createdAt: new Date('2026-11-13T00:00:00Z') });
    prisma.$transaction.mockImplementation(async (callback) => callback(tx));
  });

  afterEach(() => vi.unstubAllEnvs());

  it('creates the customer and queues the welcome message after valid email verification', async () => {
    const response = await POST(request({ email, code: '123456' }));

    expect(response.status).toBe(201);
    expect(mocks.consumeEmailOtp).toHaveBeenCalledWith(tx, { email, purpose: 'SIGN_UP', code: '123456' });
    expect(user.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ email, password: 'bcrypt-hash', role: 'CUSTOMER' }),
    }));
    expect(mocks.queueCustomerEmail).toHaveBeenCalledWith(tx, expect.objectContaining({
      to: email,
      eventKey: 'user:customer-1:welcome',
    }));
    const welcomeMessage = mocks.queueCustomerEmail.mock.calls[0]?.[1];
    expect(welcomeMessage.paragraphs.join(' ')).toMatch(/verified your email during account creation.*future sign-ins.*email and password/i);
    expect(welcomeMessage.paragraphs.join(' ')).not.toMatch(/code each time you sign in/i);
    expect(mocks.deliverEmailOutboxMessage).toHaveBeenCalledWith('welcome-email-id');
  });

  it('rejects an invalid or expired code without creating a customer', async () => {
    mocks.consumeEmailOtp.mockResolvedValue(null);

    const response = await POST(request({ email, code: '123456' }));
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.error).toContain('invalid or expired');
    expect(user.create).not.toHaveBeenCalled();
  });

  it('returns only sanitized local diagnostics for unexpected failures', async () => {
    const error = Object.assign(new Error('database URL and request data must not be returned'), { code: 'P1001' });
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    prisma.$transaction.mockRejectedValue(error);

    const response = await POST(request({ email, code: '123456' }));
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: 'Email verification is temporarily unavailable.',
      diagnostic: { errorName: 'Error', prismaCode: 'P1001' },
    });
    expect(JSON.stringify(body)).not.toContain('database URL');
    expect(log).toHaveBeenCalledWith('Signup email verification failed', { errorName: 'Error', prismaCode: 'P1001' });
    log.mockRestore();
  });
});
