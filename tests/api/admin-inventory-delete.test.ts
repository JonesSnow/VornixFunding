import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const tx = {
    mT5Account: { findUnique: vi.fn(), delete: vi.fn() },
    evaluation: { findMany: vi.fn() },
    evaluationAllocation: { findMany: vi.fn() },
    order: { findUnique: vi.fn() },
    auditLog: { create: vi.fn() },
  };
  return {
    tx,
    prisma: {
      mT5Account: { findUnique: vi.fn(), findFirst: vi.fn(), findMany: vi.fn() },
      mT5CredentialHistory: { findMany: vi.fn() },
      auditLog: { create: vi.fn() },
      $transaction: vi.fn(),
    },
    getUserIdFromSession: vi.fn(),
    getUserRoleFromSession: vi.fn(),
    isCredentialEncryptionConfigured: vi.fn(),
  };
});

vi.mock('@/lib/prisma', () => ({
  getPrisma: () => mocks.prisma,
  getUserIdFromSession: mocks.getUserIdFromSession,
  getUserRoleFromSession: mocks.getUserRoleFromSession,
}));

import { POST } from '@/app/api/admin/accounts/route';

function deleteRequest(accountId: string, confirmed: boolean) {
  return new NextRequest('http://127.0.0.1/api/admin/accounts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'delete', accountId, confirmed }),
  });
}

describe('admin MT5 inventory account delete', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdFromSession.mockResolvedValue('admin-1');
    mocks.getUserRoleFromSession.mockResolvedValue('ADMIN');
    mocks.prisma.$transaction.mockImplementation(async (callback) => callback(mocks.tx));
    mocks.isCredentialEncryptionConfigured.mockReturnValue(true);
  });

  const unusedStockRow = {
    id: 'mt5-unused',
    accountId: 'MT5-UNUSED-001',
    login: '12345',
    server: 'Demo-Server',
    status: 'AVAILABLE',
    customerId: null,
    evaluations: [],
    reservedOrder: null,
    allocations: [],
    credentialHistory: [],
    monitoringRecords: [],
    accountSnapshots: [],
    positions: [],
    deals: [],
  };

  it('deletes a never-used stock row and creates an audit record in the same transaction', async () => {
    mocks.tx.mT5Account.findUnique.mockResolvedValue(unusedStockRow);

    const response = await POST(deleteRequest('mt5-unused', true));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.deleted).toBe(true);
    expect(body.account.login).toBe('12345');
    expect(body.account.server).toBe('Demo-Server');
    expect(mocks.tx.mT5Account.delete).toHaveBeenCalledWith({ where: { id: 'mt5-unused' } });
    expect(mocks.tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: 'DELETE_MT5_ACCOUNT', resource: 'MT5Account', userId: 'admin-1' }),
    }));
    expect(JSON.stringify(body)).not.toContain('password');
    expect(JSON.stringify(mocks.tx.auditLog.create.mock.calls)).not.toContain('password');
  });

  it('refuses deletion when the account is assigned to a customer', async () => {
    mocks.tx.mT5Account.findUnique.mockResolvedValue({ ...unusedStockRow, customerId: 'trader-1', status: 'ASSIGNED' });

    const response = await POST(deleteRequest('mt5-unused', true));
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.error).toMatch(/assigned|trader/i);
    expect(mocks.tx.mT5Account.delete).not.toHaveBeenCalled();
    expect(mocks.tx.auditLog.create).not.toHaveBeenCalled();
  });

  it('refuses deletion when the account has open evaluations', async () => {
    mocks.tx.mT5Account.findUnique.mockResolvedValue({
      ...unusedStockRow,
      evaluations: [{ id: 'eval-1' }],
    });

    const response = await POST(deleteRequest('mt5-unused', true));
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.error).toMatch(/evaluation|linked/i);
    expect(mocks.tx.mT5Account.delete).not.toHaveBeenCalled();
  });

  it('refuses deletion when the account has monitoring records', async () => {
    mocks.tx.mT5Account.findUnique.mockResolvedValue({
      ...unusedStockRow,
      monitoringRecords: [{ id: 'mr-1' }],
    });

    const response = await POST(deleteRequest('mt5-unused', true));
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.error).toMatch(/monitoring|record/i);
    expect(mocks.tx.mT5Account.delete).not.toHaveBeenCalled();
  });

  it('refuses deletion when the account has MT5 positions', async () => {
    mocks.tx.mT5Account.findUnique.mockResolvedValue({
      ...unusedStockRow,
      positions: [{ id: 'pos-1' }],
    });

    const response = await POST(deleteRequest('mt5-unused', true));
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.error).toMatch(/position/i);
    expect(mocks.tx.mT5Account.delete).not.toHaveBeenCalled();
  });

  it('refuses deletion when the account is not found', async () => {
    mocks.tx.mT5Account.findUnique.mockResolvedValue(null);

    const response = await POST(deleteRequest('mt5-missing', true));
    const body = await response.json();

    expect(response.status).toBe(404);
    expect(body.error).toMatch(/not found/i);
    expect(mocks.tx.mT5Account.delete).not.toHaveBeenCalled();
  });

  it('refuses deletion without confirmation', async () => {
    mocks.tx.mT5Account.findUnique.mockResolvedValue(unusedStockRow);

    const response = await POST(deleteRequest('mt5-unused', false));
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(mocks.tx.mT5Account.delete).not.toHaveBeenCalled();
    expect(mocks.tx.auditLog.create).not.toHaveBeenCalled();
  });

  it('refuses deletion to a non-admin role', async () => {
    mocks.getUserRoleFromSession.mockResolvedValue('VIEWER');
    mocks.tx.mT5Account.findUnique.mockResolvedValue(unusedStockRow);

    const response = await POST(deleteRequest('mt5-unused', true));
    const body = await response.json();

    expect(response.status).toBe(403);
    expect(mocks.tx.mT5Account.delete).not.toHaveBeenCalled();
  });

  it('returns audit entry without exposing passwords in details', async () => {
    mocks.tx.mT5Account.findUnique.mockResolvedValue(unusedStockRow);

    await POST(deleteRequest('mt5-unused', true));

    const auditCall = mocks.tx.auditLog.create.mock.calls[0][0]?.data?.details as Record<string, string>;
    expect(auditCall.accountId).toBe('MT5-UNUSED-001');
    expect(auditCall.login).toBe('12345');
    expect(auditCall.server).toBe('Demo-Server');
    expect(auditCall.password).toBeUndefined();
    expect(JSON.stringify(auditCall)).not.toContain('password');
  });
});
