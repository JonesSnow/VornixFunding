import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Prisma } from '@prisma/client';
import { processMonitoringRiskSnapshot } from '@/lib/evaluations/monitoring-risk-persistence';

const queueCustomerEmail = vi.hoisted(() => vi.fn());
vi.mock('@/lib/email/outbox', () => ({ queueCustomerEmail }));
vi.mock('@/lib/evaluations/return-offer', () => ({ issueFailureReturnOffer: vi.fn(async () => []) }));

const currentEvaluation = {
  id: 'evaluation-1',
  customerId: 'customer-1',
  status: 'ACTIVE',
  phase: 'EVALUATION',
  currentStage: 'ONE',
  accountId: 'account-1',
  startDate: new Date('2026-11-12T10:00:00.000Z'),
  startingBalance: '10000.00',
  currentBalance: '10000.00',
  highestEquity: '10000.00',
  dailyLossFloor: '9500.00',
  overallLossFloor: '9000.00',
  tradeCount: 0,
  qualifyingDays: 0,
  lastTradeDate: null as Date | null,
  product: {
    category: 'BEGINNER',
    size: 'K10',
    dailyDrawdown: '5',
    maxLoss: '10',
    terms: {
      version: '2026-11-14',
      inactivityWarningAfterCalendarDays: 30,
      risk: { maximumRiskPerTradePercent: 2, maximumCombinedOpenRiskPercent: 4 },
    },
    stages: [{ stage: 'ONE', name: 'Foundation', target: '5', dailyLoss: '5', overallLoss: '10', overallLossType: 'STATIC', tradingDays: 3 }],
  },
  customer: { id: 'customer-1', name: 'Test Trader', email: 'trader@example.test' },
};

function createTransaction(evaluation: unknown = currentEvaluation) {
  return {
    evaluation: { findFirst: vi.fn().mockResolvedValue(evaluation), update: vi.fn().mockResolvedValue({}) },
    mT5Deal: { findMany: vi.fn().mockResolvedValue([]), count: vi.fn().mockResolvedValue(0) },
    mT5Position: { findMany: vi.fn().mockResolvedValue([]), count: vi.fn().mockResolvedValue(0) },
    accountSnapshot: { findFirst: vi.fn().mockResolvedValue(null) },
    dailyRiskBaseline: { findUnique: vi.fn().mockResolvedValue(null), upsert: vi.fn().mockResolvedValue({}) },
    riskCalculation: { upsert: vi.fn().mockResolvedValue({}) },
    riskEvent: { findFirst: vi.fn().mockResolvedValue(null), create: vi.fn().mockResolvedValue({}) },
    violation: { create: vi.fn().mockResolvedValue({}) },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
    mT5Account: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    user: { findMany: vi.fn().mockResolvedValue([]) },
    notification: { upsert: vi.fn().mockResolvedValue({}) },
    evaluationAllocation: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  queueCustomerEmail.mockResolvedValue('email-1');
});

