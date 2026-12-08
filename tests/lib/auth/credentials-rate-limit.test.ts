import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const prisma = {
    user: { findUnique: vi.fn(), update: vi.fn() },
    $transaction: vi.fn(),
  };
  return {
    prisma,
    getPrisma: vi.fn(() => prisma),
    isDbAvailable: vi.fn(() => true),
    consumeRateLimit: vi.fn(),
    compare: vi.fn(),
    getCurrentSessionUser: vi.fn(),
  };
});

vi.mock('next-auth', () => ({ default: () => ({ signIn: vi.fn(), signOut: vi.fn(), getSession: vi.fn() }) }));
vi.mock('next-auth/providers/credentials', () => ({
  default: (options: Record<string, unknown>) => ({ ...options, id: 'credentials', type: 'credentials' }),
}));
vi.mock('bcryptjs', () => ({ default: { compare: mocks.compare } }));
vi.mock('@/lib/prisma', () => ({
  getPrisma: mocks.getPrisma,
  getCurrentSessionUser: mocks.getCurrentSessionUser,
  isDbAvailable: mocks.isDbAvailable,
  PRISMA_TRANSACTION_OPTIONS: { maxWait: 1_000, timeout: 1_000 },
}));
vi.mock('@/lib/auth/rate-limit', () => ({ consumeRateLimit: mocks.consumeRateLimit }));

import { authOptions } from '@/lib/auth';

describe('password credentials authentication', () => {
  const authorize = (authOptions.providers[0] as unknown as {
    authorize: (credentials: Record<string, string>) => Promise<unknown>;
  }).authorize;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('NEXTAUTH_SECRET', 'test-session-secret');
    mocks.consumeRateLimit.mockResolvedValue({ status: 'allowed' });
    mocks.compare.mockResolvedValue(true);
    mocks.prisma.user.findUnique.mockResolvedValue({
      id: 'customer-1', email: 'trader@example.com', name: 'Trader', password: 'hash', role: 'CUSTOMER', emailVerified: new Date(),
    });
  });

  it('allows a verified customer to sign in with a correct password and no email code', async () => {
    await expect(authorize({ email: 'trader@example.com', password: 'correct-password' })).resolves.toMatchObject({
      id: 'customer-1', email: 'trader@example.com', role: 'CUSTOMER',
    });

    expect(mocks.consumeRateLimit).toHaveBeenCalledWith({
      scope: 'password-sign-in', identity: 'trader@example.com', limit: 10, windowMs: 15 * 60 * 1000,
    });
  });

  it('blocks attempts over the password rate limit before looking up the user', async () => {
    mocks.consumeRateLimit.mockResolvedValue({ status: 'limited', retryAfterSeconds: 60 });

    expect(await authorize({ email: 'trader@example.com', password: 'guess' })).toBeNull();

    expect(mocks.isDbAvailable).toHaveBeenCalledOnce();
    expect(mocks.consumeRateLimit).toHaveBeenCalledWith({
      scope: 'password-sign-in', identity: 'trader@example.com', limit: 10, windowMs: 15 * 60 * 1000,
    });
    expect(mocks.prisma.user.findUnique).not.toHaveBeenCalled();
    expect(mocks.compare).not.toHaveBeenCalled();
  });

  it('does not let a password sign-in verify an unverified email address', async () => {
    mocks.prisma.user.findUnique.mockResolvedValue({
      id: 'customer-1', email: 'trader@example.com', name: 'Trader', password: 'hash', role: 'CUSTOMER', emailVerified: null,
    });

    expect(await authorize({ email: 'trader@example.com', password: 'correct-password' })).toBeNull();
    expect(mocks.prisma.user.update).not.toHaveBeenCalled();
  });

  it('clears the server-rendered session when its password-bound identity is revoked', async () => {
    mocks.getCurrentSessionUser.mockResolvedValue(null);
    const jwt = authOptions.callbacks!.jwt!;
    const token = await jwt({ token: { sub: 'customer-1', role: 'CUSTOMER', credentialTag: 'revoked' } } as never);
    expect(token.sub).toBeUndefined();
    expect(token.role).toBeUndefined();
    const session = await authOptions.callbacks!.session!({ session: { user: {}, expires: '' }, token } as never);
    expect(session.user?.id).toBeUndefined();
  });

  it('blocks access during a database interruption without permanently discarding the session', async () => {
    const jwt = authOptions.callbacks!.jwt!;
    const original = { sub: 'customer-1', role: 'CUSTOMER', credentialTag: 'current-tag' };
    mocks.getCurrentSessionUser.mockResolvedValueOnce(undefined).mockResolvedValueOnce({ role: 'CUSTOMER' });

    const interrupted = await jwt({ token: original } as never);
    expect(interrupted.sub).toBe('customer-1');
    expect(interrupted.role).toBeUndefined();
    expect(interrupted.credentialTag).toBe('current-tag');
    const unavailableSession = await authOptions.callbacks!.session!({ session: { user: {}, expires: '' }, token: interrupted } as never);
    expect(unavailableSession.user?.id).toBeUndefined();

    const restored = await jwt({ token: interrupted } as never);
    expect(restored.role).toBe('CUSTOMER');
    const validSession = await authOptions.callbacks!.session!({ session: { user: {}, expires: '' }, token: restored } as never);
    expect(validSession.user?.id).toBe('customer-1');
  });
});
