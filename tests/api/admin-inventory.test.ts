import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const tx = {
    mT5Account: { findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn(), create: vi.fn() },
    mT5CredentialHistory: { create: vi.fn() },
    evaluation: { findMany: vi.fn(), updateMany: vi.fn() },
    evaluationAllocation: { findMany: vi.fn(), updateMany: vi.fn() },
    order: { updateMany: vi.fn() },
    auditLog: { create: vi.fn() },
  };
  return {
    tx,
    prisma: { mT5Account: { findUnique: vi.fn(), findFirst: vi.fn(), findMany: vi.fn() }, mT5CredentialHistory: { findMany: vi.fn() }, auditLog: { create: vi.fn() }, $transaction: vi.fn() },
    getUserIdFromSession: vi.fn(),
    getUserRoleFromSession: vi.fn(),
    encryptCredential: vi.fn(),
    decryptCredential: vi.fn(),
    isCredentialEncryptionConfigured: vi.fn(),
  };
});

vi.mock('@/lib/prisma', () => ({
  getPrisma: () => mocks.prisma,
  getUserIdFromSession: mocks.getUserIdFromSession,
  getUserRoleFromSession: mocks.getUserRoleFromSession,
}));
vi.mock('@/lib/monitoring/credentials', () => ({
  encryptCredential: mocks.encryptCredential,
  decryptCredential: mocks.decryptCredential,
  isCredentialEncryptionConfigured: mocks.isCredentialEncryptionConfigured,
}));

import { GET, PATCH, POST } from '@/app/api/admin/accounts/route';

const currentAccount = { id: 'mt5-1', status: 'AVAILABLE', customerId: null };

