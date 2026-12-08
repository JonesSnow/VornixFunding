import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const tx = {
    accountSnapshot: { findFirst: vi.fn(), upsert: vi.fn() },
    mT5Position: { upsert: vi.fn(), updateMany: vi.fn() },
    mT5Deal: { count: vi.fn() },
    $executeRaw: vi.fn(),
    mT5Account: { findUnique: vi.fn(), update: vi.fn() },
    auditLog: { create: vi.fn() },
    evaluation: { updateMany: vi.fn() },
    user: { findMany: vi.fn() },
    notification: { upsert: vi.fn() },
  };
  const prisma = {
    monitoringAgent: { upsert: vi.fn() },
    mT5Account: { findUnique: vi.fn() },
    mT5Deal: { count: vi.fn() },
    $transaction: vi.fn(),
  };
  return {
    tx,
    prisma,
    isMonitoringAgentKeyConfigured: vi.fn(),
    isAuthorizedMonitoringAgent: vi.fn(),
    allocateOldestPendingEvaluationForAccount: vi.fn(),
    allocateAnyCompatibleAccountForEvaluation: vi.fn(),
    autoActivateReadyEvaluationForAccount: vi.fn(),
    fulfillPaidCryptoOrdersForAccount: vi.fn(),
    processMonitoringRiskSnapshot: vi.fn(),
    queueCustomerEmail: vi.fn(),
    deliverEmailOutboxMessage: vi.fn(),
  };
});

vi.mock('@/lib/prisma', () => ({ getPrisma: () => mocks.prisma }));
vi.mock('@/lib/monitoring/agent-auth', () => ({
  isMonitoringAgentKeyConfigured: mocks.isMonitoringAgentKeyConfigured,
  isAuthorizedMonitoringAgent: mocks.isAuthorizedMonitoringAgent,
}));
vi.mock('@/lib/evaluations/activation', () => ({
  allocateOldestPendingEvaluationForAccount: mocks.allocateOldestPendingEvaluationForAccount,
  allocateAnyCompatibleAccountForEvaluation: mocks.allocateAnyCompatibleAccountForEvaluation,
  autoActivateReadyEvaluationForAccount: mocks.autoActivateReadyEvaluationForAccount,
}));
vi.mock('@/lib/payments/purchase', () => ({
  fulfillPaidCryptoOrdersForAccount: mocks.fulfillPaidCryptoOrdersForAccount,
}));
vi.mock('@/lib/evaluations/monitoring-risk-persistence', () => ({ processMonitoringRiskSnapshot: mocks.processMonitoringRiskSnapshot }));
vi.mock('@/lib/email/outbox', () => ({
  queueCustomerEmail: mocks.queueCustomerEmail,
  deliverEmailOutboxMessage: mocks.deliverEmailOutboxMessage,
}));

import { POST } from '@/app/api/monitoring/ingest/route';

const account = {
  id: 'mt5-account-1', login: '12345678', server: 'Vornix-Demo', currency: 'USD', size: 'K10', category: 'BEGINNER',
  leverage: 100, status: 'ASSIGNED', monitoringStatus: 'HEALTHY', password: 'mt5-plain-secret-should-not-appear', updatedAt: new Date('2026-11-16T00:00:00.000Z'),
};
const payload = {
  agentId: 'agent-local-a', accountId: account.id, login: account.login, server: account.server,
  currency: 'USD', accountMode: 'DEMO', terminalConnected: true, verificationComplete: false,
  timestamp: new Date(Date.now() - 5_000).toISOString(), balance: 10000, equity: 10050, profit: 50,
  margin: 500, freeMargin: 9550, marginLevel: 2010, leverage: 100,
  positions: [{
    ticket: 'position-1', symbol: 'EURUSD', side: 'BUY', volume: 0.1,
    openPrice: 1.1, currentPrice: 1.11, stopLoss: null, takeProfit: null,
    profit: 10, swap: 0, commission: null, openedAt: '2026-11-12T23:00:00.000Z',
  }],
  deals: [{
    ticket: 'deal-1', positionTicket: 'position-1', symbol: 'EURUSD', entry: 'OUT', type: 'BUY',
    volume: 0.1, price: 1.11, profit: 10, commission: 0, swap: 0,
    occurredAt: '2026-11-13T00:00:00.000Z',
  }],
};

