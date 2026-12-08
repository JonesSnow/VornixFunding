import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('next-auth/jwt', () => ({
  getToken: vi.fn(),
}));

import { getToken } from 'next-auth/jwt';
import { getUserIdFromSession, getUserRoleFromSession } from '@/lib/prisma';

const request = new NextRequest('http://localhost/api/customer/dashboard');
const originalSecret = process.env.NEXTAUTH_SECRET;

describe('session identity helpers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    if (originalSecret === undefined) {
      delete process.env.NEXTAUTH_SECRET;
    } else {
      process.env.NEXTAUTH_SECRET = originalSecret;
    }
  });

  it('rejects requests when the session secret is missing', async () => {
    delete process.env.NEXTAUTH_SECRET;

    await expect(getUserIdFromSession(request)).resolves.toBeNull();
    await expect(getUserRoleFromSession(request)).resolves.toBeNull();
    expect(getToken).not.toHaveBeenCalled();
  });

  it('does not authorize from a signed role claim when the database is unavailable', async () => {
    process.env.NEXTAUTH_SECRET = 'test-session-secret';
    vi.mocked(getToken).mockResolvedValue({ sub: 'user-1', role: 'ADMIN' } as never);

    await expect(getUserIdFromSession(request)).resolves.toBeNull();
    await expect(getUserRoleFromSession(request)).resolves.toBeNull();

    vi.mocked(getToken).mockResolvedValue({ sub: 'user-1', role: 'ROOT' } as never);
    await expect(getUserRoleFromSession(request)).resolves.toBeNull();
  });
});
