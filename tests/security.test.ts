import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { encode } from 'next-auth/jwt';
import { NextRequest } from 'next/server';
import { sessionCredentialTag } from '@/lib/auth/session-credential';

const database = vi.hoisted(() => {
  const roles = new Map<string, string>();
  return {
    findUser: vi.fn(async ({ where }: { where: { id: string } }) => {
      const role = roles.get(where.id);
      return role ? { role, password: 'security-test-password-hash', emailVerified: new Date() } : null;
    }),
    findAccounts: vi.fn(async () => []),
    setRole: (id: string, role: string) => roles.set(id, role),
    clear: () => roles.clear(),
  };
});

vi.mock('@prisma/client', () => ({
  PrismaClient: class MockPrismaClient {
    user = { findUnique: database.findUser };
    mT5Account = { findMany: database.findAccounts };
  },
}));

const testSecret = 'vornix-security-test-secret-for-signed-session-tokens';
let getUserIdFromSession: typeof import('@/lib/prisma')['getUserIdFromSession'];
let getUserRoleFromSession: typeof import('@/lib/prisma')['getUserRoleFromSession'];
let getAdminInventory: typeof import('@/app/api/admin/accounts/route')['GET'];
let authOptions: typeof import('@/lib/auth/index')['authOptions'];

function request(token?: string, headers: Record<string, string> = {}) {
  return new NextRequest('http://localhost/api/admin/accounts', {
    headers: {
      ...headers,
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
  });
}

async function signedSession(sub: string, role: string) {
  return encode({ token: { sub, role, credentialTag: sessionCredentialTag(sub, 'security-test-password-hash') }, secret: testSecret, maxAge: 60 * 60 });
}

describe('session and administrator API security', () => {
  beforeEach(async () => {
    vi.resetModules();
    vi.stubEnv('NEXTAUTH_SECRET', testSecret);
    vi.stubEnv('DATABASE_URL', 'postgresql://vornix:test@127.0.0.1:55432/vornix_dev');
    vi.stubEnv('VORNIX_MOCK_DATA', 'false');
    delete (globalThis as typeof globalThis & { vornixPrisma?: unknown }).vornixPrisma;
    database.clear();
    database.findUser.mockClear();
    database.findAccounts.mockClear();

    const prismaModule = await import('@/lib/prisma');
    getUserIdFromSession = prismaModule.getUserIdFromSession;
    getUserRoleFromSession = prismaModule.getUserRoleFromSession;
    getAdminInventory = (await import('@/app/api/admin/accounts/route')).GET;
    authOptions = (await import('@/lib/auth/index')).authOptions;
  });

  afterEach(() => {
    delete (globalThis as typeof globalThis & { vornixPrisma?: unknown }).vornixPrisma;
    vi.unstubAllEnvs();
  });

  it('rejects forged identity headers when the session secret is missing', async () => {
    vi.stubEnv('NEXTAUTH_SECRET', '');
    const response = await getAdminInventory(request(undefined, {
      'x-user-id': 'admin-999',
      'x-user-role': 'SUPER_ADMIN',
    }));

    expect(response.status).toBe(401);
    expect(database.findUser).not.toHaveBeenCalled();
  });

  it('rejects a forged bearer token even when identity headers claim administrator access', async () => {
    const response = await getAdminInventory(request('attacker-controlled-token', {
      'x-user-id': 'admin-999',
      'x-user-role': 'SUPER_ADMIN',
    }));

    expect(response.status).toBe(401);
    expect(database.findUser).not.toHaveBeenCalled();
  });

  it('blocks a signed customer session from the administrator inventory API', async () => {
    database.setRole('customer-1', 'CUSTOMER');
    const token = await signedSession('customer-1', 'CUSTOMER');
    const response = await getAdminInventory(request(token));

    expect(response.status).toBe(403);
    expect(database.findAccounts).not.toHaveBeenCalled();
  });

  it('revokes administrator access when the database role changes, even if the token is still signed', async () => {
    database.setRole('admin-1', 'CUSTOMER');
    const staleAdminToken = await signedSession('admin-1', 'SUPER_ADMIN');
    const response = await getAdminInventory(request(staleAdminToken));

    expect(response.status).toBe(403);
    expect(database.findUser).toHaveBeenCalledWith({
      where: { id: 'admin-1' },
      select: { role: true, password: true, emailVerified: true },
    });
    expect(database.findAccounts).not.toHaveBeenCalled();
  });

  it('allows a signed administrator whose current database role is authorized', async () => {
    database.setRole('admin-1', 'ADMIN');
    const token = await signedSession('admin-1', 'ADMIN');
    const response = await getAdminInventory(request(token));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ accounts: [], canRevealCredentials: true });
    expect(database.findAccounts).toHaveBeenCalledOnce();
  });

  it('returns the database role instead of the stale role embedded in the session', async () => {
    database.setRole('user-1', 'CUSTOMER');
    const token = await signedSession('user-1', 'ADMIN');
    const signedRequest = request(token, { 'x-user-id': 'admin-999', 'x-user-role': 'SUPER_ADMIN' });

    await expect(getUserIdFromSession(signedRequest)).resolves.toBe('user-1');
    await expect(getUserRoleFromSession(signedRequest)).resolves.toBe('CUSTOMER');
  });

  it('refreshes the NextAuth session role after a database role change', async () => {
    database.setRole('admin-1', 'CUSTOMER');
    const refreshToken = authOptions.callbacks?.jwt;
    expect(refreshToken).toBeTypeOf('function');

    const refreshed = await refreshToken!({
      token: { sub: 'admin-1', role: 'SUPER_ADMIN', credentialTag: sessionCredentialTag('admin-1', 'security-test-password-hash') },
      user: undefined,
    } as never);

    expect(refreshed.role).toBe('CUSTOMER');
  });

  it('clears a stale session role when its user no longer exists', async () => {
    const refreshToken = authOptions.callbacks?.jwt;
    expect(refreshToken).toBeTypeOf('function');

    const refreshed = await refreshToken!({
      token: { sub: 'deleted-user', role: 'ADMIN' },
      user: undefined,
    } as never);

    expect(refreshed.role).toBeUndefined();
  });
});
