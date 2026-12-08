import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const tx = {
    monitoringAgent: { upsert: vi.fn() },
    mT5Account: { findUnique: vi.fn(), updateMany: vi.fn() },
    auditLog: { create: vi.fn() },
    evaluation: { updateMany: vi.fn() },
    user: { findMany: vi.fn() },
    notification: { upsert: vi.fn() },
  };
  return {
    tx,
    prisma: { $transaction: vi.fn() },
    isMonitoringAgentKeyConfigured: vi.fn(),
    isAuthorizedMonitoringAgent: vi.fn(),
    queueCustomerEmail: vi.fn(),
    deliverEmailOutboxMessage: vi.fn(),
  };
});

vi.mock('@/lib/prisma', () => ({ getPrisma: () => mocks.prisma }));
vi.mock('@/lib/monitoring/agent-auth', () => ({
  isMonitoringAgentKeyConfigured: mocks.isMonitoringAgentKeyConfigured,
  isAuthorizedMonitoringAgent: mocks.isAuthorizedMonitoringAgent,
}));
vi.mock('@/lib/monitoring/credentials', () => ({
  decryptCredential: vi.fn(),
  isCredentialEncryptionConfigured: vi.fn(),
}));
vi.mock('@/lib/email/outbox', () => ({
  queueCustomerEmail: mocks.queueCustomerEmail,
  deliverEmailOutboxMessage: mocks.deliverEmailOutboxMessage,
}));

import { POST } from '@/app/api/monitoring/agent/route';

