import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { sessionCredentialTag } from '@/lib/auth/session-credential';

const mocks = vi.hoisted(() => ({ findUnique: vi.fn(), getToken: vi.fn() }));
vi.mock('@prisma/client', () => ({ PrismaClient: class { user = { findUnique: mocks.findUnique }; } }));
vi.mock('next-auth/jwt', () => ({ getToken: mocks.getToken }));

describe('password-bound sessions', () => {
  let helpers: typeof import('@/lib/prisma');
  const request = new NextRequest('http://127.0.0.1/api/customer/dashboard');
  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', 'postgresql://not-used.invalid/unit-test');
    vi.stubEnv('VORNIX_MOCK_DATA', 'false');
    vi.stubEnv('NEXTAUTH_SECRET', 'session-test-secret');
    helpers = await import('@/lib/prisma');
  });
  afterAll(() => vi.unstubAllEnvs());
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findUnique.mockResolvedValue({ password: 'old-password-hash', emailVerified: new Date(), role: 'ADMIN' });
    mocks.getToken.mockResolvedValue({ sub: 'user-1', role: 'ADMIN', credentialTag: sessionCredentialTag('user-1', 'old-password-hash') });
  });

  it('accepts a current session and reads the current role from the database', async () => {
    mocks.findUnique.mockResolvedValue({ password: 'old-password-hash', emailVerified: new Date(), role: 'CUSTOMER' });
    await expect(helpers.getUserIdFromSession(request)).resolves.toBe('user-1');
    await expect(helpers.getUserRoleFromSession(request)).resolves.toBe('CUSTOMER');
  });

  it('revokes both identity and admin access immediately when the password changes', async () => {
    mocks.findUnique.mockResolvedValue({ password: 'new-password-hash', emailVerified: new Date(), role: 'ADMIN' });
    await expect(helpers.getUserIdFromSession(request)).resolves.toBeNull();
    await expect(helpers.getUserRoleFromSession(request)).resolves.toBeNull();
  });

  it('rejects legacy sessions, deleted users, and unavailable identity checks', async () => {
    mocks.getToken.mockResolvedValueOnce({ sub: 'user-1', role: 'ADMIN' });
    await expect(helpers.getUserIdFromSession(request)).resolves.toBeNull();
    mocks.findUnique.mockResolvedValueOnce(null);
    await expect(helpers.getUserIdFromSession(request)).resolves.toBeNull();
    mocks.findUnique.mockRejectedValueOnce(new Error('Database unavailable'));
    await expect(helpers.getUserIdFromSession(request)).resolves.toBeNull();
  });

  it('binds the credential tag to its user and does not expose the password hash', () => {
    const tag = sessionCredentialTag('user-1', 'old-password-hash');
    expect(tag).toMatch(/^[a-f0-9]{64}$/);
    expect(tag).not.toContain('old-password-hash');
    expect(tag).not.toBe(sessionCredentialTag('user-2', 'old-password-hash'));
  });
});
