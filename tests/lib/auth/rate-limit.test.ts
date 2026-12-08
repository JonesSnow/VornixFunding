import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ getPrisma: vi.fn() }));
vi.mock('@/lib/prisma', () => ({ getPrisma: mocks.getPrisma }));

import { consumeRateLimit } from '@/lib/auth/rate-limit';

describe('persistent authentication rate limits', () => {
  const queryRaw = vi.fn();
  const deleteMany = vi.fn();
  const identity = '  Trader@example.com ';
  const scope = 'password-sign-in';
  const fixedNow = new Date('2026-11-14T00:00:00.000Z');
  const originalOtpSecret = process.env.EMAIL_OTP_SECRET;
  const originalAuthSecret = process.env.NEXTAUTH_SECRET;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(fixedNow);
    vi.clearAllMocks();
    process.env.EMAIL_OTP_SECRET = 'a-test-only-secret-that-is-at-least-32-characters';
    mocks.getPrisma.mockReturnValue({ $queryRaw: queryRaw, rateLimit: { deleteMany } });
    queryRaw.mockResolvedValue([{ count: 1, resetAt: new Date(fixedNow.getTime() + 15 * 60_000) }]);
    deleteMany.mockResolvedValue({ count: 0 });
  });

  afterEach(() => {
    vi.useRealTimers();
    if (originalOtpSecret === undefined) delete process.env.EMAIL_OTP_SECRET;
    else process.env.EMAIL_OTP_SECRET = originalOtpSecret;
    if (originalAuthSecret === undefined) delete process.env.NEXTAUTH_SECRET;
    else process.env.NEXTAUTH_SECRET = originalAuthSecret;
  });

  it('stores a hashed normalized identity and atomically records an allowed attempt', async () => {
    await expect(consumeRateLimit({ scope, identity, limit: 10, windowMs: 15 * 60_000 })).resolves.toEqual({ status: 'allowed' });

    expect(queryRaw).toHaveBeenCalledOnce();
    const values = queryRaw.mock.calls[0].slice(1);
    const identityHash = createHmac('sha256', process.env.EMAIL_OTP_SECRET!).update('trader@example.com').digest('hex');
    expect(values).toContain(`${scope}:${identityHash}`);
    expect(values).not.toContain(identity);
  });

  it('returns the remaining lockout time after the attempt limit is reached', async () => {
    queryRaw.mockResolvedValue([{ count: 11, resetAt: new Date(fixedNow.getTime() + 43_000) }]);

    await expect(consumeRateLimit({ scope, identity, limit: 10, windowMs: 15 * 60_000 })).resolves.toEqual({
      status: 'limited',
      retryAfterSeconds: 43,
    });
  });

  it('fails closed when the database is unavailable', async () => {
    mocks.getPrisma.mockReturnValue(null);

    await expect(consumeRateLimit({ scope, identity, limit: 10, windowMs: 15 * 60_000 })).resolves.toEqual({ status: 'unavailable' });
    expect(queryRaw).not.toHaveBeenCalled();
  });

  it('fails closed when no HMAC secret is configured', async () => {
    delete process.env.EMAIL_OTP_SECRET;
    delete process.env.NEXTAUTH_SECRET;

    await expect(consumeRateLimit({ scope, identity, limit: 10, windowMs: 15 * 60_000 })).resolves.toEqual({ status: 'unavailable' });
    expect(queryRaw).not.toHaveBeenCalled();
  });

  it('does not allow authentication when the rate-limit write fails', async () => {
    queryRaw.mockRejectedValue(new Error('database unavailable'));

    await expect(consumeRateLimit({ scope, identity, limit: 10, windowMs: 15 * 60_000 })).resolves.toEqual({ status: 'unavailable' });
  });
});
