import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ compare: vi.fn() }));
vi.mock('bcryptjs', () => ({ default: { compare: mocks.compare } }));

import { bootstrapExistingSuperAdmin } from '@/lib/auth/bootstrap-admin.mjs';

describe('initial administrator bootstrap', () => {
  const verifiedCustomer = {
    id: 'owner-user',
    email: 'owner@example.test',
    password: 'stored-hash',
    emailVerified: new Date('2026-11-15T00:00:00.000Z'),
  };

  const setup = () => {
    const tx = {
      user: {
        count: vi.fn().mockResolvedValue(0),
        findUnique: vi.fn().mockResolvedValue(verifiedCustomer),
        update: vi.fn().mockResolvedValue({ id: verifiedCustomer.id, email: verifiedCustomer.email }),
      },
      auditLog: { create: vi.fn().mockResolvedValue({}) },
    };
    const prisma = {
      $transaction: vi.fn(async (operation: (transaction: typeof tx) => Promise<unknown>) => operation(tx)),
    };
    return { prisma, tx };
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.compare.mockResolvedValue(true);
  });

  it('promotes only a verified customer after confirming the current password and audits the change', async () => {
    const { prisma, tx } = setup();

    await expect(bootstrapExistingSuperAdmin({
      prisma: prisma as never,
      email: verifiedCustomer.email,
      password: 'current-password',
    })).resolves.toEqual({ id: verifiedCustomer.id, email: verifiedCustomer.email });

    expect(mocks.compare).toHaveBeenCalledWith('current-password', 'stored-hash');
    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: verifiedCustomer.id },
      data: { role: 'SUPER_ADMIN' },
      select: { id: true, email: true },
    });
    expect(tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: 'BOOTSTRAP_SUPER_ADMIN', resourceId: verifiedCustomer.id }),
    }));
  });

  it('refuses to promote an account whose email was not verified at signup', async () => {
    const { prisma, tx } = setup();
    tx.user.findUnique.mockResolvedValue({ ...verifiedCustomer, emailVerified: null });

    await expect(bootstrapExistingSuperAdmin({
      prisma: prisma as never,
      email: verifiedCustomer.email,
      password: 'current-password',
    })).rejects.toThrow(/verify/i);

    expect(mocks.compare).not.toHaveBeenCalled();
    expect(tx.user.update).not.toHaveBeenCalled();
  });

  it('refuses an incorrect current password', async () => {
    const { prisma, tx } = setup();
    mocks.compare.mockResolvedValue(false);

    await expect(bootstrapExistingSuperAdmin({
      prisma: prisma as never,
      email: verifiedCustomer.email,
      password: 'wrong-password',
    })).rejects.toThrow(/password/i);

    expect(tx.user.update).not.toHaveBeenCalled();
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });

  it('allows only one super administrator to be bootstrapped', async () => {
    const { prisma, tx } = setup();
    tx.user.count.mockResolvedValue(1);

    await expect(bootstrapExistingSuperAdmin({
      prisma: prisma as never,
      email: verifiedCustomer.email,
      password: 'current-password',
    })).rejects.toThrow(/already exists/i);

    expect(tx.user.findUnique).not.toHaveBeenCalled();
    expect(tx.user.update).not.toHaveBeenCalled();
  });
});