function request(body: unknown) {
  return new NextRequest('http://127.0.0.1:3000/api/monitoring/agent/heartbeat', {
    method: 'POST',
    headers: { authorization: 'Bearer test-agent-key', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('MT5 agent heartbeat ingestion', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isMonitoringAgentKeyConfigured.mockReturnValue(true);
    mocks.isAuthorizedMonitoringAgent.mockReturnValue(true);
    mocks.prisma.$transaction.mockImplementation(async (callback) => callback(mocks.tx));
    mocks.tx.monitoringAgent.upsert.mockResolvedValue({});
    mocks.tx.mT5Account.findUnique.mockResolvedValue({
      id: 'account_internal_1', status: 'PENDING_VERIFICATION', monitoringStatus: 'STARTING',
      verificationNote: null, size: 'K10', category: 'BEGINNER', updatedAt: new Date('2026-11-16T00:00:00.000Z'),
    });
    mocks.tx.mT5Account.updateMany.mockResolvedValue({ count: 1 });
    mocks.tx.auditLog.create.mockResolvedValue({});
    mocks.tx.evaluation.updateMany.mockResolvedValue({ count: 0 });
    mocks.tx.user.findMany.mockResolvedValue([]);
    mocks.tx.notification.upsert.mockResolvedValue({});
    mocks.queueCustomerEmail.mockResolvedValue('outbox-alert-1');
    mocks.deliverEmailOutboxMessage.mockResolvedValue('sent');
  });

  it('accepts an active queue sweep without treating it as a failed agent', async () => {
    const response = await POST(request({
      agentId: 'local-agent', version: '0.1.0', status: 'SYNCHRONIZING',
      accountsMonitored: 2, errorCount: 0, accountErrors: [],
    }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(mocks.tx.monitoringAgent.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ status: 'SYNCHRONIZING', errorCount: 0, lastError: null }),
    }));
    expect(mocks.tx.mT5Account.updateMany).not.toHaveBeenCalled();
  });

  it('records an account-specific error without exposing credentials', async () => {
    const response = await POST(request({
      agentId: 'local-agent', version: '0.1.0', status: 'ERROR',
      accountsMonitored: 1, errorCount: 1,
      accountErrors: [{ accountId: 'account_internal_1', code: 'TERMINAL_LOGIN_FAILED' }],
    }));

    expect(response.status).toBe(200);
    expect(mocks.tx.mT5Account.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'account_internal_1', status: 'PENDING_VERIFICATION', updatedAt: new Date('2026-11-16T00:00:00.000Z'),
      },
      data: {
        status: 'UNHEALTHY',
        monitoringStatus: 'ERROR',
        verificationNote: 'The local MT5 terminal could not verify this account.',
      },
    });
    expect(mocks.tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: 'MARK_MT5_ACCOUNT_UNHEALTHY', resourceId: 'account_internal_1' }),
    }));
    const serialized = JSON.stringify(mocks.tx.monitoringAgent.upsert.mock.calls);
    expect(serialized).not.toMatch(/password|demo-secret/i);
  });

  it('keeps an assigned evaluation active and its account queued after a login error', async () => {
    mocks.tx.mT5Account.findUnique.mockResolvedValue({
      id: 'account_internal_1', login: '12345678', status: 'ASSIGNED', monitoringStatus: 'HEALTHY',
      verificationNote: null, size: 'K5', category: 'BEGINNER', updatedAt: new Date('2026-11-16T00:00:00.000Z'),
    });

    const response = await POST(request({
      agentId: 'local-agent', version: '0.1.0', status: 'ERROR', accountsMonitored: 0, errorCount: 1,
      accountErrors: [{ accountId: 'account_internal_1', code: 'TERMINAL_LOGIN_FAILED' }],
    }));

    expect(response.status).toBe(200);
    expect(mocks.tx.mT5Account.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: { monitoringStatus: 'ERROR', verificationNote: 'The local MT5 terminal could not verify this account.' },
    }));
    expect(mocks.tx.evaluation.updateMany).not.toHaveBeenCalled();
    expect(mocks.tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: 'RECORD_MT5_ACCOUNT_MONITORING_ERROR' }),
    }));
  });

  it('does not replace a specific assigned-account diagnostic with the generic submit error', async () => {
    mocks.tx.mT5Account.findUnique.mockResolvedValue({
      id: 'account_internal_1', login: '12345678', status: 'ASSIGNED', monitoringStatus: 'ERROR',
      verificationNote: 'MT5 login or server did not match the registered inventory record.',
      size: 'K5', category: 'BEGINNER', updatedAt: new Date('2026-11-16T00:00:00.000Z'),
    });
    const response = await POST(request({
      agentId: 'local-agent', version: '0.1.0', status: 'ERROR', accountsMonitored: 0, errorCount: 1,
      accountErrors: [{ accountId: 'account_internal_1', code: 'SYNC_FAILED' }],
    }));
    expect(response.status).toBe(200);
    expect(mocks.tx.mT5Account.updateMany).not.toHaveBeenCalled();
    expect(mocks.tx.auditLog.create).not.toHaveBeenCalled();
    expect(mocks.queueCustomerEmail).not.toHaveBeenCalled();
  });

  it('turns an MT5 IPC timeout into a safe operator diagnostic', async () => {
    const response = await POST(request({
      agentId: 'local-agent', version: '0.1.0', status: 'ERROR',
      accountsMonitored: 0, errorCount: 1,
      accountErrors: [{ accountId: 'account_internal_1', code: 'TERMINAL_IPC_TIMEOUT' }],
    }));

    expect(response.status).toBe(200);
    expect(mocks.tx.mT5Account.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'account_internal_1', status: 'PENDING_VERIFICATION', updatedAt: new Date('2026-11-16T00:00:00.000Z'),
      },
      data: {
        monitoringStatus: 'ERROR',
        verificationNote: 'The MT5 desktop did not respond over its local IPC connection. Confirm it is connected to the registered demo account, then retry.',
      },
    });
  });

  it('takes idle stock out of sale and alerts admin when its recheck fails', async () => {
    mocks.tx.mT5Account.findUnique.mockResolvedValue({
      id: 'account_internal_1', status: 'AVAILABLE', monitoringStatus: 'DISABLED',
      verificationNote: null, size: 'K10', category: 'BEGINNER', updatedAt: new Date('2026-11-16T00:00:00.000Z'),
    });
    mocks.tx.user.findMany.mockResolvedValue([{ id: 'admin-1', email: 'owner@example.test', name: 'Owner' }]);
    const response = await POST(request({
      agentId: 'local-agent', version: '0.1.0', status: 'ERROR', accountsMonitored: 0, errorCount: 1,
      accountErrors: [{ accountId: 'account_internal_1', code: 'TERMINAL_IPC_TIMEOUT' }],
    }));
    expect(response.status).toBe(200);
    expect(mocks.tx.mT5Account.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: 'UNHEALTHY', monitoringStatus: 'ERROR' }),
    }));
    expect(mocks.queueCustomerEmail).toHaveBeenCalledTimes(1);
  });

  it('emails verified admins once for a transient verification error and suppresses repeats', async () => {
    mocks.tx.user.findMany.mockResolvedValue([{ id: 'admin-1', email: 'owner@example.test', name: 'Owner' }]);
    const body = {
      agentId: 'local-agent', version: '0.1.0', status: 'ERROR', accountsMonitored: 0, errorCount: 1,
      accountErrors: [{ accountId: 'account_internal_1', code: 'TERMINAL_IPC_TIMEOUT' }],
    };

    const first = await POST(request(body));
    expect(first.status).toBe(200);
    expect(mocks.queueCustomerEmail).toHaveBeenCalledTimes(1);
    expect(mocks.deliverEmailOutboxMessage).toHaveBeenCalledWith('outbox-alert-1');

    mocks.tx.mT5Account.findUnique.mockResolvedValue({
      id: 'account_internal_1', status: 'PENDING_VERIFICATION', monitoringStatus: 'ERROR',
      verificationNote: 'The MT5 desktop did not respond over its local IPC connection. Confirm it is connected to the registered demo account, then retry.',
      size: 'K10', category: 'BEGINNER', updatedAt: new Date('2026-11-16T00:00:00.000Z'),
    });
    mocks.tx.mT5Account.updateMany.mockClear();
    mocks.tx.auditLog.create.mockClear();
    mocks.queueCustomerEmail.mockClear();

    const repeated = await POST(request(body));
    expect(repeated.status).toBe(200);
    expect(mocks.tx.mT5Account.updateMany).not.toHaveBeenCalled();
    expect(mocks.tx.auditLog.create).not.toHaveBeenCalled();
    expect(mocks.queueCustomerEmail).not.toHaveBeenCalled();
  });

  it('rejects an unauthorized heartbeat before opening a database transaction', async () => {
    mocks.isAuthorizedMonitoringAgent.mockReturnValue(false);

    const response = await POST(request({
      agentId: 'local-agent', version: '0.1.0', status: 'HEALTHY',
      accountsMonitored: 0, errorCount: 0, accountErrors: [],
    }));

    expect(response.status).toBe(401);
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
  });
});
