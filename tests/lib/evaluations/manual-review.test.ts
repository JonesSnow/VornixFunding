import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const tx = {
    evaluation: { findUnique: vi.fn(), updateMany: vi.fn() },
    violation: { create: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn() },
    auditLog: { create: vi.fn() },
    notification: { upsert: vi.fn(), createMany: vi.fn() },
    evaluationAllocation: { updateMany: vi.fn() },
    mT5Account: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    user: { findMany: vi.fn().mockResolvedValue([]) },
  };
  return {
    tx,
    prisma: { $transaction: vi.fn() },
    queueCustomerEmail: vi.fn(),
    deliverEmailOutboxMessage: vi.fn(),
  };
});

vi.mock('@/lib/prisma', () => ({ getPrisma: () => mocks.prisma }));
vi.mock('@/lib/email/outbox', () => ({
  queueCustomerEmail: mocks.queueCustomerEmail,
  deliverEmailOutboxMessage: mocks.deliverEmailOutboxMessage,
}));

import { confirmRuleViolationAndFailEvaluation, recordManualRuleFinding } from '@/lib/evaluations/manual-review';

const activeEvaluation = {
  id: 'evaluation-1',
  status: 'ACTIVE',
  accountId: 'mt5-account-1',
  customerId: 'customer-1',
  customer: { id: 'customer-1', name: 'Test Trader', email: 'trader@example.test' },
};

const recordedViolation = {
  id: 'violation-1',
  evaluationId: 'evaluation-1',
  type: 'DAILY_LOSS',
  severity: 'CRITICAL',
  reason: 'The recorded equity crossed the documented daily loss floor.',
  evidence: { source: 'ADMIN_REVIEW', summary: 'Snapshot 2026-11-14 10:00 UTC; equity was below the saved floor.' },
  resolved: false,
  evaluation: activeEvaluation,
};