describe('persisted MT5 risk processing', () => {
  it('captures new-term opening equity and applies the original-balance daily allowance', async () => {
    const tx = createTransaction({
      ...currentEvaluation,
      product: {
        ...currentEvaluation.product,
        terms: {
          ...currentEvaluation.product.terms,
          version: '2026-11-18',
          dailyLossCalculation: { method: 'OPENING_EQUITY_FIXED_ALLOWANCE', captureWindowMinutesAfterUtcMidnight: 30 },
          qualifyingTradeMinimumHoldSeconds: 60,
          evaluationStageBestDayConsistencyPercent: 30,
        },
      },
    });
    const result = await processMonitoringRiskSnapshot(tx as unknown as Prisma.TransactionClient, 'account-1', {
      id: 'first-utc-report', timestamp: new Date('2026-11-13T00:02:00Z'),
      balance: 12_000, equity: 12_000, terminalConnected: true,
    });
    expect(result.status).toBe('ACTIVE');
    expect(tx.dailyRiskBaseline.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ accountId: 'account-1', startOfDayEquity: '12000.00', dailyLossFloor: '11500.00' }),
    }));
  });

  it('uses verified opening equity even when legacy day-balance reconstruction is unavailable', async () => {
    const tx = createTransaction({
      ...currentEvaluation,
      product: { ...currentEvaluation.product, terms: {
        ...currentEvaluation.product.terms,
        version: '2026-11-18',
        dailyLossCalculation: { method: 'OPENING_EQUITY_FIXED_ALLOWANCE' },
      } },
    });
    tx.mT5Deal.findMany.mockResolvedValue([{
      ticket: 'deal-1', positionTicket: 'position-1', symbol: 'EURUSD', entry: 1, type: '0',
      occurredAt: new Date('2026-11-13T00:01:00.000Z'), profit: '15000', commission: '0', swap: '0',
    }]);
    const result = await processMonitoringRiskSnapshot(tx as unknown as Prisma.TransactionClient, 'account-1', {
      id: 'first-utc-report-with-balance-gap', timestamp: new Date('2026-11-13T00:02:00.000Z'),
      balance: 12000, equity: 12000, terminalConnected: true,
    });
    expect(result.status).toBe('ACTIVE');
    expect(tx.dailyRiskBaseline.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ startOfDayEquity: '12000.00', dailyLossFloor: '11500.00' }),
    }));
    expect(tx.riskCalculation.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ inputs: expect.objectContaining({ startOfDayBalance: null, startOfDayBalanceEstimated: true }) }),
    }));
  });

  it('fails a new-term account after 30 UTC days without a qualifying trade, even if the daily opening report was missed', async () => {
    const tx = createTransaction({
      ...currentEvaluation,
      product: { ...currentEvaluation.product, terms: {
        ...currentEvaluation.product.terms,
        version: '2026-11-18',
        dailyLossCalculation: { method: 'OPENING_EQUITY_FIXED_ALLOWANCE' },
        qualifyingTradeMinimumHoldSeconds: 60,
        inactivityFailureAfterCalendarDays: 30,
      } },
    });
    const result = await processMonitoringRiskSnapshot(tx as unknown as Prisma.TransactionClient, 'account-1', {
      id: 'inactive-30-days', timestamp: new Date('2026-12-12T12:00:00.000Z'),
      balance: 10_000, equity: 10_000, terminalConnected: true,
    });
    expect(result.status).toBe('FAILED');
    expect(tx.riskEvent.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ ruleId: 'INACTIVITY_LIMIT', type: 'BREACH', threshold: 30 }),
    }));
    expect(tx.evaluation.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: 'FAILED' }),
    }));
    expect(queueCustomerEmail).toHaveBeenCalledWith(tx, expect.objectContaining({
      to: 'trader@example.test',
      paragraphs: expect.arrayContaining([expect.stringContaining('30-day inactivity limit')]),
    }));
    expect(JSON.stringify(queueCustomerEmail.mock.calls)).not.toContain('password will be rotated');
  });

  it('pauses daily decisions after a missed UTC opening without inventing a floor or passing a stage', async () => {
    const tx = createTransaction({ ...currentEvaluation, product: { ...currentEvaluation.product, terms: {
      ...currentEvaluation.product.terms, version: '2026-11-18',
      dailyLossCalculation: { method: 'OPENING_EQUITY_FIXED_ALLOWANCE' },
      evaluationStageBestDayConsistencyPercent: 30,
    } } });
    const result = await processMonitoringRiskSnapshot(tx as unknown as Prisma.TransactionClient, 'account-1', {
      id: 'missed-opening', timestamp: new Date('2026-11-14T12:00:00.000Z'),
      balance: 10_500, equity: 10_500, terminalConnected: true,
    });
    expect(result.status).toBe('RULES_UNAVAILABLE');
    expect(tx.dailyRiskBaseline.upsert).not.toHaveBeenCalled();
    expect(tx.violation.create).not.toHaveBeenCalled();
    expect(tx.riskEvent.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ ruleId: 'UTC_OPENING_EQUITY_UNAVAILABLE', type: 'WARNING' }),
    }));
    expect(tx.riskCalculation.upsert).toHaveBeenCalledWith(expect.objectContaining({ create: expect.objectContaining({
      status: 'RULES_UNAVAILABLE', result: expect.objectContaining({ kind: 'RULES_UNAVAILABLE', dailyFloor: null, overallFloor: 9000 }),
    }) }));
  });

  it('notifies an administrator once when a daily opening gap cannot be recovered', async () => {
    const tx = createTransaction({ ...currentEvaluation, product: { ...currentEvaluation.product, terms: {
      ...currentEvaluation.product.terms, version: '2026-11-18',
      dailyLossCalculation: { method: 'OPENING_EQUITY_FIXED_ALLOWANCE' },
    } } });
    tx.user.findMany.mockResolvedValue([{ id: 'admin-1', email: 'owner@example.test', name: 'Owner' }]);
    const report = {
      id: 'gap-report', timestamp: new Date('2026-11-14T12:00:00.000Z'),
      balance: 10_000, equity: 10_000, terminalConnected: true,
    };
    expect((await processMonitoringRiskSnapshot(tx as unknown as Prisma.TransactionClient, 'account-1', report)).status).toBe('RULES_UNAVAILABLE');
    expect(queueCustomerEmail).toHaveBeenCalledWith(tx, expect.objectContaining({
      to: 'owner@example.test', subject: 'VORNIX daily trading limit needs review',
    }));
    expect(tx.notification.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ userId: 'admin-1', title: 'Daily trading limit needs review' }),
    }));
    const sent = queueCustomerEmail.mock.calls.length;
    tx.riskEvent.findFirst.mockResolvedValue({ id: 'warning-already-sent' });
    await processMonitoringRiskSnapshot(tx as unknown as Prisma.TransactionClient, 'account-1', { ...report, id: 'next-gap-report' });
    expect(queueCustomerEmail).toHaveBeenCalledTimes(sent);
  });

  it('restores the daily floor after a monitoring gap only when the account was flat and unchanged', async () => {
    const tx = createTransaction({ ...currentEvaluation, product: { ...currentEvaluation.product, terms: {
      ...currentEvaluation.product.terms, version: '2026-11-18',
      dailyLossCalculation: { method: 'OPENING_EQUITY_FIXED_ALLOWANCE' },
    } } });
    tx.accountSnapshot.findFirst.mockResolvedValueOnce({
      id: 'last-before-midnight', timestamp: new Date('2026-11-13T22:56:00.000Z'),
      balance: '10000.00', equity: '10000.00',
    }).mockResolvedValueOnce({
      id: 'first-after-gap', timestamp: new Date('2026-11-14T08:46:00.000Z'),
      balance: '10000.00', equity: '10000.00',
    });
    const result = await processMonitoringRiskSnapshot(tx as unknown as Prisma.TransactionClient, 'account-1', {
      id: 'later-after-outage', timestamp: new Date('2026-11-14T09:00:00.000Z'),
      balance: 9_900, equity: 9_900, terminalConnected: true,
    });
    expect(result.status).toBe('ACTIVE');
    expect(tx.dailyRiskBaseline.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({
        startOfDayEquity: '10000.00', dailyLossFloor: '9500.00', sourceSnapshotId: 'first-after-gap',
      }),
    }));
    expect(tx.riskCalculation.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({
        status: 'WITHIN_LIMITS', inputs: expect.objectContaining({
          openingRecovery: { method: 'UNCHANGED_FLAT_ACCOUNT', previousSnapshotId: 'first-after-gap' },
        }),
        result: expect.objectContaining({ dailyFloor: 9500 }),
      }),
    }));
  });

  it('keeps the daily floor unavailable when trading occurred in a monitoring gap', async () => {
    const tx = createTransaction({ ...currentEvaluation, product: { ...currentEvaluation.product, terms: {
      ...currentEvaluation.product.terms, version: '2026-11-18',
      dailyLossCalculation: { method: 'OPENING_EQUITY_FIXED_ALLOWANCE' },
    } } });
    tx.accountSnapshot.findFirst.mockResolvedValueOnce({
      id: 'last-before-midnight', timestamp: new Date('2026-11-13T22:56:00.000Z'),
      balance: '10000.00', equity: '10000.00',
    }).mockResolvedValueOnce({
      id: 'first-after-gap', timestamp: new Date('2026-11-14T08:46:00.000Z'),
      balance: '10000.00', equity: '10000.00',
    });
    tx.mT5Deal.count.mockResolvedValue(1);
    const result = await processMonitoringRiskSnapshot(tx as unknown as Prisma.TransactionClient, 'account-1', {
      id: 'first-after-trading-gap', timestamp: new Date('2026-11-14T08:46:00.000Z'),
      balance: 10_000, equity: 10_000, terminalConnected: true,
    });
    expect(result.status).toBe('RULES_UNAVAILABLE');
    expect(tx.dailyRiskBaseline.upsert).not.toHaveBeenCalled();
  });

  it('does not restore the opening level across an open position', async () => {
    const tx = createTransaction({ ...currentEvaluation, product: { ...currentEvaluation.product, terms: {
      ...currentEvaluation.product.terms, version: '2026-11-18',
      dailyLossCalculation: { method: 'OPENING_EQUITY_FIXED_ALLOWANCE' },
    } } });
    tx.accountSnapshot.findFirst.mockResolvedValueOnce({
      id: 'last-before-midnight', timestamp: new Date('2026-11-13T22:56:00.000Z'),
      balance: '10000.00', equity: '10000.00',
    }).mockResolvedValueOnce({
      id: 'first-after-gap', timestamp: new Date('2026-11-14T08:46:00.000Z'),
      balance: '10000.00', equity: '10000.00',
    });
    tx.mT5Position.count.mockResolvedValue(1);
    const result = await processMonitoringRiskSnapshot(tx as unknown as Prisma.TransactionClient, 'account-1', {
      id: 'first-after-position-gap', timestamp: new Date('2026-11-14T09:00:00.000Z'),
      balance: 10_000, equity: 10_000, terminalConnected: true,
    });
    expect(result.status).toBe('RULES_UNAVAILABLE');
    expect(tx.dailyRiskBaseline.upsert).not.toHaveBeenCalled();
  });

  it('still fails a verified overall loss breach when the UTC opening report was missed', async () => {
    const tx = createTransaction({ ...currentEvaluation, product: { ...currentEvaluation.product, terms: {
      ...currentEvaluation.product.terms, version: '2026-11-18',
      dailyLossCalculation: { method: 'OPENING_EQUITY_FIXED_ALLOWANCE' },
    } } });
    const result = await processMonitoringRiskSnapshot(tx as unknown as Prisma.TransactionClient, 'account-1', {
      id: 'overall-breach-after-opening-gap', timestamp: new Date('2026-11-14T12:00:00.000Z'),
      balance: 8_999, equity: 8_999, terminalConnected: true,
    });
    expect(result.status).toBe('FAILED');
    expect(tx.dailyRiskBaseline.upsert).not.toHaveBeenCalled();
    expect(tx.riskEvent.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ ruleId: 'STATIC_OVERALL_LOSS_LIMIT', type: 'BREACH' }),
    }));
  });

  it('stores the rulebook version, rules, inputs, and outcome for a clean snapshot', async () => {
    const tx = createTransaction();
    await processMonitoringRiskSnapshot(tx as unknown as Prisma.TransactionClient, 'account-1', {
      id: 'snapshot-within-limits',
      timestamp: new Date('2026-11-14T12:00:00.000Z'),
      balance: 10_000,
      equity: 10_000,
      terminalConnected: true,
    });

    expect(tx.riskCalculation.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { evaluationId_snapshotId: { evaluationId: 'evaluation-1', snapshotId: 'snapshot-within-limits' } },
      create: expect.objectContaining({
        evaluationId: 'evaluation-1',
        snapshotId: 'snapshot-within-limits',
        rulebookVersion: '2026-11-14',
        status: 'WITHIN_LIMITS',
        rules: expect.objectContaining({
          version: '2026-11-14',
          stage: expect.objectContaining({ dailyLossPercent: 5, overallLossPercent: 10, overallLossType: 'STATIC' }),
        }),
        inputs: expect.objectContaining({ startingBalance: 10_000, balance: 10_000, equity: 10_000, startOfDayBalance: 10_000 }),
        result: expect.objectContaining({ kind: 'ACTIVE', dailyFloor: 9_500, overallFloor: 9_000 }),
      }),
      update: {},
    }));
  });

  it('fails against a configured trailing floor after a verified equity peak', async () => {
    const tx = createTransaction({
      ...currentEvaluation,
      highestEquity: '15000.00',
      product: {
        ...currentEvaluation.product,
        stages: [{ stage: 'ONE', name: 'Foundation', target: '5', dailyLoss: '5', overallLoss: '10', overallLossType: 'TRAILING', tradingDays: 3 }],
      },
    });

    const result = await processMonitoringRiskSnapshot(tx as unknown as Prisma.TransactionClient, 'account-1', {
      id: 'snapshot-trailing-breach',
      timestamp: new Date('2026-11-14T12:00:00.000Z'),
      balance: 13_900,
      equity: 13_900,
      terminalConnected: true,
    });

    expect(result.status).toBe('FAILED');
    expect(tx.riskCalculation.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({
        status: 'BREACHED',
        rules: expect.objectContaining({ stage: expect.objectContaining({ overallLossType: 'TRAILING' }) }),
        result: expect.objectContaining({
          overallFloor: 14_000,
          violations: expect.arrayContaining([expect.objectContaining({ type: 'OVERALL_TRAILING' })]),
        }),
      }),
    }));
    expect(tx.riskEvent.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        ruleId: 'TRAILING_OVERALL_LOSS_LIMIT',
        type: 'BREACH',
        metadata: expect.objectContaining({
          overallLossType: 'TRAILING',
          highestEquity: 15_000,
          overallLossFloor: 14_000,
          formula: 'highestEquity - (initialBalance * maximumOverallLossPercent / 100)',
        }),
      }),
    }));
  });

  it('records the static overall-loss formula and rule identity on a static floor breach', async () => {
    const tx = createTransaction();

    const result = await processMonitoringRiskSnapshot(tx as unknown as Prisma.TransactionClient, 'account-1', {
      id: 'snapshot-static-breach',
      timestamp: new Date('2026-11-14T12:00:00.000Z'),
      balance: 8_800,
      equity: 8_800,
      terminalConnected: true,
    });

    expect(result.status).toBe('FAILED');
    expect(tx.riskEvent.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        ruleId: 'STATIC_OVERALL_LOSS_LIMIT',
        ruleName: 'Static overall loss limit',
        metadata: expect.objectContaining({
          overallLossType: 'STATIC',
          overallLossFloor: 9_000,
          formula: 'initialBalance - (initialBalance * maximumOverallLossPercent / 100)',
        }),
      }),
    }));
  });

  it('fails closed when a stage does not define its overall-loss method', async () => {
    const evaluation = {
      ...currentEvaluation,
      product: {
        ...currentEvaluation.product,
        stages: [{ ...currentEvaluation.product.stages[0], overallLossType: undefined }],
      },
    };
    const tx = createTransaction(evaluation);

    const result = await processMonitoringRiskSnapshot(tx as unknown as Prisma.TransactionClient, 'account-1', {
      id: 'snapshot-without-overall-loss-type',
      timestamp: new Date('2026-11-14T12:00:00.000Z'),
      balance: 10_000,
      equity: 10_000,
      terminalConnected: true,
    });

    expect(result.status).toBe('RULES_UNAVAILABLE');
    expect(tx.riskCalculation.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({
        status: 'RULES_UNAVAILABLE',
        result: { kind: 'RULES_UNAVAILABLE', reason: 'OVERALL_LOSS_TYPE_MISSING_OR_INVALID' },
      }),
    }));
    expect(tx.evaluation.update).not.toHaveBeenCalled();
  });

  it.each([
    ['zero single-position limit', { maximumRiskPerTradePercent: 0, maximumCombinedOpenRiskPercent: 4 }],
    ['oversized combined limit', { maximumRiskPerTradePercent: 2, maximumCombinedOpenRiskPercent: 101 }],
  ])('records rules unavailable for %s', async (_name, risk) => {
    const tx = createTransaction({
      ...currentEvaluation,
      product: { ...currentEvaluation.product, terms: { ...currentEvaluation.product.terms, risk } },
    });

    const result = await processMonitoringRiskSnapshot(tx as unknown as Prisma.TransactionClient, 'account-1', {
      id: 'snapshot-invalid-open-risk-cap',
      timestamp: new Date('2026-11-14T12:00:00.000Z'),
      balance: 10_000,
      equity: 10_000,
      terminalConnected: true,
    });

    expect(result.status).toBe('RULES_UNAVAILABLE');
    expect(tx.riskCalculation.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({
        status: 'RULES_UNAVAILABLE',
        result: { kind: 'RULES_UNAVAILABLE', reason: 'OPEN_POSITION_RISK_CAPS_MISSING' },
      }),
    }));
    expect(tx.evaluation.update).not.toHaveBeenCalled();
  });

  it('records rules unavailable when the stored evaluation starting balance is invalid', async () => {
    const tx = createTransaction({ ...currentEvaluation, startingBalance: '0.00' });

    const result = await processMonitoringRiskSnapshot(tx as unknown as Prisma.TransactionClient, 'account-1', {
      id: 'snapshot-invalid-starting-balance',
      timestamp: new Date('2026-11-14T12:00:00.000Z'),
      balance: 10_000,
      equity: 10_000,
      terminalConnected: true,
    });

    expect(result.status).toBe('RULES_UNAVAILABLE');
    expect(tx.riskCalculation.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({
        status: 'RULES_UNAVAILABLE',
        result: { kind: 'RULES_UNAVAILABLE', reason: 'STARTING_BALANCE_INVALID' },
      }),
    }));
    expect(tx.evaluation.update).not.toHaveBeenCalled();
  });

  it('uses product-level trailing rules for direct-funded monitoring', async () => {
    const tx = createTransaction({
      ...currentEvaluation,
      highestEquity: '15000.00',
      product: {
        ...currentEvaluation.product,
        category: 'DIRECT_FUNDED',
        terms: {
          ...currentEvaluation.product.terms,
          overallLossType: 'TRAILING',
        },
        stages: [],
      },
    });

    const result = await processMonitoringRiskSnapshot(tx as unknown as Prisma.TransactionClient, 'account-1', {
      id: 'snapshot-direct-funded-trailing-breach',
      timestamp: new Date('2026-11-14T12:00:00.000Z'),
      balance: 13_900,
      equity: 13_900,
      terminalConnected: true,
    });

    expect(result.status).toBe('FAILED');
    expect(tx.riskCalculation.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({
        rules: expect.objectContaining({ phase: 'FUNDED', overallLossType: 'TRAILING' }),
        result: expect.objectContaining({ kind: 'BREACH', overallFloor: 14_000 }),
      }),
    }));
    expect(tx.riskEvent.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ ruleId: 'TRAILING_OVERALL_LOSS_LIMIT' }),
    }));
  });

  it('records one non-failing inactivity warning at the configured UTC calendar-day threshold', async () => {
    const tx = createTransaction({ ...currentEvaluation, startDate: new Date('2026-11-01T00:00:00.000Z'), lastTradeDate: null });
    const result = await processMonitoringRiskSnapshot(tx as unknown as Prisma.TransactionClient, 'account-1', {
      id: 'snapshot-inactivity-warning',
      timestamp: new Date('2026-12-01T00:00:00.000Z'),
      balance: 10_000,
      equity: 10_000,
      terminalConnected: true,
    });

    expect(result.status).toBe('ACTIVE');
    expect(tx.riskEvent.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        ruleId: 'INACTIVITY_WARNING',
        type: 'WARNING',
        currentValue: 30,
        threshold: 30,
        metadata: expect.objectContaining({ baselineAt: '2026-11-01T00:00:00.000Z', sourceSnapshotId: 'snapshot-inactivity-warning' }),
      }),
    }));
    expect(queueCustomerEmail).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      eventKey: 'evaluation:evaluation-1:inactivity-warning:2026-11-01',
    }));
    expect(tx.evaluation.update).not.toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED' }) }));
    expect(tx.riskCalculation.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ status: 'WARNING', result: expect.objectContaining({ warnings: ['INACTIVITY_WARNING'] }) }),
    }));
  });

  it('does not repeat the same inactivity warning for each later snapshot', async () => {
    const tx = createTransaction({ ...currentEvaluation, startDate: new Date('2026-11-01T00:00:00.000Z'), lastTradeDate: null });
    tx.riskEvent.findFirst.mockResolvedValue({ id: 'existing-inactivity-warning' });

    await processMonitoringRiskSnapshot(tx as unknown as Prisma.TransactionClient, 'account-1', {
      id: 'snapshot-inactivity-repeat',
      timestamp: new Date('2026-12-02T00:00:00.000Z'),
      balance: 10_000,
      equity: 10_000,
      terminalConnected: true,
    });

    expect(tx.riskEvent.create).not.toHaveBeenCalled();
    expect(queueCustomerEmail).not.toHaveBeenCalled();
  });

  it('does not warn before 30 complete UTC calendar days without trading', async () => {
    const tx = createTransaction({ ...currentEvaluation, startDate: new Date('2026-11-01T00:00:00.000Z'), lastTradeDate: null });
    await processMonitoringRiskSnapshot(tx as unknown as Prisma.TransactionClient, 'account-1', {
      id: 'snapshot-before-inactivity-warning',
      timestamp: new Date('2026-11-30T23:59:59.999Z'),
      balance: 10_000,
      equity: 10_000,
      terminalConnected: true,
    });

    expect(tx.riskEvent.create).not.toHaveBeenCalled();
    expect(queueCustomerEmail).not.toHaveBeenCalled();
  });

  it('records an exact daily-floor breach from a verified snapshot with auditable evidence', async () => {
    const tx = createTransaction();
    const result = await processMonitoringRiskSnapshot(tx as unknown as Prisma.TransactionClient, 'account-1', {
      id: 'snapshot-1',
      timestamp: new Date('2026-11-14T12:00:00.000Z'),
      balance: 10_000,
      equity: 9_500,
      terminalConnected: true,
    });

    expect(result).toMatchObject({ status: 'FAILED', evaluationId: 'evaluation-1', emailIds: ['email-1'] });
    expect(tx.dailyRiskBaseline.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ startOfDayBalance: '10000.00', dailyLossFloor: '9500.00', sourceSnapshotId: 'snapshot-1' }),
    }));
    expect(tx.violation.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        type: 'DAILY_LOSS', severity: 'CRITICAL',
        evidence: expect.objectContaining({ currentEquity: 9500, dailyLossFloor: 9500, sourceSnapshotId: 'snapshot-1' }),
      }),
    }));
    expect(tx.evaluation.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: 'FAILED', completionDate: new Date('2026-11-14T12:00:00.000Z') }),
    }));
    expect(queueCustomerEmail).toHaveBeenCalledWith(tx, expect.objectContaining({
      to: 'trader@example.test',
      paragraphs: expect.arrayContaining(['Reason: Daily loss limit reached. Equity was $9,500.00; the minimum was $9,500.00.']),
    }));
    expect(JSON.stringify(queueCustomerEmail.mock.calls)).not.toContain('simulated MT5 demo program');
  });

  it('does not create a second loss violation when the same snapshot breach event already exists', async () => {
    const tx = createTransaction();
    tx.riskEvent.findFirst.mockResolvedValue({ id: 'existing-daily-breach' });

    const result = await processMonitoringRiskSnapshot(tx as unknown as Prisma.TransactionClient, 'account-1', {
      id: 'snapshot-duplicate-daily-breach',
      timestamp: new Date('2026-11-14T12:00:00.000Z'),
      balance: 10_000,
      equity: 9_500,
      terminalConnected: true,
    });

    expect(result.status).toBe('FAILED');
    expect(tx.riskEvent.create).not.toHaveBeenCalled();
    expect(tx.violation.create).not.toHaveBeenCalled();
  });

  it('does not create a breach from a monitoring gap without a verified snapshot', async () => {
    const tx = createTransaction();
    const result = await processMonitoringRiskSnapshot(tx as unknown as Prisma.TransactionClient, 'account-1', {
      id: 'snapshot-offline',
      timestamp: new Date('2026-11-14T12:00:00.000Z'),
      balance: 9_000,
      equity: 8_000,
      terminalConnected: false,
    });

    expect(result.status).toBe('RULES_UNAVAILABLE');
    expect(tx.violation.create).not.toHaveBeenCalled();
    expect(tx.dailyRiskBaseline.upsert).not.toHaveBeenCalled();
    expect(tx.riskCalculation.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ status: 'RULES_UNAVAILABLE', result: { kind: 'RULES_UNAVAILABLE', reason: 'SNAPSHOT_NOT_VERIFIED' } }),
    }));
  });

  it('keeps missing evaluation records as a normal no-op for inventory-only accounts', async () => {
    const tx = createTransaction(null);
    const result = await processMonitoringRiskSnapshot(tx as unknown as Prisma.TransactionClient, 'account-1', {
      id: 'snapshot-stock',
      timestamp: new Date('2026-11-14T12:00:00.000Z'),
      balance: 5_000,
      equity: 5_000,
      terminalConnected: true,
    });

    expect(result).toEqual({ status: 'NO_ACTIVE_EVALUATION', emailIds: [] });
  });

  it('adds each newly observed UTC trading day to the stage total, even after a sync gap', async () => {
    const stageTwo = { stage: 'TWO', name: 'Consistency', target: '4', dailyLoss: '5', overallLoss: '10', overallLossType: 'STATIC', tradingDays: 3 };
    const evaluation = {
      ...currentEvaluation,
      qualifyingDays: 2,
      lastTradeDate: new Date('2026-11-13T18:00:00.000Z'),
      product: {
        ...currentEvaluation.product,
        stages: [
          { ...currentEvaluation.product.stages[0], tradingDays: 4 },
          stageTwo,
        ],
      },
    };
    const tx = createTransaction(evaluation);
    tx.mT5Deal.findMany.mockResolvedValue([
      { ticket: 'deal-0', positionTicket: 'position-0', symbol: 'EURUSD', type: '0', occurredAt: new Date('2026-11-12T11:00:00.000Z'), profit: '0', commission: '0', swap: '0' },
      { ticket: 'deal-prior', positionTicket: 'position-prior', symbol: 'EURUSD', type: '1', occurredAt: new Date('2026-11-13T18:00:00.000Z'), profit: '0', commission: '0', swap: '0' },
      { ticket: 'deal-1', positionTicket: 'position-1', symbol: 'EURUSD', type: '0', occurredAt: new Date('2026-11-14T08:00:00.000Z'), profit: '0', commission: '0', swap: '0' },
      { ticket: 'deal-2', positionTicket: 'position-1', symbol: 'EURUSD', type: '1', occurredAt: new Date('2026-11-14T12:00:00.000Z'), profit: '0', commission: '0', swap: '0' },
      { ticket: 'deal-3', positionTicket: 'position-2', symbol: 'EURUSD', type: '0', occurredAt: new Date('2026-11-15T09:00:00.000Z'), profit: '0', commission: '0', swap: '0' },
    ]);

    const result = await processMonitoringRiskSnapshot(tx as unknown as Prisma.TransactionClient, 'account-1', {
      id: 'snapshot-after-gap', timestamp: new Date('2026-11-15T12:00:00.000Z'), balance: 10_500, equity: 10_500, terminalConnected: true,
    });

    expect(tx.mT5Deal.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ accountId: 'account-1', occurredAt: expect.objectContaining({ gte: evaluation.startDate }) }),
    }));
    expect(tx.evaluation.update).toHaveBeenNthCalledWith(1, expect.objectContaining({
      data: expect.objectContaining({ qualifyingDays: 4, lastTradeDate: new Date('2026-11-15T09:00:00.000Z') }),
    }));
    expect(result.status).toBe('ADVANCED');
    expect(tx.riskCalculation.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({
        status: 'STAGE_PASSED',
        result: expect.objectContaining({ kind: 'STAGE_PASSED', nextStage: 'TWO' }),
      }),
    }));
    expect(queueCustomerEmail).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      paragraphs: expect.arrayContaining([
        'The next evaluation stage remains in the operations queue until a compatible, healthy trading account is assigned and activated.',
      ]),
    }));
  });

  it('does not count more trades on an already-qualified UTC day as another day', async () => {
    const tx = createTransaction({
      ...currentEvaluation,
      qualifyingDays: 3,
      lastTradeDate: new Date('2026-11-14T08:00:00.000Z'),
    });
    tx.mT5Deal.findMany.mockResolvedValue([
      { ticket: 'deal-day-1', positionTicket: 'position-1', symbol: 'EURUSD', type: '0', occurredAt: new Date('2026-11-12T11:00:00.000Z'), profit: '0', commission: '0', swap: '0' },
      { ticket: 'deal-day-2', positionTicket: 'position-2', symbol: 'EURUSD', type: '1', occurredAt: new Date('2026-11-13T12:00:00.000Z'), profit: '0', commission: '0', swap: '0' },
      { ticket: 'deal-later', positionTicket: 'position-2', symbol: 'EURUSD', type: '0', occurredAt: new Date('2026-11-14T12:00:00.000Z'), profit: '0', commission: '0', swap: '0' },
    ]);

    await processMonitoringRiskSnapshot(tx as unknown as Prisma.TransactionClient, 'account-1', {
      id: 'snapshot-same-day', timestamp: new Date('2026-11-14T13:00:00.000Z'), balance: 10_100, equity: 10_100, terminalConnected: true,
    });

    expect(tx.evaluation.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ qualifyingDays: 3 }),
    }));
  });

  it('closes the last evaluation assignment and requests a fresh funded demo account', async () => {
    const evaluation = {
      ...currentEvaluation,
      product: { ...currentEvaluation.product, stages: [{ ...currentEvaluation.product.stages[0], tradingDays: 1 }] },
    };
    const tx = createTransaction(evaluation);
    const timestamp = new Date('2026-11-14T12:00:00.000Z');
    tx.mT5Deal.findMany.mockResolvedValue([
      { ticket: 'last-trade', symbol: 'EURUSD', type: '0', occurredAt: timestamp, profit: '500', commission: '0', swap: '0' },
    ]);

    const result = await processMonitoringRiskSnapshot(tx as unknown as Prisma.TransactionClient, 'account-1', {
      id: 'final-stage-report', timestamp, balance: 10_500, equity: 10_500, terminalConnected: true,
    });

    expect(result).toMatchObject({ status: 'FUNDED_PHASE_PENDING', allocateNextAccount: true });
    expect(tx.evaluation.update).toHaveBeenLastCalledWith(expect.objectContaining({
      data: expect.objectContaining({ phase: 'FUNDED', status: 'PENDING', accountId: null }),
    }));
    expect(tx.mT5Account.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: { status: 'SUSPENDED', monitoringStatus: 'DISABLED' },
    }));
  });

  it('fails an evaluation when verified open-position risk exceeds a finalized cap', async () => {
    const tx = createTransaction();
    tx.mT5Position.findMany.mockResolvedValue([{ ticket: 'position-1', symbol: 'EURUSD', stopLoss: '1.08', riskToStopLoss: '250.00' }]);
    const result = await processMonitoringRiskSnapshot(tx as unknown as Prisma.TransactionClient, 'account-1', {
      id: 'snapshot-risk-breach', timestamp: new Date('2026-11-14T12:00:00.000Z'), balance: 10_000, equity: 10_000, terminalConnected: true,
    });

    expect(result.status).toBe('FAILED');
    expect(tx.riskEvent.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ ruleId: 'MAX_RISK_PER_TRADE', type: 'BREACH' }) }));
    expect(tx.violation.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ type: 'POSITION_RISK', evidence: expect.objectContaining({ currentRiskPercent: 2.5, maximumRiskPercent: 2 }) }) }));
    expect(queueCustomerEmail).toHaveBeenCalledWith(tx, expect.objectContaining({
      to: 'trader@example.test',
      paragraphs: expect.arrayContaining(['Reason: Maximum risk per trade exceeded. Risk was 2.50%; the limit was 2.00%.']),
    }));
  });

  it('does not create a second open-position violation when the same breach event already exists', async () => {
    const tx = createTransaction();
    tx.mT5Position.findMany.mockResolvedValue([{ ticket: 'position-1', symbol: 'EURUSD', stopLoss: '1.08', riskToStopLoss: '250.00' }]);
    tx.riskEvent.findFirst.mockResolvedValue({ id: 'existing-position-risk-breach' });

    const result = await processMonitoringRiskSnapshot(tx as unknown as Prisma.TransactionClient, 'account-1', {
      id: 'snapshot-duplicate-position-risk-breach', timestamp: new Date('2026-11-14T12:00:00.000Z'),
      balance: 10_000, equity: 10_000, terminalConnected: true,
    });

    expect(result.status).toBe('FAILED');
    expect(tx.riskEvent.create).not.toHaveBeenCalled();
    expect(tx.violation.create).not.toHaveBeenCalled();
  });

  it('does not fail on unmeasurable open-position risk, but blocks stage progression and records a warning', async () => {
    const tx = createTransaction();
    tx.mT5Position.findMany.mockResolvedValue([{ ticket: 'position-1', symbol: 'EURUSD', stopLoss: null, riskToStopLoss: null }]);
    const result = await processMonitoringRiskSnapshot(tx as unknown as Prisma.TransactionClient, 'account-1', {
      id: 'snapshot-risk-unknown', timestamp: new Date('2026-11-14T12:00:00.000Z'), balance: 10_500, equity: 10_500, terminalConnected: true,
    });

    expect(result.status).toBe('RISK_DATA_UNAVAILABLE');
    expect(tx.violation.create).not.toHaveBeenCalled();
    expect(tx.riskEvent.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ ruleId: 'OPEN_POSITION_RISK_UNAVAILABLE', type: 'WARNING' }) }));
    expect(tx.evaluation.update).not.toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ phase: 'FUNDED' }) }));
  });

  it('records at most one unavailable-position-risk warning per evaluation per UTC day', async () => {
    const tx = createTransaction();
    tx.mT5Position.findMany.mockResolvedValue([{ ticket: 'position-1', symbol: 'EURUSD', stopLoss: null, riskToStopLoss: null }]);
    // Model the stored event lookup, including the old exact-timestamp behavior.
    tx.riskEvent.findFirst.mockImplementation(async ({ where }) => {
      const prior = tx.riskEvent.create.mock.calls.find(([{ data }]) =>
        data.evaluationId === where.evaluationId && data.ruleId === where.ruleId &&
        (!where.type || data.type === where.type) &&
        (where.timestamp instanceof Date
          ? data.timestamp.getTime() === where.timestamp.getTime()
          : data.timestamp >= where.timestamp.gte && data.timestamp < where.timestamp.lt),
      );
      return prior ? { id: 'stored-warning' } : null;
    });

    const snapshots = [
      ['snapshot-first', '2026-11-14T00:00:00.000Z', currentEvaluation],
      ['snapshot-first', '2026-11-14T00:00:00.000Z', currentEvaluation],
      ['snapshot-later', '2026-11-14T23:59:59.999Z', currentEvaluation],
      ['snapshot-next-day', '2026-11-15T00:00:00.000Z', currentEvaluation],
      ['snapshot-other-evaluation', '2026-11-15T00:00:01.000Z', { ...currentEvaluation, id: 'evaluation-2' }],
    ] as const;
    for (const [id, timestamp, evaluation] of snapshots) {
      tx.evaluation.findFirst.mockResolvedValue(evaluation);
      const result = await processMonitoringRiskSnapshot(tx as unknown as Prisma.TransactionClient, 'account-1', {
        id, timestamp: new Date(timestamp), balance: 10_000, equity: 10_000, terminalConnected: true,
      });
      expect(result.status).toBe('RISK_DATA_UNAVAILABLE');
    }

    expect(tx.riskEvent.create.mock.calls.map(([{ data }]) => ({ evaluationId: data.evaluationId, timestamp: data.timestamp }))).toEqual([
      { evaluationId: 'evaluation-1', timestamp: new Date('2026-11-14T00:00:00.000Z') },
      { evaluationId: 'evaluation-1', timestamp: new Date('2026-11-15T00:00:00.000Z') },
      { evaluationId: 'evaluation-2', timestamp: new Date('2026-11-15T00:00:01.000Z') },
    ]);
    expect(tx.riskCalculation.upsert).toHaveBeenCalledTimes(snapshots.length);
    expect(tx.violation.create).not.toHaveBeenCalled();
    expect(tx.evaluation.update).not.toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED' }) }));
  });

  it('keeps a fresh unavailable-risk calculation when the daily warning already exists, and resumes when risk is measurable', async () => {
    const tx = createTransaction();
    tx.riskEvent.findFirst.mockResolvedValue({ id: 'existing-warning' });
    tx.mT5Position.findMany.mockResolvedValue([{ ticket: 'position-1', symbol: 'EURUSD', stopLoss: null, riskToStopLoss: null }]);
    const snapshot = {
      id: 'snapshot-warning-repeat', timestamp: new Date('2026-11-14T12:00:00.000Z'),
      balance: 10_000, equity: 10_000, terminalConnected: true,
    };

    expect((await processMonitoringRiskSnapshot(tx as unknown as Prisma.TransactionClient, 'account-1', snapshot)).status).toBe('RISK_DATA_UNAVAILABLE');
    expect(tx.riskEvent.findFirst).toHaveBeenCalledWith({
      where: {
        evaluationId: 'evaluation-1', ruleId: 'OPEN_POSITION_RISK_UNAVAILABLE', type: 'WARNING',
        timestamp: { gte: new Date('2026-11-14T00:00:00.000Z'), lt: new Date('2026-11-15T00:00:00.000Z') },
      },
      select: { id: true },
    });
    expect(tx.riskCalculation.upsert).toHaveBeenCalledWith(expect.objectContaining({ create: expect.objectContaining({
      snapshotId: snapshot.id, status: 'RISK_DATA_UNAVAILABLE',
      result: expect.objectContaining({ warnings: ['OPEN_POSITION_RISK_UNAVAILABLE'] }),
    }) }));
    tx.mT5Position.findMany.mockResolvedValue([{ ticket: 'position-1', symbol: 'EURUSD', stopLoss: '1.08', riskToStopLoss: '100.00' }]);
    expect((await processMonitoringRiskSnapshot(tx as unknown as Prisma.TransactionClient, 'account-1', {
      ...snapshot, id: 'snapshot-risk-restored', timestamp: new Date('2026-11-14T12:01:00.000Z'),
    })).status).toBe('ACTIVE');
    expect(tx.riskEvent.create).not.toHaveBeenCalled();
    expect(tx.riskCalculation.upsert).toHaveBeenLastCalledWith(expect.objectContaining({ create: expect.objectContaining({
      snapshotId: 'snapshot-risk-restored', status: 'WITHIN_LIMITS', result: expect.objectContaining({ warnings: [] }),
    }) }));
  });
});