function request(body: unknown) {
  return new NextRequest('http://127.0.0.1/api/admin/accounts', {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
}

describe('admin MT5 inventory metadata changes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdFromSession.mockResolvedValue('admin-1');
    mocks.getUserRoleFromSession.mockResolvedValue('ADMIN');
    mocks.prisma.$transaction.mockImplementation(async (callback) => callback(mocks.tx));
    mocks.tx.mT5Account.findUnique.mockResolvedValue(currentAccount);
    mocks.tx.evaluation.findMany.mockResolvedValue([{ id: 'eval-1', status: 'COMPLETED' }]);
    mocks.tx.evaluation.updateMany.mockResolvedValue({ count: 1 });
    mocks.tx.evaluationAllocation.findMany.mockResolvedValue([{ evaluationId: 'eval-1', releasedAt: null }]);
    mocks.prisma.mT5Account.findFirst.mockResolvedValue(null);
    mocks.isCredentialEncryptionConfigured.mockReturnValue(true);
    mocks.encryptCredential.mockReturnValue('encrypted-demo-password');
    mocks.decryptCredential.mockImplementation((value: string) => value.replace('encrypted-', ''));
    mocks.prisma.mT5CredentialHistory.findMany.mockResolvedValue([]);
    mocks.prisma.auditLog.create.mockResolvedValue({ id: 'audit-reveal' });
    mocks.tx.mT5CredentialHistory.create.mockResolvedValue({ id: 'history-1' });
    mocks.tx.mT5Account.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: 'mt5-created',
      accountId: data.accountId,
      status: data.status,
      broker: data.broker,
      server: data.server,
      login: data.login,
      size: data.size,
      category: data.category,
      currency: data.currency,
      leverage: data.leverage,
    }));
    mocks.tx.mT5Account.update.mockResolvedValue({ ...currentAccount, broker: 'North Demo', server: 'North-Demo-2' });
    mocks.tx.auditLog.create.mockResolvedValue({ id: 'audit-1' });
  });

  it('creates pending demo stock with a generated internal ID when the operator leaves it blank', async () => {
    const response = await POST(new NextRequest('http://127.0.0.1/api/admin/accounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'create', accountId: '', broker: 'XM Global Limited', server: 'XMGlobal-MT5 10',
        login: 'test-demo-login', password: 'test-demo-password', category: 'BEGINNER', size: 'K5',
        currency: 'USD', leverage: 1000,
      }),
    }));
    const body = await response.json();
    const createData = mocks.tx.mT5Account.create.mock.calls[0]?.[0]?.data;

    expect(response.status).toBe(201);
    expect(body.verificationStatus).toBe('PENDING');
    expect(body.account.accountId).toMatch(/^MT5-[0-9a-f-]{36}$/i);
    expect(createData.accountId).toBe(body.account.accountId);
    expect(createData.password).toBe('encrypted-demo-password');
    expect(mocks.encryptCredential).toHaveBeenCalledWith('test-demo-password');
    expect(JSON.stringify(body)).not.toContain('test-demo-password');
    expect(JSON.stringify(mocks.tx.auditLog.create.mock.calls)).not.toContain('test-demo-password');
  });

  it('updates safe inventory metadata and forces MT5 re-verification in the same audited transaction', async () => {
    const response = await PATCH(request({
      action: 'edit', accountId: 'mt5-1', broker: 'North Demo', server: 'North-Demo-2',
      category: 'BEGINNER', size: 'K10', currency: 'USD', leverage: 100,
    }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.account.password).toBeUndefined();
    expect(mocks.tx.mT5Account.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'mt5-1' },
      data: expect.objectContaining({ status: 'PENDING_VERIFICATION', accountMode: 'UNVERIFIED', server: 'North-Demo-2' }),
    }));
    expect(mocks.tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: 'UPDATE_MT5_ACCOUNT_METADATA', userId: 'admin-1' }),
    }));
  });

  it('requires a replacement MT5 password before a reset account can be saved for re-verification', async () => {
    mocks.tx.mT5Account.findUnique.mockResolvedValue({
      ...currentAccount,
      resetConfirmedAt: new Date('2026-01-01T00:00:00.000Z'),
      password: null,
    });

    const response = await PATCH(request({
      action: 'edit', accountId: 'mt5-1', broker: 'North Demo', server: 'North-Demo-2',
      category: 'BEGINNER', size: 'K10', currency: 'USD', leverage: 100,
    }));
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.error).toMatch(/MT5 password/i);
    expect(mocks.tx.mT5Account.update).not.toHaveBeenCalled();
  });

  it('rejects a status transition when the account changed before the transaction', async () => {
    mocks.prisma.mT5Account.findUnique.mockResolvedValue({ id: 'mt5-1', status: 'AVAILABLE' });
    mocks.tx.mT5Account.findUnique.mockResolvedValue({ id: 'mt5-1', status: 'RESERVED' });

    const response = await PATCH(request({ accountId: 'mt5-1', status: 'RETIRED' }));

    expect(response.status).toBe(409);
    expect(mocks.tx.mT5Account.update).not.toHaveBeenCalled();
    expect(mocks.tx.auditLog.create).not.toHaveBeenCalled();
  });

  it('queues MT5 verification and its audit record in one transaction', async () => {
    mocks.tx.mT5Account.findUnique.mockResolvedValue({ id: 'mt5-1', status: 'PENDING_VERIFICATION', customerId: null, evaluations: [] });
    const response = await POST(new NextRequest('http://127.0.0.1/api/admin/accounts', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'verify', accountId: 'mt5-1' }),
    }));

    expect(response.status).toBe(202);
    expect(mocks.prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: 'Serializable' });
    expect(mocks.tx.mT5Account.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: 'PENDING_VERIFICATION', monitoringStatus: 'STARTING' }),
    }));
    expect(mocks.tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: 'QUEUE_MT5_ACCOUNT_VERIFICATION' }),
    }));
  });

  it('does not queue stock verification for an account linked to a paused evaluation', async () => {
    mocks.tx.mT5Account.findUnique.mockResolvedValue({
      id: 'mt5-1', status: 'PENDING_VERIFICATION', customerId: null,
      evaluations: [{ id: 'eval-paused', status: 'SUSPENDED', customerId: 'deleted-user', customer: { email: 'deleted+deleted-user@privacy.invalid' } }],
    });

    const response = await POST(new NextRequest('http://127.0.0.1/api/admin/accounts', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'verify', accountId: 'mt5-1' }),
    }));

    expect(response.status).toBe(409);
    expect(mocks.tx.mT5Account.update).not.toHaveBeenCalled();
  });

  it('releases a reviewed demo account only after reset confirmation and queues re-verification', async () => {
    mocks.tx.mT5Account.findUnique.mockResolvedValue({ id: 'mt5-1', status: 'ASSIGNED', customerId: 'trader-1' });
    mocks.tx.mT5Account.update.mockResolvedValue({ id: 'mt5-1', status: 'PENDING_VERIFICATION', customerId: null });

    const response = await POST(new NextRequest('http://127.0.0.1/api/admin/accounts', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'release', accountId: 'mt5-1', resetConfirmed: true }),
    }));
    const body = await response.json();

    expect(response.status).toBe(202);
    expect(body.verificationStatus).toBe('PENDING');
    expect(mocks.tx.mT5Account.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: 'PENDING_VERIFICATION', customerId: null, assignedAt: null, resetConfirmedAt: expect.any(Date) }),
    }));
    expect(mocks.tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: 'RELEASE_MT5_ACCOUNT_FOR_REUSE', userId: 'admin-1' }),
    }));
  });

  it('releases an unhealthy account after its failed evaluation is terminal and reset is confirmed', async () => {
    mocks.tx.mT5Account.findUnique.mockResolvedValue({ id: 'mt5-1', status: 'UNHEALTHY', customerId: 'trader-1' });
    mocks.tx.evaluation.findMany.mockResolvedValue([{ id: 'eval-1', status: 'FAILED' }]);
    mocks.tx.mT5Account.update.mockResolvedValue({ id: 'mt5-1', status: 'PENDING_VERIFICATION', customerId: null });

    const response = await POST(new NextRequest('http://127.0.0.1/api/admin/accounts', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'release', accountId: 'mt5-1', resetConfirmed: true }),
    }));
    const body = await response.json();

    expect(response.status).toBe(202);
    expect(body.verificationStatus).toBe('PENDING');
    expect(mocks.tx.mT5Account.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: 'PENDING_VERIFICATION', customerId: null, resetConfirmedAt: expect.any(Date) }),
    }));
    expect(mocks.tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: 'RELEASE_MT5_ACCOUNT_FOR_REUSE', userId: 'admin-1' }),
    }));
  });

  it('keeps accounts assigned when any associated evaluation is not terminal', async () => {
    mocks.tx.mT5Account.findUnique.mockResolvedValue({ id: 'mt5-1', status: 'ASSIGNED', customerId: 'trader-1' });
    mocks.tx.evaluation.findMany.mockResolvedValue([{ id: 'eval-1', status: 'ACTIVE' }]);

    const response = await POST(new NextRequest('http://127.0.0.1/api/admin/accounts', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'release', accountId: 'mt5-1', resetConfirmed: true }),
    }));

    expect(response.status).toBe(409);
    expect(mocks.tx.mT5Account.update).not.toHaveBeenCalled();
  });

  it('does not release a paused evaluation account back to stock', async () => {
    mocks.tx.mT5Account.findUnique.mockResolvedValue({ id: 'mt5-1', status: 'SUSPENDED', customerId: 'trader-1' });
    mocks.tx.evaluation.findMany.mockResolvedValue([{ id: 'eval-1', status: 'SUSPENDED' }]);

    const response = await POST(new NextRequest('http://127.0.0.1/api/admin/accounts', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'release', accountId: 'mt5-1', resetConfirmed: true }),
    }));

    expect(response.status).toBe(409);
    expect(mocks.tx.mT5Account.update).not.toHaveBeenCalled();
    expect(mocks.tx.evaluationAllocation.updateMany).not.toHaveBeenCalled();
  });

  it('does not let an inventory status change pause an assigned evaluation', async () => {
    mocks.tx.mT5Account.findUnique.mockResolvedValue({ id: 'mt5-1', status: 'ASSIGNED', customerId: 'trader-1' });

    const response = await PATCH(request({ accountId: 'mt5-1', status: 'SUSPENDED' }));

    expect(response.status).toBe(409);
    expect(mocks.tx.mT5Account.update).not.toHaveBeenCalled();
  });

  it('flags stock still linked to a paused evaluation for admin review', async () => {
    mocks.prisma.mT5Account.findMany.mockResolvedValue([{
      ...currentAccount,
      accountSnapshots: [],
      evaluations: [{ id: 'eval-paused', status: 'SUSPENDED', customerId: 'deleted-user', customer: { email: 'deleted+deleted-user@privacy.invalid' } }],
      lastHeartbeat: null,
      monitoringStatus: 'DISABLED',
    }]);

    const response = await GET(new NextRequest('http://127.0.0.1/api/admin/accounts'));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.accounts[0].inventoryBlockedByEvaluation).toBe(true);
    expect(body.accounts[0].inventoryRecoverableDeletedOwner).toBe(true);
    expect(mocks.prisma.mT5Account.findMany).toHaveBeenCalledWith(expect.objectContaining({
      select: expect.objectContaining({
        evaluations: expect.objectContaining({ where: { status: { notIn: ['FAILED', 'COMPLETED', 'CANCELLED'] } } }),
      }),
    }));
  });

  it('closes a deleted owner’s paused evaluation and holds the account for reset', async () => {
    mocks.tx.mT5Account.findUnique.mockResolvedValue({
      ...currentAccount, customerId: 'deleted-user',
      evaluations: [{ id: 'eval-paused', status: 'SUSPENDED', customerId: 'deleted-user', customer: { email: 'deleted+deleted-user@privacy.invalid' } }],
    });
    mocks.tx.evaluation.findMany.mockResolvedValue([{ id: 'eval-paused', accountId: 'mt5-1' }]);

    const response = await POST(new NextRequest('http://127.0.0.1/api/admin/accounts', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'close-deleted-owner', accountId: 'mt5-1', confirmed: true }),
    }));

    expect(response.status).toBe(200);
    expect(mocks.tx.evaluation.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: 'CANCELLED' }),
    }));
    expect(mocks.tx.mT5Account.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: 'UNHEALTHY', monitoringStatus: 'DISABLED' }),
    }));
  });

  it('cannot close a living trader’s evaluation from inventory', async () => {
    mocks.tx.mT5Account.findUnique.mockResolvedValue({
      ...currentAccount, customerId: 'trader-1',
      evaluations: [{ id: 'eval-active', status: 'ACTIVE', customerId: 'trader-1', customer: { email: 'trader@example.com' } }],
    });

    const response = await POST(new NextRequest('http://127.0.0.1/api/admin/accounts', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'close-deleted-owner', accountId: 'mt5-1', confirmed: true }),
    }));

    expect(response.status).toBe(409);
    expect(mocks.tx.evaluation.updateMany).not.toHaveBeenCalled();
  });

  it('rejects stock status changes while a paused evaluation remains linked', async () => {
    mocks.tx.mT5Account.findUnique.mockResolvedValue({
      ...currentAccount, evaluations: [{ id: 'eval-paused' }],
    });

    const response = await PATCH(request({ accountId: 'mt5-1', status: 'RETIRED' }));

    expect(response.status).toBe(409);
    expect(mocks.tx.mT5Account.update).not.toHaveBeenCalled();
  });

  it('encrypts replacement demo credentials and never returns them', async () => {
    mocks.isCredentialEncryptionConfigured.mockReturnValue(true);
    mocks.encryptCredential.mockReturnValue('encrypted-demo-secret');

    const response = await PATCH(request({
      action: 'edit', accountId: 'mt5-1', broker: 'North Demo', server: 'North-Demo-2',
      category: 'BEGINNER', size: 'K10', currency: 'USD', leverage: 100, password: 'new-demo-secret',
    }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.encryptCredential).toHaveBeenCalledWith('new-demo-secret');
    expect(mocks.tx.mT5Account.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ password: 'encrypted-demo-secret' }),
    }));
    expect(JSON.stringify(body)).not.toContain('new-demo-secret');
    expect(JSON.stringify(mocks.tx.auditLog.create.mock.calls)).not.toContain('new-demo-secret');
  });

  it('keeps the prior encrypted credential when a saved password is replaced', async () => {
    mocks.tx.mT5Account.findUnique.mockResolvedValue({ ...currentAccount, password: 'encrypted-old-secret' });

    const response = await PATCH(request({
      action: 'edit', accountId: 'mt5-1', broker: 'North Demo', server: 'North-Demo-2',
      category: 'BEGINNER', size: 'K10', currency: 'USD', leverage: 100, password: 'new-demo-secret',
    }));

    expect(response.status).toBe(200);
    expect(mocks.tx.mT5CredentialHistory.create).toHaveBeenCalledWith({
      data: { accountId: 'mt5-1', password: 'encrypted-old-secret' },
    });
    expect(JSON.stringify(await response.json())).not.toContain('old-secret');
  });

  it('lets an admin reveal current and earlier saved credentials for an assigned account', async () => {
    mocks.prisma.mT5Account.findUnique.mockResolvedValue({ id: 'mt5-1', password: 'encrypted-current-secret' });
    mocks.prisma.mT5CredentialHistory.findMany.mockResolvedValue([
      { id: 'history-1', password: 'encrypted-old-secret', replacedAt: new Date('2026-11-30T12:00:00Z') },
    ]);

    const response = await GET(new NextRequest('http://127.0.0.1/api/admin/accounts?reveal=mt5-1'));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toContain('no-store');
    expect(body).toEqual({
      password: 'current-secret',
      previousPasswords: [{ id: 'history-1', password: 'old-secret', replacedAt: '2026-11-30T12:00:00.000Z' }],
    });
    expect(mocks.prisma.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: 'REVEAL_MT5_ACCOUNT_CREDENTIALS', resourceId: 'mt5-1' }),
    }));
    expect(JSON.stringify(mocks.prisma.auditLog.create.mock.calls)).not.toContain('current-secret');
    expect(JSON.stringify(mocks.prisma.auditLog.create.mock.calls)).not.toContain('old-secret');
  });

  it('does not reveal account credentials to a read-only staff member', async () => {
    mocks.getUserRoleFromSession.mockResolvedValue('VIEWER');
    const response = await GET(new NextRequest('http://127.0.0.1/api/admin/accounts?reveal=mt5-1'));
    expect(response.status).toBe(403);
    expect(mocks.prisma.mT5Account.findUnique).not.toHaveBeenCalled();
  });

  it('refuses metadata changes while an account is assigned', async () => {
    mocks.tx.mT5Account.findUnique.mockResolvedValue({ ...currentAccount, status: 'ASSIGNED', customerId: 'trader-1' });

    const response = await PATCH(request({
      action: 'edit', accountId: 'mt5-1', broker: 'North Demo', server: 'North-Demo-2',
      category: 'BEGINNER', size: 'K10', currency: 'USD', leverage: 100,
    }));

    expect(response.status).toBe(409);
    expect(mocks.tx.mT5Account.update).not.toHaveBeenCalled();
  });
});