function request(body: unknown) {
  return new NextRequest('http://127.0.0.1/api/monitoring/ingest', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
}

describe('MT5 monitoring ingestion', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isMonitoringAgentKeyConfigured.mockReturnValue(true);
    mocks.isAuthorizedMonitoringAgent.mockReturnValue(true);
    mocks.allocateOldestPendingEvaluationForAccount.mockResolvedValue({ assigned: false });
    mocks.allocateAnyCompatibleAccountForEvaluation.mockResolvedValue({ assigned: false });
    mocks.autoActivateReadyEvaluationForAccount.mockResolvedValue(false);
    mocks.fulfillPaidCryptoOrdersForAccount.mockResolvedValue(0);
    mocks.processMonitoringRiskSnapshot.mockResolvedValue({ status: 'NO_ACTIVE_EVALUATION', emailIds: [] });
    mocks.queueCustomerEmail.mockResolvedValue('outbox-verification-alert-1');
    mocks.deliverEmailOutboxMessage.mockResolvedValue('sent');
    mocks.prisma.mT5Account.findUnique.mockResolvedValue(account);
    mocks.prisma.mT5Deal.count.mockResolvedValue(0);
    mocks.prisma.$transaction.mockImplementation(async (callback) => callback(mocks.tx));
    mocks.tx.accountSnapshot.findFirst.mockResolvedValue(null);
    mocks.tx.accountSnapshot.upsert.mockResolvedValue({
      id: 'snapshot-1', timestamp: new Date(payload.timestamp), receivedAt: new Date(payload.timestamp),
      balance: payload.balance, equity: payload.equity, terminalConnected: true,
    });
    mocks.tx.mT5Position.upsert.mockResolvedValue({});
    mocks.tx.mT5Position.updateMany.mockResolvedValue({ count: 0 });
    mocks.tx.$executeRaw.mockResolvedValue(1);
    mocks.tx.mT5Deal.count.mockResolvedValue(0);
    mocks.tx.mT5Account.findUnique.mockResolvedValue(account);
    mocks.tx.mT5Account.update.mockResolvedValue({});
    mocks.tx.auditLog.create.mockResolvedValue({ id: 'audit-1' });
    mocks.tx.evaluation.updateMany.mockResolvedValue({ count: 0 });
    mocks.prisma.monitoringAgent.upsert.mockResolvedValue({});
    mocks.tx.user.findMany.mockResolvedValue([]);
    mocks.tx.notification.upsert.mockResolvedValue({});
  });

  it('persists account snapshots separately from position and deal records', async () => {
    const response = await POST(request(payload));
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body.accepted).toBe(true);
    expect(mocks.tx.accountSnapshot.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { accountId_agentId_timestamp: {
        accountId: account.id, agentId: payload.agentId, timestamp: new Date(payload.timestamp),
      } },
      create: expect.objectContaining({ equity: '10050', balance: '10000', profit: '50', accountId: account.id }),
    }));
    expect(mocks.tx.mT5Position.upsert).toHaveBeenCalledTimes(1);
    expect(mocks.tx.$executeRaw).toHaveBeenCalledTimes(1);
    expect(mocks.prisma.monitoringAgent.upsert).toHaveBeenCalledWith(expect.objectContaining({
      update: { lastHeartbeat: expect.any(Date) },
    }));
    expect(mocks.prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: 'Serializable', maxWait: 10_000, timeout: 45_000 });
    expect(mocks.processMonitoringRiskSnapshot).toHaveBeenCalledWith(expect.anything(), account.id, expect.objectContaining({
      id: 'snapshot-1', terminalConnected: true,
    }));
  });

  it('continues syncing a verified available stock account before allocation', async () => {
    const available = { ...account, status: 'AVAILABLE' };
    mocks.prisma.mT5Account.findUnique.mockResolvedValue(available);
    mocks.tx.mT5Account.findUnique.mockResolvedValue(available);

    const response = await POST(request({ ...payload, positions: [], deals: [] }));
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body.accepted).toBe(true);
    expect(body.verificationStatus).toBeUndefined();
    expect(mocks.tx.accountSnapshot.upsert).toHaveBeenCalled();
    expect(mocks.tx.mT5Account.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ monitoringStatus: 'DISABLED' }),
    }));
    expect(mocks.tx.mT5Account.update.mock.calls[0][0].data).not.toHaveProperty('status');
  });

  it('clears a transient verification error after a valid snapshot recovers', async () => {
    const recovering = {
      ...account,
      status: 'AVAILABLE',
      monitoringStatus: 'ERROR',
      verificationNote: 'The local MT5 terminal is disconnected.',
    };
    mocks.prisma.mT5Account.findUnique.mockResolvedValue(recovering);
    mocks.tx.mT5Account.findUnique.mockResolvedValue(recovering);

    const response = await POST(request({ ...payload, positions: [], deals: [] }));

    expect(response.status).toBe(201);
    expect(mocks.tx.mT5Account.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ monitoringStatus: 'DISABLED', verificationNote: 'Idle stock health check passed in the local MT5 desktop agent.' }),
    }));
  });

  it('keeps a reserved checkout account in the monitoring loop and retries paid-order fulfilment', async () => {
    const reserved = { ...account, status: 'RESERVED' };
    mocks.prisma.mT5Account.findUnique.mockResolvedValue(reserved);
    mocks.tx.mT5Account.findUnique.mockResolvedValue(reserved);
    mocks.fulfillPaidCryptoOrdersForAccount.mockResolvedValue(1);

    const response = await POST(request({ ...payload, positions: [], deals: [] }));
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body.accepted).toBe(true);
    expect(body.cryptoOrdersFulfilled).toBe(1);
    expect(mocks.tx.accountSnapshot.upsert).toHaveBeenCalled();
    expect(mocks.processMonitoringRiskSnapshot).toHaveBeenCalledWith(expect.anything(), account.id, expect.anything());
    expect(mocks.fulfillPaidCryptoOrdersForAccount).toHaveBeenCalledWith(account.id);
  });

  it('marks available stock unhealthy when its live MT5 identity no longer matches', async () => {
    const available = { ...account, status: 'AVAILABLE' };
    mocks.prisma.mT5Account.findUnique.mockResolvedValue(available);
    mocks.tx.mT5Account.findUnique.mockResolvedValue(available);

    const response = await POST(request({ ...payload, login: '99999999' }));
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.error).toMatch(/did not match/i);
    expect(mocks.tx.mT5Account.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: 'UNHEALTHY', monitoringStatus: 'DISABLED' }),
    }));
  });

  it('rejects a mismatched assigned report without failing or removing the trader from the retry queue', async () => {
    const response = await POST(request({ ...payload, login: '99999999' }));

    expect(response.status).toBe(409);
    expect(mocks.tx.mT5Account.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ monitoringStatus: 'ERROR' }),
    }));
    expect(mocks.tx.mT5Account.update.mock.calls[0][0].data).not.toHaveProperty('status');
    expect(mocks.tx.evaluation.updateMany).not.toHaveBeenCalled();
    expect(mocks.tx.accountSnapshot.upsert).not.toHaveBeenCalled();
  });

  it('does not repeat the assigned-account alert for the same rejected report', async () => {
    const recovering = {
      ...account, monitoringStatus: 'ERROR',
      verificationNote: 'MT5 login or server did not match the registered inventory record.',
    };
    mocks.prisma.mT5Account.findUnique.mockResolvedValue(recovering);
    mocks.tx.mT5Account.findUnique.mockResolvedValue(recovering);
    const response = await POST(request({ ...payload, login: '99999999' }));
    expect(response.status).toBe(409);
    expect(mocks.tx.mT5Account.update).not.toHaveBeenCalled();
    expect(mocks.tx.auditLog.create).not.toHaveBeenCalled();
    expect(mocks.queueCustomerEmail).not.toHaveBeenCalled();
  });

  it('clears an assigned-account login error after a valid fresh report', async () => {
    const recovering = { ...account, monitoringStatus: 'ERROR', verificationNote: 'The local MT5 terminal could not verify this account.' };
    mocks.prisma.mT5Account.findUnique.mockResolvedValue(recovering);
    mocks.tx.mT5Account.findUnique.mockResolvedValue(recovering);
    const response = await POST(request({ ...payload, positions: [], deals: [] }));
    expect(response.status).toBe(201);
    expect(mocks.tx.mT5Account.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ monitoringStatus: 'HEALTHY', verificationNote: null }),
    }));
    expect(mocks.processMonitoringRiskSnapshot).toHaveBeenCalledOnce();
  });

  it('records an automated stage transition and attempts the next compatible stock assignment', async () => {
    mocks.processMonitoringRiskSnapshot.mockResolvedValue({
      status: 'ADVANCED', evaluationId: 'evaluation-1', emailIds: ['email-stage-1'], allocateNextAccount: true,
    });
    mocks.allocateAnyCompatibleAccountForEvaluation.mockResolvedValue({ assigned: true, accountId: 'account-2' });

    const response = await POST(request(payload));
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body.riskStatus).toBe('ADVANCED');
    expect(body.allocationStatus).toBe('ASSIGNED');
    expect(mocks.deliverEmailOutboxMessage).not.toHaveBeenCalled();
    expect(mocks.allocateAnyCompatibleAccountForEvaluation).toHaveBeenCalledWith('evaluation-1');
  });

  it('uses the same unique snapshot key when an agent retries a report', async () => {
    const first = await POST(request(payload));
    const retry = await POST(request(payload));

    expect(first.status).toBe(201);
    expect(retry.status).toBe(201);
    expect(mocks.tx.accountSnapshot.upsert).toHaveBeenCalledTimes(2);
    expect(mocks.tx.accountSnapshot.upsert.mock.calls[0][0].where).toEqual(mocks.tx.accountSnapshot.upsert.mock.calls[1][0].where);
  });

  it('records the successful first demo verification with the account activation', async () => {
    mocks.prisma.mT5Account.findUnique.mockResolvedValue({ ...account, status: 'PENDING_VERIFICATION' });
    mocks.tx.mT5Account.findUnique.mockResolvedValue({ ...account, status: 'PENDING_VERIFICATION' });
    const response = await POST(request({ ...payload, positions: [], deals: [], verificationComplete: true }));
    const body = await response.json();

    expect(response.status, JSON.stringify(body)).toBe(201);
    expect(body.verificationStatus).toBe('VERIFIED');
    expect(mocks.tx.mT5Account.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: 'AVAILABLE', accountMode: 'DEMO' }),
    }));
    expect(mocks.tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: 'VERIFY_MT5_DEMO_ACCOUNT', actorType: 'SERVICE' }),
    }));
    expect(mocks.allocateOldestPendingEvaluationForAccount).toHaveBeenCalledWith(account.id);
  });

  it('stores the observed MT5 leverage when verifying inventory without a preset leverage', async () => {
    const pendingAccount = { ...account, leverage: null, status: 'PENDING_VERIFICATION' };
    mocks.prisma.mT5Account.findUnique.mockResolvedValue(pendingAccount);
    mocks.tx.mT5Account.findUnique.mockResolvedValue(pendingAccount);

    const response = await POST(request({ ...payload, positions: [], deals: [], verificationComplete: true }));

    expect(response.status).toBe(201);
    expect(mocks.tx.mT5Account.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: 'AVAILABLE', leverage: 100 }),
    }));
  });

  it.each([null, 500])('verifies reset stock by login and matching balance when reported leverage is %s', async (leverage) => {
    const pendingAccount = { ...account, leverage: 100, status: 'PENDING_VERIFICATION' };
    mocks.prisma.mT5Account.findUnique.mockResolvedValue(pendingAccount);
    mocks.tx.mT5Account.findUnique.mockResolvedValue(pendingAccount);

    const response = await POST(request({ ...payload, leverage, positions: [], deals: [], verificationComplete: true }));
    const body = await response.json();

    expect(response.status, JSON.stringify(body)).toBe(201);
    expect(body.verificationStatus).toBe('VERIFIED');
    expect(mocks.tx.mT5Account.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: 'AVAILABLE', monitoringStatus: 'DISABLED' }),
    }));
  });

  it('allows balance-only MT5 history without requiring a clean MT5 history', async () => {
    const pendingAccount = { ...account, status: 'PENDING_VERIFICATION' };
    mocks.prisma.mT5Account.findUnique.mockResolvedValue(pendingAccount);
    mocks.tx.mT5Account.findUnique.mockResolvedValue(pendingAccount);
    const balanceCredit = {
      ...payload.deals[0], ticket: 'balance-credit-1', positionTicket: null, symbol: '',
      type: '2', volume: 0, profit: 0, commission: 0, swap: 0,
    };

    const response = await POST(request({ ...payload, positions: [], deals: [balanceCredit], verificationComplete: true }));
    const body = await response.json();

    expect(response.status, JSON.stringify(body)).toBe(201);
    expect(body.verificationStatus).toBe('VERIFIED');
    expect(mocks.prisma.mT5Deal.count).not.toHaveBeenCalled();
    expect(JSON.parse(mocks.tx.$executeRaw.mock.calls[0][2])).toEqual([
      expect.objectContaining({ ticket: 'balance-credit-1', type: '2', symbol: '' }),
    ]);
  });

  it('ingests standalone commission deals without a symbol for risk reconciliation', async () => {
    const pendingAccount = { ...account, status: 'PENDING_VERIFICATION' };
    mocks.prisma.mT5Account.findUnique.mockResolvedValue(pendingAccount);
    mocks.tx.mT5Account.findUnique.mockResolvedValue(pendingAccount);
    const commission = {
      ...payload.deals[0], ticket: 'standalone-commission-1', positionTicket: null, symbol: '',
      type: '7', volume: 0, profit: 0, commission: -2.5, swap: 0,
    };

    const response = await POST(request({ ...payload, positions: [], deals: [commission], verificationComplete: true }));
    const body = await response.json();

    expect(response.status, JSON.stringify(body)).toBe(201);
    expect(body.verificationStatus).toBe('VERIFIED');
    expect(JSON.parse(mocks.tx.$executeRaw.mock.calls[0][2])).toEqual([
      expect.objectContaining({ ticket: 'standalone-commission-1', type: '7', symbol: '', commission: -2.5 }),
    ]);
  });

  it('keeps inventory unavailable when the first MT5 balance does not match its registered size', async () => {
    mocks.prisma.mT5Account.findUnique.mockResolvedValue({ ...account, status: 'PENDING_VERIFICATION' });
    mocks.tx.mT5Account.findUnique.mockResolvedValue({ ...account, status: 'PENDING_VERIFICATION' });

    const response = await POST(request({ ...payload, balance: 9_500, verificationComplete: true }));
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.error).toMatch(/balance does not match/i);
    expect(body.error).toContain('Detected USD 9,500.00; expected USD 10,000.00 for $10K.');
    expect(mocks.tx.mT5Account.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        status: 'UNHEALTHY',
        verificationNote: expect.stringContaining('Detected USD 9,500.00; expected USD 10,000.00 for $10K.'),
      }),
    }));
  });

  it.each(['AVAILABLE', 'RESERVED'])('marks %s inventory unhealthy when its live balance no longer matches its registered size', async (status) => {
    const stock = { ...account, status };
    mocks.prisma.mT5Account.findUnique.mockResolvedValue(stock);
    mocks.tx.mT5Account.findUnique.mockResolvedValue(stock);

    const response = await POST(request({ ...payload, balance: 9_500, positions: [], deals: [] }));
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.error).toMatch(/balance does not match/i);
    expect(mocks.tx.mT5Account.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: 'UNHEALTHY', monitoringStatus: 'DISABLED' }),
    }));
    expect(mocks.tx.accountSnapshot.upsert).not.toHaveBeenCalled();
  });

  it.each(['PENDING_VERIFICATION', 'AVAILABLE', 'RESERVED'])('verifies %s stock when its balance and login are correct, even with old positions', async (status) => {
    const stock = { ...account, status };
    mocks.prisma.mT5Account.findUnique.mockResolvedValue(stock);
    mocks.tx.mT5Account.findUnique.mockResolvedValue(stock);

    const response = await POST(request({ ...payload, deals: [], verificationComplete: true }));
    const body = await response.json();

    expect(response.status, JSON.stringify(body)).toBe(201);
    expect(body.error).toBeUndefined();
    expect(mocks.tx.accountSnapshot.upsert).toHaveBeenCalled();
  });

  it('does not reject reserved checkout stock for retained trading history', async () => {
    const reserved = { ...account, status: 'RESERVED' };
    mocks.prisma.mT5Account.findUnique.mockResolvedValue(reserved);
    mocks.tx.mT5Account.findUnique.mockResolvedValue(reserved);
    mocks.prisma.mT5Deal.count.mockResolvedValue(1);
    mocks.tx.mT5Deal.count.mockResolvedValue(1);

    const response = await POST(request({ ...payload, positions: [], deals: [] }));
    const body = await response.json();

    expect(response.status, JSON.stringify(body)).toBe(201);
    expect(body.error).toBeUndefined();
    expect(mocks.tx.accountSnapshot.upsert).toHaveBeenCalled();
  });

  it('emails verified administrators about a size mismatch without including broker credentials', async () => {
    mocks.prisma.mT5Account.findUnique.mockResolvedValue({ ...account, status: 'PENDING_VERIFICATION' });
    mocks.tx.mT5Account.findUnique.mockResolvedValue({ ...account, status: 'PENDING_VERIFICATION' });
    mocks.tx.user.findMany.mockResolvedValue([{ email: 'owner@example.test', name: 'Owner' }]);

    const response = await POST(request({ ...payload, balance: 9_500, verificationComplete: true }));

    expect(response.status).toBe(409);
    expect(mocks.queueCustomerEmail).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      to: 'owner@example.test',
      title: expect.stringMatching(/needs attention/i),
      paragraphs: expect.arrayContaining([expect.stringMatching(/\$10K/i)]),
    }));
    expect(mocks.deliverEmailOutboxMessage).toHaveBeenCalledWith('outbox-verification-alert-1');
    const serialized = JSON.stringify(mocks.queueCustomerEmail.mock.calls);
    expect(serialized).not.toContain('mt5-plain-secret-should-not-appear');
  });

  it('audits an assigned MT5 identity mismatch as a retryable monitoring error', async () => {
    const response = await POST(request({ ...payload, login: '99999999' }));
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.error).toMatch(/did not match/i);
    expect(mocks.tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: 'RECORD_MT5_ACCOUNT_MONITORING_ERROR', actorType: 'SERVICE' }),
    }));
  });

  it('does not mark an account unhealthy when its identity changed during mismatch handling', async () => {
    mocks.tx.mT5Account.findUnique.mockResolvedValue({ ...account, login: '99999999', server: payload.server });

    const response = await POST(request({ ...payload, login: '99999999' }));

    expect(response.status).toBe(409);
    expect(mocks.tx.mT5Account.update).not.toHaveBeenCalled();
    expect(mocks.tx.evaluation.updateMany).not.toHaveBeenCalled();
    expect(mocks.tx.auditLog.create).not.toHaveBeenCalled();
  });

  it('rechecks account authorization inside the write transaction', async () => {
    mocks.tx.mT5Account.findUnique.mockResolvedValue({ ...account, status: 'RETIRED' });

    const response = await POST(request(payload));

    expect(response.status).toBe(409);
    expect(mocks.tx.accountSnapshot.upsert).not.toHaveBeenCalled();
    expect(mocks.tx.mT5Position.upsert).not.toHaveBeenCalled();
    expect(mocks.tx.$executeRaw).not.toHaveBeenCalled();
  });

  it('rejects older snapshots before changing positions or account state', async () => {
    mocks.tx.accountSnapshot.findFirst.mockResolvedValue({ timestamp: new Date() });
    const response = await POST(request(payload));
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.error).toMatch(/out-of-order/i);
    expect(mocks.tx.accountSnapshot.upsert).not.toHaveBeenCalled();
    expect(mocks.tx.mT5Position.upsert).not.toHaveBeenCalled();
    expect(mocks.tx.mT5Account.update).not.toHaveBeenCalled();
  });

  it('rejects payloads that do not contain finite account values', async () => {
    const response = await POST(request({ ...payload, equity: Number.NaN }));
    expect(response.status).toBe(400);
    expect(mocks.prisma.mT5Account.findUnique).not.toHaveBeenCalled();
  });

  it('rejects an old source snapshot before account verification or persistence', async () => {
    const response = await POST(request({
      ...payload,
      timestamp: new Date(Date.now() - 95_000).toISOString(),
      verificationComplete: true,
    }));
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.error).toMatch(/snapshot is stale/i);
    expect(mocks.prisma.mT5Account.findUnique).not.toHaveBeenCalled();
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
  });
});
