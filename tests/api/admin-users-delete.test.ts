import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const tx = {
    user: { findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    session: { deleteMany: vi.fn() },
    account: { deleteMany: vi.fn() },
    emailOtp: { deleteMany: vi.fn() },
    notification: { deleteMany: vi.fn() },
    telegramInvite: { deleteMany: vi.fn() },
    emailOutbox: { deleteMany: vi.fn() },
    evaluation: { findFirst: vi.fn(), findMany: vi.fn(), updateMany: vi.fn() },
    evaluationAllocation: { updateMany: vi.fn() },
    mT5Account: { updateMany: vi.fn() },
    auditLog: { create: vi.fn() },
  };
  return {
    tx,
    prisma: { user: { findUnique: vi.fn() }, $transaction: vi.fn() },
    getPrisma: vi.fn(), getUserIdFromSession: vi.fn(), getUserRoleFromSession: vi.fn(),
  };
});

vi.mock('@/lib/prisma', () => ({
  getPrisma: mocks.getPrisma,
  getUserIdFromSession: mocks.getUserIdFromSession,
  getUserRoleFromSession: mocks.getUserRoleFromSession,
}));

import { DELETE } from '@/app/api/admin/users/route';

function request(id = 'customer-1') {
  return new NextRequest(`http://localhost/api/admin/users?id=${id}`, { method: 'DELETE' });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getPrisma.mockReturnValue(mocks.prisma);
  mocks.getUserIdFromSession.mockResolvedValue('admin-1');
  mocks.getUserRoleFromSession.mockResolvedValue('ADMIN');
  mocks.prisma.user.findUnique.mockResolvedValue({ id: 'customer-1', role: 'CUSTOMER', email: 'customer@example.com' });
  mocks.tx.user.findUnique.mockImplementation(({ where }) => Promise.resolve(where.id === 'staff-1'
    ? { id: 'staff-1', role: 'ADMIN', email: 'staff@example.com' }
    : { id: 'customer-1', role: 'CUSTOMER', email: 'customer@example.com' }));
  mocks.tx.user.update.mockResolvedValue({ id: 'customer-1' });
  mocks.tx.evaluation.findMany.mockResolvedValue([]);
  mocks.tx.evaluation.findFirst.mockResolvedValue(null);
  mocks.tx.evaluation.updateMany.mockResolvedValue({ count: 1 });
  mocks.prisma.$transaction.mockImplementation((callback) => callback(mocks.tx));
});

describe('admin user removal', () => {
  it('removes login identity while preserving linked customer records', async () => {
    const response = await DELETE(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ success: true });
    expect(mocks.tx.session.deleteMany).toHaveBeenCalledWith({ where: { userId: 'customer-1' } });
    expect(mocks.tx.account.deleteMany).toHaveBeenCalledWith({ where: { userId: 'customer-1' } });
    expect(mocks.tx.user.updateMany).toHaveBeenCalledWith({ where: { referredById: 'customer-1' }, data: { referredById: null } });
    expect(mocks.tx.user.update).toHaveBeenCalledWith({
      where: { id: 'customer-1' },
      data: expect.objectContaining({ name: null, password: null, emailVerified: null, referralCode: null }),
    });
    expect(mocks.tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: 'DELETE_USER', details: expect.objectContaining({ anonymized: true }) }),
    }));
    expect(mocks.tx.order).toBeUndefined();
  });

  it('cancels unfinished evaluations and holds their MT5 accounts for reset before anonymizing the owner', async () => {
    mocks.tx.evaluation.findMany.mockResolvedValue([{
      id: 'evaluation-1', accountId: 'mt5-1', status: 'SUSPENDED',
    }]);

    const response = await DELETE(request());

    expect(response.status).toBe(200);
    expect(mocks.tx.evaluation.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: { in: ['evaluation-1'] }, status: { in: ['PENDING', 'ACTIVE', 'SUSPENDED'] } },
      data: expect.objectContaining({ status: 'CANCELLED' }),
    }));
    expect(mocks.tx.evaluationAllocation.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { evaluationId: { in: ['evaluation-1'] }, releasedAt: null },
    }));
    expect(mocks.tx.mT5Account.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: { in: ['mt5-1'] }, customerId: 'customer-1', status: { not: 'RETIRED' } },
      data: expect.objectContaining({ status: 'UNHEALTHY', monitoringStatus: 'DISABLED' }),
    }));
  });

  it('prevents deleting the signed-in administrator', async () => {
    mocks.getUserIdFromSession.mockResolvedValue('customer-1');
    expect((await DELETE(request())).status).toBe(409);
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('does not let an admin remove another staff account', async () => {
    mocks.prisma.user.findUnique.mockResolvedValue({ id: 'staff-1', role: 'ADMIN', email: 'staff@example.com' });
    const response = await DELETE(request('staff-1'));
    expect(response.status).toBe(403);
    expect(mocks.prisma.$transaction).toHaveBeenCalled();
  });

  it('requires review before removing a customer with a passed evaluation', async () => {
    mocks.tx.evaluation.findFirst.mockResolvedValue({ id: 'passed-evaluation' });

    const response = await DELETE(request());

    expect(response.status).toBe(409);
    expect(mocks.tx.user.update).not.toHaveBeenCalled();
    expect(mocks.tx.evaluation.updateMany).not.toHaveBeenCalled();
  });
});
