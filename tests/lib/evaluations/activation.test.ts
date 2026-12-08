import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  activateEvaluation,
  assignAccountToEvaluation,
  calculateRiskFloors,
  createEvaluation,
  getEvaluationById,
} from '@/lib/evaluations/activation';
import { AccountSize } from '@/types';
import { deliverEmailOutboxMessage } from '@/lib/email/outbox';

const mocks = vi.hoisted(() => ({
  tx: {
    evaluation: { findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
    order: { create: vi.fn(), findFirst: vi.fn() },
    user: { findUnique: vi.fn() },
    product: { findUnique: vi.fn() },
    mT5Account: { findUnique: vi.fn(), findMany: vi.fn(), updateMany: vi.fn() },
    accountSnapshot: { findFirst: vi.fn() },
    mT5Position: { findFirst: vi.fn() },
    mT5Deal: { findFirst: vi.fn() },
    evaluationAllocation: { create: vi.fn() },
    auditLog: { create: vi.fn() },
    notification: { upsert: vi.fn() },
    queueCustomerEmail: vi.fn(),
  },
  prisma: {
    $transaction: vi.fn(),
    mT5Account: { findUnique: vi.fn() },
    evaluation: { findMany: vi.fn() },
  },
  getPrisma: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({ getPrisma: mocks.getPrisma }));
vi.mock('@/lib/email/outbox', () => ({
  queueCustomerEmail: mocks.tx.queueCustomerEmail,
  deliverEmailOutboxMessage: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/lib/monitoring/credentials', () => ({ decryptCredential: vi.fn(() => 'plain-master-password') }));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getPrisma.mockReturnValue(null);
  mocks.prisma.$transaction.mockImplementation((callback) => callback(mocks.tx));
  mocks.tx.order.findFirst.mockResolvedValue({ id: 'order-1' });
  mocks.tx.mT5Position.findFirst.mockResolvedValue(null);
  mocks.tx.mT5Deal.findFirst.mockResolvedValue(null);
  mocks.tx.queueCustomerEmail.mockResolvedValue('email-1');
});

describe('Evaluation lifecycle', () => {
  it('calculates stage floors using the configured account size', () => {
    expect(calculateRiskFloors(AccountSize.K25, 5, 10)).toEqual({ dailyFloor: 23750, overallFloor: 22500 });
    expect(calculateRiskFloors(AccountSize.K100, 4, 8)).toEqual({ dailyFloor: 96000, overallFloor: 92000 });
  });

  it('requires confirmed checkout before creating an evaluation', async () => {
    const result = await createEvaluation({ customerId: 'customer-1', productId: 'product-1' });
    expect(result).toEqual({ success: false, error: 'A confirmed checkout is required before an evaluation can be created or an account can be assigned' });
  });

  it('requires a confirmed checkout before creating an evaluation or assigning stock', async () => {
    mocks.getPrisma.mockReturnValue(mocks.prisma);

    const result = await createEvaluation({ customerId: 'customer-1', productId: 'product-1' });

    expect(result).toEqual({ success: false, error: 'A confirmed checkout is required before an evaluation can be created or an account can be assigned' });
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
    expect(mocks.tx.order.create).not.toHaveBeenCalled();
    expect(mocks.tx.mT5Account.updateMany).not.toHaveBeenCalled();
  });
  it('does not activate, allocate or complete without the database', async () => {
    await expect(activateEvaluation({ evaluationId: 'eval-1', adminId: 'admin-1', action: 'activate' }))
      .resolves.toMatchObject({ success: false, error: 'Local database unavailable' });
    await expect(assignAccountToEvaluation({ evaluationId: 'eval-1', adminId: 'admin-1', accountId: 'account-1' }))
      .resolves.toMatchObject({ success: false, error: 'Local database unavailable' });
    await expect(getEvaluationById('eval-1')).resolves.toBeNull();
  });

  it('keeps a verified evaluation active when its queued email cannot be delivered immediately', async () => {
    mocks.getPrisma.mockReturnValue(mocks.prisma);
    const startDate = new Date();
    mocks.tx.evaluation.findUnique.mockResolvedValue({
      id: 'eval-1', status: 'PENDING', phase: 'EVALUATION', customerId: 'customer-1', productId: 'product-1', orderId: 'order-1',
      startingBalance: '10000', currentBalance: '10000', highestEquity: '10000', dailyLossFloor: '9500', overallLossFloor: '9000',
      currentStage: 'ONE', accountId: 'account-1',
      product: { id: 'product-1', name: 'Beginner 10K', category: 'BEGINNER', size: 'K10', currency: 'USD', price: '12', stages: [{ id: 'stage-1', name: 'Foundation', stage: 'ONE', target: '5', dailyLoss: '5', overallLoss: '10', overallLossType: 'STATIC', tradingDays: 3 }] },
      account: { id: 'account-1', accountId: 'demo-10k', broker: 'Demo', server: 'Demo-Server', login: '100001', size: 'K10', category: 'BEGINNER', currency: 'USD', status: 'ASSIGNED', monitoringStatus: 'HEALTHY', accountMode: 'DEMO', lastHeartbeat: startDate, assignedAt: new Date(startDate.getTime() - 5_000) },
    });
    mocks.tx.accountSnapshot.findFirst.mockResolvedValue({ timestamp: startDate, balance: '10000.00', equity: '10000.00', terminalConnected: true });
    mocks.tx.evaluation.update.mockResolvedValue({
      id: 'eval-1', status: 'ACTIVE', phase: 'EVALUATION', customerId: 'customer-1', productId: 'product-1',
      startingBalance: '10000', currentBalance: '10000', highestEquity: '10000', dailyLossFloor: '9500', overallLossFloor: '9000',
      currentStage: 'ONE', accountId: 'account-1', startDate,
      product: { id: 'product-1', name: 'Beginner 10K', category: 'BEGINNER', size: 'K10', currency: 'USD', price: '12', stages: [{ id: 'stage-1', name: 'Foundation', stage: 'ONE', target: '5', dailyLoss: '5', overallLoss: '10', overallLossType: 'STATIC', tradingDays: 3 }] },
      account: { id: 'account-1', accountId: 'demo-10k', broker: 'Demo', server: 'Demo-Server', login: '100001', size: 'K10', category: 'BEGINNER', currency: 'USD', status: 'ASSIGNED', monitoringStatus: 'HEALTHY', accountMode: 'DEMO', lastHeartbeat: startDate },
    });
    vi.mocked(deliverEmailOutboxMessage).mockRejectedValueOnce(new Error('Outbox temporarily unavailable'));

    const result = await activateEvaluation({ evaluationId: 'eval-1', adminId: 'admin-1', action: 'activate' });

    expect(result).toMatchObject({ success: true, evaluation: { id: 'eval-1', status: 'ACTIVE', phase: 'EVALUATION' } });
    expect(mocks.tx.evaluation.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'eval-1' }, data: expect.objectContaining({ status: 'ACTIVE' }),
    }));
  });

  it('does not activate an evaluation without a confirmed order', async () => {
    mocks.getPrisma.mockReturnValue(mocks.prisma);
    mocks.tx.order.findFirst.mockResolvedValue(null);
    mocks.tx.evaluation.findUnique.mockResolvedValue({
      id: 'eval-1', orderId: 'order-1', productId: 'product-1', customerId: 'customer-1', status: 'PENDING',
      product: { size: 'K10' },
      account: { id: 'account-1', status: 'ASSIGNED', accountMode: 'DEMO', monitoringStatus: 'HEALTHY', assignedAt: new Date(Date.now() - 5_000) },
    });
    mocks.tx.accountSnapshot.findFirst.mockResolvedValue({ timestamp: new Date(), balance: '10000.00', equity: '10000.00', terminalConnected: true });

    const result = await activateEvaluation({ evaluationId: 'eval-1', adminId: 'admin-1', action: 'activate' });

    expect(result).toMatchObject({ success: false, error: expect.stringMatching(/confirmed purchase or complimentary order/i) });
    expect(mocks.tx.evaluation.update).not.toHaveBeenCalled();
  });

  it('refuses activation when the assigned demo balance no longer matches the programme size', async () => {
    mocks.getPrisma.mockReturnValue(mocks.prisma);
    mocks.tx.evaluation.findUnique.mockResolvedValue({
      id: 'eval-1', orderId: 'order-1', productId: 'product-1',
      status: 'PENDING',
      phase: 'EVALUATION',
      customerId: 'customer-1',
      accountId: 'account-1',
      currentStage: 'ONE',
      product: { size: 'K10', stages: [{ stage: 'ONE', dailyLoss: '5', overallLoss: '10' }] },
      account: { id: 'account-1', size: 'K10', status: 'ASSIGNED', accountMode: 'DEMO', monitoringStatus: 'HEALTHY', assignedAt: new Date(Date.now() - 5_000) },
    });
    mocks.tx.accountSnapshot.findFirst.mockResolvedValue({ timestamp: new Date(), balance: '9900.00', equity: '9900.00', terminalConnected: true });

    const result = await activateEvaluation({ evaluationId: 'eval-1', adminId: 'admin-1', action: 'activate' });

    expect(result).toEqual({ success: false, error: 'The latest MT5 balance must match the account size before it can be used' });
    expect(mocks.tx.evaluation.update).not.toHaveBeenCalled();
  });

  it('refuses activation when the assigned account has a floating loss', async () => {
    mocks.getPrisma.mockReturnValue(mocks.prisma);
    const now = new Date();
    mocks.tx.evaluation.findUnique.mockResolvedValue({
      id: 'eval-1', status: 'PENDING', phase: 'EVALUATION', customerId: 'customer-1', productId: 'product-1', orderId: 'order-1', accountId: 'account-1', currentStage: 'ONE',
      product: { size: 'K10', stages: [{ stage: 'ONE', dailyLoss: '5', overallLoss: '10' }] },
      account: { id: 'account-1', status: 'ASSIGNED', accountMode: 'DEMO', monitoringStatus: 'HEALTHY', assignedAt: new Date(now.getTime() - 5_000) },
    });
    mocks.tx.accountSnapshot.findFirst.mockResolvedValue({ timestamp: now, balance: '10000.00', equity: '9900.00', terminalConnected: true });

    const result = await activateEvaluation({ evaluationId: 'eval-1', adminId: null, action: 'activate' });

    expect(result).toMatchObject({ success: false, error: expect.stringMatching(/review.*account/i) });
    expect(mocks.tx.evaluation.update).not.toHaveBeenCalled();
  });

  it.each(['open position', 'earlier trading deal'])('allows activation when MT5 retains %s', async (condition) => {
    mocks.getPrisma.mockReturnValue(mocks.prisma);
    const now = new Date();
    mocks.tx.evaluation.findUnique.mockResolvedValue({
      id: 'eval-1', status: 'PENDING', phase: 'EVALUATION', customerId: 'customer-1', productId: 'product-1', orderId: 'order-1', accountId: 'account-1', currentStage: 'ONE',
      product: { size: 'K10', stages: [{ stage: 'ONE', dailyLoss: '5', overallLoss: '10' }] },
      account: { id: 'account-1', status: 'ASSIGNED', accountMode: 'DEMO', monitoringStatus: 'HEALTHY', assignedAt: new Date(now.getTime() - 5_000) },
    });
    mocks.tx.accountSnapshot.findFirst.mockResolvedValue({ timestamp: now, balance: '10000.00', equity: '10000.00', terminalConnected: true });
    if (condition === 'open position') mocks.tx.mT5Position.findFirst.mockResolvedValue({ id: 'position-1' });
    if (condition === 'earlier trading deal') mocks.tx.mT5Deal.findFirst.mockResolvedValue({ id: 'deal-1' });

    const result = await activateEvaluation({ evaluationId: 'eval-1', adminId: null, action: 'activate' });

    expect(result).toMatchObject({ success: true });
    expect(mocks.tx.evaluation.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'ACTIVE' }) }));
  });

  it('requires a successful one-time MT5 verification before assigning idle stock', async () => {
    mocks.getPrisma.mockReturnValue(mocks.prisma);
    mocks.tx.evaluation.findUnique.mockResolvedValue({
      id: 'eval-1', orderId: 'order-1', productId: 'product-1',
      status: 'PENDING',
      accountId: null,
      customerId: 'customer-1',
      currentStage: 'STAGE_1',
      product: {
        isPublished: true,
        category: 'BEGINNER',
        size: 'K10',
        currency: 'USD',
        stages: [{ stage: 'STAGE_1', dailyLoss: 5, overallLoss: 10 }],
      },
      customer: { name: 'Test Trader', email: 'trader@example.test' },
    });
    mocks.tx.mT5Account.findUnique.mockResolvedValue({
      id: 'account-1',
      status: 'AVAILABLE',
      accountMode: 'DEMO',
      monitoringStatus: 'DISABLED',
      lastVerifiedAt: null,
      category: 'BEGINNER',
      size: 'K10',
      currency: 'USD',
    });
    mocks.tx.accountSnapshot.findFirst.mockResolvedValue(null);
    mocks.tx.mT5Account.updateMany.mockResolvedValue({ count: 1 });

    const result = await assignAccountToEvaluation({ evaluationId: 'eval-1', adminId: 'admin-1', accountId: 'account-1' });

    expect(result).toEqual({ success: false, error: 'This account needs its initial MT5 verification before it can be assigned' });
    expect(mocks.tx.mT5Account.updateMany).not.toHaveBeenCalled();
  });

  it('refuses allocation when the latest MT5 balance no longer matches the listed account size', async () => {
    mocks.getPrisma.mockReturnValue(mocks.prisma);
    mocks.tx.evaluation.findUnique.mockResolvedValue({
      id: 'eval-1', orderId: 'order-1', productId: 'product-1',
      status: 'PENDING',
      accountId: null,
      customerId: 'customer-1',
      currentStage: 'ONE',
      product: {
        isPublished: true,
        category: 'BEGINNER',
        size: 'K5',
        currency: 'USD',
        stages: [{ stage: 'ONE', dailyLoss: 5, overallLoss: 10 }],
      },
      customer: { name: 'Test Trader', email: 'trader@example.test' },
    });
    mocks.tx.mT5Account.findUnique.mockResolvedValue({
      id: 'account-1',
      status: 'AVAILABLE',
      accountMode: 'DEMO',
      monitoringStatus: 'DISABLED',
      lastVerifiedAt: new Date('2026-11-01T00:00:00.000Z'),
      category: 'BEGINNER',
      size: 'K5',
      currency: 'USD',
    });
    mocks.tx.accountSnapshot.findFirst.mockResolvedValue({ timestamp: new Date(), balance: '4900.00' });

    const result = await assignAccountToEvaluation({ evaluationId: 'eval-1', adminId: 'admin-1', accountId: 'account-1' });

    expect(result).toEqual({ success: false, error: 'The latest MT5 balance must match the account size before it can be used' });
    expect(mocks.tx.mT5Account.updateMany).not.toHaveBeenCalled();
  });

  it.each(['open position', 'trading deal'])('assigns verified idle stock with retained %s', async (condition) => {
    mocks.getPrisma.mockReturnValue(mocks.prisma);
    mocks.tx.evaluation.findUnique.mockResolvedValue({
      id: 'eval-1', status: 'PENDING', accountId: null, customerId: 'customer-1', productId: 'product-1', orderId: 'order-1', currentStage: 'ONE',
      product: { isPublished: true, category: 'BEGINNER', size: 'K5', currency: 'USD', stages: [{ stage: 'ONE', dailyLoss: '5', overallLoss: '10' }] },
      customer: { name: 'Test Trader', email: 'trader@example.test' },
    });
    const stock = {
      id: 'account-1', status: 'AVAILABLE', accountMode: 'DEMO', monitoringStatus: 'DISABLED',
      lastVerifiedAt: new Date('2026-11-01T00:00:00.000Z'), category: 'BEGINNER', size: 'K5', currency: 'USD', password: 'encrypted-password',
    };
    mocks.tx.mT5Account.findUnique.mockResolvedValue(stock);
    mocks.tx.accountSnapshot.findFirst.mockResolvedValue({ timestamp: new Date(), balance: '5000.00' });
    if (condition === 'open position') mocks.tx.mT5Position.findFirst.mockResolvedValue({ id: 'position-1' });
    else mocks.tx.mT5Deal.findFirst.mockResolvedValue({ id: 'deal-1' });

    const result = await assignAccountToEvaluation({ evaluationId: 'eval-1', adminId: 'admin-1', accountId: 'account-1' });

    expect(result).toMatchObject({ success: true });
    expect(mocks.tx.mT5Account.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'ASSIGNED' }) }));
    expect(mocks.tx.mT5Position.findFirst).not.toHaveBeenCalled();
    expect(mocks.tx.mT5Deal.findFirst).not.toHaveBeenCalled();
  });

  it('does not allocate demo inventory to an evaluation without a confirmed order', async () => {
    mocks.getPrisma.mockReturnValue(mocks.prisma);
    mocks.tx.order.findFirst.mockResolvedValue(null);
    mocks.tx.evaluation.findUnique.mockResolvedValue({
      id: 'eval-1', orderId: 'order-1', productId: 'product-1', customerId: 'customer-1', status: 'PENDING', accountId: null, currentStage: 'ONE',
      product: { isPublished: true, category: 'BEGINNER', size: 'K5', currency: 'USD', stages: [{ stage: 'ONE', dailyLoss: 5, overallLoss: 10 }] },
    });

    const result = await assignAccountToEvaluation({ evaluationId: 'eval-1', adminId: 'admin-1', accountId: 'account-1' });

    expect(result).toMatchObject({ success: false, error: expect.stringMatching(/confirmed purchase or complimentary order/i) });
    expect(mocks.tx.mT5Account.updateMany).not.toHaveBeenCalled();
  });

  it('assigns verified idle inventory to the oldest pending evaluation and starts monitoring', async () => {
    mocks.getPrisma.mockReturnValue(mocks.prisma);
    mocks.prisma.mT5Account.findUnique.mockResolvedValue({
      id: 'account-1', status: 'AVAILABLE', accountMode: 'DEMO', monitoringStatus: 'DISABLED', password: 'encrypted-password',
      lastVerifiedAt: new Date('2026-11-01T00:00:00.000Z'), category: 'BEGINNER', size: 'K5', currency: 'USD',
    });
    mocks.prisma.evaluation.findMany.mockResolvedValue([{ id: 'eval-oldest' }, { id: 'eval-newer' }]);
    mocks.tx.evaluation.findUnique.mockResolvedValue({
      id: 'eval-oldest', status: 'PENDING', accountId: null, customerId: 'customer-1', productId: 'product-1', orderId: 'order-1', currentStage: 'ONE',
      product: { id: 'product-1', isPublished: false, category: 'BEGINNER', size: 'K5', currency: 'USD', stages: [{ stage: 'ONE', dailyLoss: 5, overallLoss: 10 }] },
      customer: { name: 'Test Trader', email: 'trader@example.test' },
    });
    mocks.tx.mT5Account.findUnique.mockResolvedValue({
      id: 'account-1', status: 'AVAILABLE', accountMode: 'DEMO', monitoringStatus: 'DISABLED', password: 'encrypted-password',
      lastVerifiedAt: new Date('2026-11-01T00:00:00.000Z'),
      category: 'BEGINNER', size: 'K5', currency: 'USD', accountId: 'demo-5k-1', broker: 'Demo Broker', server: 'Demo-Server', login: '123456',
    });
    mocks.tx.accountSnapshot.findFirst.mockResolvedValue({ timestamp: new Date('2026-11-01T00:00:00.000Z'), balance: '5000.00' });
    mocks.tx.mT5Account.updateMany.mockResolvedValue({ count: 1 });
    mocks.tx.evaluation.update.mockResolvedValue({
      id: 'eval-oldest', status: 'PENDING', customerId: 'customer-1', productId: 'product-1', accountId: 'account-1',
      startingBalance: 5000, currentBalance: 5000, highestEquity: 5000, dailyLossFloor: 4750, overallLossFloor: 4500, currentStage: 'ONE',
      product: { id: 'product-1', name: 'Beginner 5K', category: 'BEGINNER', size: 'K5', currency: 'USD', price: 7, stages: [] },
      account: { id: 'account-1', accountId: 'demo-5k-1', broker: 'Demo Broker', server: 'Demo-Server', login: '123456', size: 'K5', category: 'BEGINNER', currency: 'USD', status: 'ASSIGNED', monitoringStatus: 'STARTING', lastHeartbeat: null },
      createdAt: new Date(), updatedAt: new Date(),
    });

    const { allocateOldestPendingEvaluationForAccount } = await import('@/lib/evaluations/activation');
    const result = await allocateOldestPendingEvaluationForAccount('account-1');

    expect(result).toEqual({ assigned: true, evaluationId: 'eval-oldest' });
    const assignmentEmail = mocks.tx.queueCustomerEmail.mock.calls
      .map(([_writer, message]) => message)
      .find((message) => message.subject === 'A trading account was assigned to your VORNIX evaluation');
    expect(assignmentEmail?.paragraphs.join(' ')).toContain('Broker: Demo Broker. Server: Demo-Server. MT5 login: 123456. Master password: plain-master-password.');
    expect(mocks.prisma.evaluation.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ status: 'PENDING', accountId: null }),
      orderBy: { createdAt: 'asc' },
    }));
    expect(mocks.tx.mT5Account.updateMany).toHaveBeenCalledTimes(1);
    expect(mocks.tx.mT5Account.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        id: 'account-1',
        status: 'AVAILABLE',
        customerId: null,
        accountMode: 'DEMO',
        lastVerifiedAt: { not: null },
        category: 'BEGINNER',
        size: 'K5',
        currency: 'USD',
      }),
      data: expect.objectContaining({ status: 'ASSIGNED', monitoringStatus: 'STARTING' }),
    }));
  });
});