describe('manual rule review', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.prisma.$transaction.mockImplementation((callback: (tx: typeof mocks.tx) => unknown) => callback(mocks.tx));
    mocks.tx.evaluation.findUnique.mockResolvedValue(activeEvaluation);
    mocks.tx.evaluation.updateMany.mockResolvedValue({ count: 1 });
    mocks.tx.violation.create.mockResolvedValue({ ...recordedViolation });
    mocks.tx.violation.findUnique.mockResolvedValue(recordedViolation);
    mocks.tx.violation.updateMany.mockResolvedValue({ count: 1 });
    mocks.tx.auditLog.create.mockResolvedValue({ id: 'audit-1' });
    mocks.tx.notification.createMany.mockResolvedValue({ count: 1 });
    mocks.queueCustomerEmail.mockResolvedValue('outbox-1');
    mocks.deliverEmailOutboxMessage.mockResolvedValue('sent');
  });

  it('records an evidence-backed finding only for an active evaluation and writes an audit entry', async () => {
    const result = await recordManualRuleFinding({
      evaluationId: 'evaluation-1',
      adminId: 'admin-1',
      type: 'DAILY_LOSS',
      severity: 'HIGH',
      reason: 'The account crossed the configured daily loss floor.',
      evidence: 'Snapshot 2026-11-14 10:00 UTC; equity was below the saved floor.',
    });

    expect(result.success).toBe(true);
    expect(mocks.tx.violation.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        evaluationId: 'evaluation-1',
        type: 'DAILY_LOSS',
        severity: 'HIGH',
        resolved: false,
        reason: 'The account crossed the configured daily loss floor.',
        evidence: expect.objectContaining({ source: 'ADMIN_REVIEW' }),
      }),
    }));
    expect(mocks.tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ userId: 'admin-1', action: 'RECORD_MANUAL_RULE_FINDING', resource: 'Violation' }),
    }));
  });

  it('rejects a finding without evidence before writing records', async () => {
    const result = await recordManualRuleFinding({
      evaluationId: 'evaluation-1', adminId: 'admin-1', type: 'DAILY_LOSS', severity: 'HIGH',
      reason: 'A valid reason is present.', evidence: '   ',
    });

    expect(result).toMatchObject({ success: false });
    expect(mocks.tx.violation.create).not.toHaveBeenCalled();
  });

  it('does not attach a manual finding to a non-active evaluation', async () => {
    mocks.tx.evaluation.findUnique.mockResolvedValue({ ...activeEvaluation, status: 'PENDING' });

    const result = await recordManualRuleFinding({
      evaluationId: 'evaluation-1', adminId: 'admin-1', type: 'DAILY_LOSS', severity: 'HIGH',
      reason: 'A valid reason is present.', evidence: 'A current snapshot supports the finding.',
    });

    expect(result).toMatchObject({ success: false });
    expect(mocks.tx.violation.create).not.toHaveBeenCalled();
  });

  it('fails an evaluation only after an admin confirms a high-severity recorded violation', async () => {
    mocks.tx.user.findMany.mockResolvedValue([{ id: 'owner-1', email: 'owner@example.test', name: 'Owner' }]);
    mocks.tx.notification.createMany.mockResolvedValue({ count: 1 });
    const result = await confirmRuleViolationAndFailEvaluation({
      violationId: 'violation-1', adminId: 'admin-1', decisionNote: 'Reviewed the source snapshot and confirmed the threshold was crossed.',
    });

    expect(result).toMatchObject({ success: true, emailDelivery: 'sent' });
    expect(mocks.tx.evaluation.updateMany).toHaveBeenCalledWith({
      where: { id: 'evaluation-1', status: { in: ['ACTIVE', 'SUSPENDED'] } },
      data: { status: 'FAILED', completionDate: expect.any(Date) },
    });
    expect(mocks.tx.violation.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'violation-1', resolved: false },
      data: expect.objectContaining({ resolved: true, resolvedBy: 'admin-1', evidence: expect.objectContaining({ adminReview: expect.any(Object) }) }),
    }));
    expect(mocks.tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: 'CONFIRM_RULE_VIOLATION_AND_FAIL_EVALUATION', resource: 'Evaluation', resourceId: 'evaluation-1' }),
    }));
    expect(mocks.queueCustomerEmail).toHaveBeenCalledWith(mocks.tx, expect.objectContaining({
      to: 'trader@example.test', eventKey: 'evaluation:evaluation-1:status:FAILED',
      paragraphs: expect.arrayContaining(['Reason: The recorded equity crossed the documented daily loss floor.']),
    }));
    expect(JSON.stringify(mocks.queueCustomerEmail.mock.calls)).not.toContain('password will be rotated');
    expect(mocks.tx.mT5Account.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: 'mt5-account-1', status: { in: ['ASSIGNED', 'SUSPENDED', 'UNHEALTHY'] } }),
      data: { status: 'UNHEALTHY', monitoringStatus: 'DISABLED' },
    }));
    expect(mocks.queueCustomerEmail).toHaveBeenCalledWith(mocks.tx, expect.objectContaining({
      to: 'owner@example.test', subject: 'VORNIX risk breach: reset MT5 account',
    }));
    expect(mocks.deliverEmailOutboxMessage).toHaveBeenCalledWith('outbox-1');
  });

  it('does not fail an evaluation for a low-severity or evidence-free record', async () => {
    mocks.tx.violation.findUnique.mockResolvedValue({ ...recordedViolation, severity: 'LOW' });

    const result = await confirmRuleViolationAndFailEvaluation({
      violationId: 'violation-1', adminId: 'admin-1', decisionNote: 'The review decision is documented and supported.',
    });

    expect(result).toMatchObject({ success: false });
    expect(mocks.tx.evaluation.updateMany).not.toHaveBeenCalled();
    expect(mocks.queueCustomerEmail).not.toHaveBeenCalled();
  });

  it('keeps a committed failure successful when immediate email delivery fails', async () => {
    mocks.deliverEmailOutboxMessage.mockRejectedValueOnce(new Error('SMTP is temporarily unavailable'));
    const result = await confirmRuleViolationAndFailEvaluation({
      violationId: 'violation-1', adminId: 'admin-1', decisionNote: 'Reviewed the recorded evidence and confirmed the rule breach.',
    });

    expect(result).toMatchObject({ success: true, emailDelivery: 'pending' });
    expect(mocks.tx.evaluation.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED' }) }));
  });

  it('does not fail an evaluation when the saved evidence is empty', async () => {
    mocks.tx.violation.findUnique.mockResolvedValue({ ...recordedViolation, evidence: {} });

    const result = await confirmRuleViolationAndFailEvaluation({
      violationId: 'violation-1', adminId: 'admin-1', decisionNote: 'The review decision is documented and supported.',
    });

    expect(result).toMatchObject({ success: false });
    expect(mocks.tx.evaluation.updateMany).not.toHaveBeenCalled();
    expect(mocks.queueCustomerEmail).not.toHaveBeenCalled();
  });

  it('leaves already resolved violations and terminal evaluations unchanged', async () => {
    mocks.tx.violation.findUnique.mockResolvedValue({ ...recordedViolation, resolved: true });

    const result = await confirmRuleViolationAndFailEvaluation({
      violationId: 'violation-1', adminId: 'admin-1', decisionNote: 'A sufficiently detailed administrative review note.',
    });

    expect(result).toMatchObject({ success: false });
    expect(mocks.tx.evaluation.updateMany).not.toHaveBeenCalled();
    expect(mocks.tx.auditLog.create).not.toHaveBeenCalled();
  });
});
