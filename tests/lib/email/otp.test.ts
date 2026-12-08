import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Prisma } from '@prisma/client';
import { consumeEmailOtp, hashEmailOtp } from '@/lib/email/otp';

const email = 'trader@example.com';
const purpose = 'SIGN_UP' as const;
const validCode = '004281';

function makeTransaction(overrides: Record<string, unknown> = {}) {
  const methods = {
    findUnique: vi.fn(),
    deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
    updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    ...overrides,
  };
  return { emailOtp: methods } as unknown as Prisma.TransactionClient;
}

function challenge(overrides: Record<string, unknown> = {}) {
  return {
    id: 'otp-1',
    email,
    purpose,
    codeHash: hashEmailOtp(email, purpose, validCode),
    name: 'Trader',
    passwordHash: 'bcrypt-hash',
    userId: null,
    resourceId: null,
    attempts: 0,
    expiresAt: new Date(Date.now() + 60_000),
    createdAt: new Date(),
    ...overrides,
  };
}

describe('email OTP', () => {
  beforeEach(() => {
    process.env.EMAIL_OTP_SECRET = 'a-test-only-secret-that-is-at-least-32-characters';
  });

  it('hashes the normalized address, purpose and code without storing the code itself', () => {
    const normalized = hashEmailOtp(email, purpose, validCode);
    expect(hashEmailOtp(' TRADER@example.com ', purpose, validCode)).toBe(normalized);
    expect(hashEmailOtp(email, 'SIGN_IN', validCode)).not.toBe(normalized);
    expect(normalized).toMatch(/^[a-f0-9]{64}$/);
    expect(normalized).not.toContain(validCode);
  });

  it('consumes a valid code once with an atomic conditional delete', async () => {
    const record = challenge();
    const tx = makeTransaction({
      findUnique: vi.fn().mockResolvedValue(record),
      deleteMany: vi.fn().mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 }),
    });

    await expect(consumeEmailOtp(tx, { email, purpose, code: validCode })).resolves.toEqual(record);
    await expect(consumeEmailOtp(tx, { email, purpose, code: validCode })).resolves.toBeNull();
    expect(tx.emailOtp.deleteMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: 'otp-1' }) }));
  });

  it('counts incorrect attempts and removes the challenge at the fifth failure', async () => {
    const record = challenge({ attempts: 4 });
    const tx = makeTransaction({ findUnique: vi.fn().mockResolvedValue(record) });

    await expect(consumeEmailOtp(tx, { email, purpose, code: '000000' })).resolves.toBeNull();
    expect(tx.emailOtp.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ attempts: 4 }),
      data: { attempts: { increment: 1 } },
    }));
    expect(tx.emailOtp.deleteMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: 'otp-1', attempts: 5 }),
    }));
  });

  it('rejects expired challenges and prevents using a code for another customer or resource', async () => {
    const expired = challenge({ expiresAt: new Date(Date.now() - 1) });
    const expiredTx = makeTransaction({ findUnique: vi.fn().mockResolvedValue(expired) });
    await expect(consumeEmailOtp(expiredTx, { email, purpose, code: validCode })).resolves.toBeNull();
    expect(expiredTx.emailOtp.deleteMany).toHaveBeenCalled();

    const bound = challenge({ userId: 'user-1', resourceId: 'evaluation-1' });
    const boundTx = makeTransaction({ findUnique: vi.fn().mockResolvedValue(bound) });
    await expect(consumeEmailOtp(boundTx, { email, purpose, code: validCode, userId: 'user-2', resourceId: 'evaluation-1' })).resolves.toBeNull();
    expect(boundTx.emailOtp.updateMany).not.toHaveBeenCalled();
    expect(boundTx.emailOtp.deleteMany).not.toHaveBeenCalled();
  });
});
