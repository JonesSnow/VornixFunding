import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  prisma: {
    monitoringAgent: { findMany: vi.fn() },
    mT5Account: { findMany: vi.fn(), count: vi.fn() },
    riskEvent: { findMany: vi.fn(), groupBy: vi.fn() },
    violation: { groupBy: vi.fn() },
  },
  getUserIdFromSession: vi.fn(),
  getUserRoleFromSession: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  getPrisma: () => mocks.prisma,
  getUserIdFromSession: mocks.getUserIdFromSession,
  getUserRoleFromSession: mocks.getUserRoleFromSession,
}));

import { GET } from '@/app/api/admin/monitoring/route';

const recent = new Date(Date.now() - 10_000);
const activeEvaluation = {
  id: 'evaluation-1', status: 'ACTIVE', currentStage: 'ONE',
  startingBalance: '10000', currentBalance: '10000', dailyLossFloor: '9500', overallLossFloor: '9000',
  startDate: recent, lastTradeDate: recent,
  dailyRiskBaselines: [],
  riskCalculations: [],
  customer: { name: 'Trader One', email: 'trader@example.test' },
  product: { name: 'Beginner K10', category: 'BEGINNER', size: 'K10', currency: 'USD', stages: [
    { stage: 'ONE', name: 'Stage 1', target: '5', dailyLoss: '5', overallLoss: '10', overallLossType: 'STATIC', tradingDays: 3 },
  ] },
  violations: [{
    id: 'violation-1', type: 'DAILY_LOSS', severity: 'CRITICAL', detectedAt: recent,
    resolved: false, reason: 'Daily equity floor breached.', evidence: { currentEquity: 9400, floor: 9500 },
  }],
};

function accountFixture(snapshotTimestamp = recent) {
  return {
    id: 'mt5-1', accountId: 'inventory-1', broker: 'Demo Broker', server: 'Demo-1', login: '12345',
    size: 'K10', category: 'BEGINNER', currency: 'USD', status: 'ASSIGNED', accountMode: 'DEMO',
    monitoringStatus: 'HEALTHY', lastHeartbeat: snapshotTimestamp, verificationNote: null,
    accountSnapshots: [{
      id: 'snapshot-current', timestamp: snapshotTimestamp, equity: '9400', balance: '9500', profit: '-100',
      currency: 'USD', terminalConnected: true,
    }],
    evaluations: [structuredClone(activeEvaluation)],
  };
}

function request() {
  return new NextRequest('http://127.0.0.1/api/admin/monitoring');
}

describe('admin monitoring overview', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdFromSession.mockResolvedValue('admin-1');
    mocks.getUserRoleFromSession.mockResolvedValue('ADMIN');
    mocks.prisma.monitoringAgent.findMany.mockResolvedValue([]);
    mocks.prisma.mT5Account.findMany.mockResolvedValue([accountFixture()]);
    mocks.prisma.mT5Account.count.mockResolvedValue(1);
    mocks.prisma.riskEvent.findMany.mockResolvedValue([]);
    mocks.prisma.riskEvent.groupBy.mockResolvedValue([]);
    mocks.prisma.violation.groupBy.mockResolvedValue([
      { evaluationId: 'evaluation-1', type: 'DAILY_LOSS', resolved: false, _count: { _all: 1 } },
    ]);
  });

  it('shows active trader, current MT5 figures, exact configured limits and recorded breach evidence', async () => {
    const response = await GET(request());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.accounts[0]).toMatchObject({
      accountStatus: 'ASSIGNED',
      latestSnapshot: { equity: 9400, balance: 9500, profit: -100, currency: 'USD' },
      activeEvaluation: {
        id: 'evaluation-1', trader: 'Trader One', status: 'ACTIVE', stage: 'ONE',
        rules: { targetPercent: 5, dailyLossPercent: 5, overallLossPercent: 10, overallLossType: 'STATIC', minimumTradingDays: 3 },
      },
      riskReview: {
        status: 'BREACH_RECORDED',
        items: [{ type: 'DAILY_LOSS', reason: 'Daily equity floor breached.', evidence: { currentEquity: 9400, floor: 9500 } }],
      },
    });
    expect(body.summary).toMatchObject({ assignedAccounts: 1, activeEvaluations: 1, recordedBreaches: 1 });
  });

  it('exposes the minimum round time when ten assigned accounts share one terminal', async () => {
    mocks.prisma.mT5Account.findMany.mockResolvedValue(Array.from({ length: 10 }, (_, index) => ({
      ...accountFixture(), id: `mt5-${index}`, accountId: `inventory-${index}`,
    })));
    mocks.prisma.mT5Account.count.mockResolvedValue(10);
    const response = await GET(request());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.capacity).toMatchObject({ queuedAccounts: 10, loginGapSeconds: 5, minimumRotationSeconds: 50, exceedsFreshnessWindow: false });
  });

  it('labels stale monitoring data for review without converting missing data into a rule breach', async () => {
    const staleAccount = accountFixture(new Date(Date.now() - 120_000));
    staleAccount.evaluations[0].violations = [];
    mocks.prisma.violation.groupBy.mockResolvedValue([]);
    mocks.prisma.mT5Account.findMany.mockResolvedValue([staleAccount]);

    const response = await GET(request());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.accounts[0].monitoringStatus).toBe('STALE');
    expect(body.accounts[0].riskReview.status).toBe('UNASSESSED');
    expect(body.accounts[0].riskReview.items).toEqual([]);
    expect(body.summary.recordedBreaches).toBe(0);
    expect(body.summary.unassessedEvaluations).toBe(1);
    expect(body.summary.riskCalculationIssues).toBe(1);
    expect(body.riskCalculationAvailable).toBe(false);
  });

  it('surfaces a recorded warning as a warning, not as a confirmed failure', async () => {
    const account = accountFixture();
    account.evaluations[0].violations = [];
    mocks.prisma.violation.groupBy.mockResolvedValue([]);
    mocks.prisma.riskEvent.groupBy.mockResolvedValue([
      { evaluationId: 'evaluation-1', type: 'WARNING', _count: { _all: 1 } },
    ]);
    mocks.prisma.mT5Account.findMany.mockResolvedValue([account]);
    mocks.prisma.riskEvent.findMany.mockResolvedValue([{
      id: 'risk-event-1', evaluationId: 'evaluation-1', ruleId: 'daily-loss-near-limit',
      ruleName: 'Daily loss approaching limit', type: 'WARNING', message: 'Daily loss is near the configured limit.',
      currentValue: 4.5, threshold: 5, timestamp: recent, metadata: { unit: 'percent' },
    }]);

    const response = await GET(request());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.accounts[0].riskReview.status).toBe('WARNING_RECORDED');
    expect(body.accounts[0].riskReview.items[0]).toMatchObject({ source: 'RISK_EVENT', severity: 'WARNING', reason: 'Daily loss is near the configured limit.' });
    expect(body.summary.recordedBreaches).toBe(0);
    expect(body.summary.warnings).toBe(1);
  });

  it('shows the saved risk calculation and rulebook version for the latest verified snapshot', async () => {
    const account = accountFixture();
    account.evaluations[0].violations = [];
    mocks.prisma.violation.groupBy.mockResolvedValue([]);
    account.evaluations[0].riskCalculations = [{
      id: 'risk-calculation-1',
      snapshotId: 'snapshot-current',
      rulebookVersion: '2026-11-14',
      status: 'WITHIN_LIMITS',
      calculatedAt: recent,
      rules: { stage: { dailyLossPercent: 5, overallLossPercent: 10 } },
      inputs: { balance: 9500, equity: 9400 },
      result: { dailyFloor: 9000, overallFloor: 9000, warnings: [] },
    }];
    mocks.prisma.mT5Account.findMany.mockResolvedValue([account]);

    const response = await GET(request());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.accounts[0].riskReview).toMatchObject({
      status: 'WITHIN_LIMITS',
      latestCalculation: {
        status: 'WITHIN_LIMITS',
        rulebookVersion: '2026-11-14',
        snapshotId: 'snapshot-current',
        rules: { stage: { dailyLossPercent: 5, overallLossPercent: 10 } },
        inputs: { balance: 9500, equity: 9400 },
        result: { dailyFloor: 9000, overallFloor: 9000, warnings: [] },
      },
    });
    expect(body.accounts[0].riskReview.calculationReady).toBe(true);
    expect(body.riskCalculationAvailable).toBe(true);
  });

  it('marks a current calculation without usable rules as an operations issue, not a breach', async () => {
    const account = accountFixture();
    account.evaluations[0].violations = [];
    mocks.prisma.violation.groupBy.mockResolvedValue([]);
    account.evaluations[0].riskCalculations = [{
      id: 'risk-calculation-rules-missing', snapshotId: 'snapshot-current',
      rulebookVersion: 'unversioned', status: 'RULES_UNAVAILABLE', calculatedAt: recent,
      rules: {}, inputs: {}, result: { reason: 'OPEN_POSITION_RISK_CAPS_MISSING' },
    }];
    mocks.prisma.mT5Account.findMany.mockResolvedValue([account]);

    const response = await GET(request());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.accounts[0].riskReview.status).toBe('MONITORING_ISSUE');
    expect(body.accounts[0].riskReview.latestCalculation.result.reason).toBe('OPEN_POSITION_RISK_CAPS_MISSING');
    expect(body.summary.recordedBreaches).toBe(0);
    expect(body.summary.unassessedEvaluations).toBe(1);
    expect(body.summary.riskCalculationIssues).toBe(1);
    expect(body.riskCalculationAvailable).toBe(false);
  });

  it('shows the latest failed evaluation in the all-inventory view when there is no active evaluation', async () => {
    const account = accountFixture();
    account.evaluations[0].status = 'FAILED';
    account.evaluations[0].violations = [];
    mocks.prisma.violation.groupBy.mockResolvedValue([]);
    mocks.prisma.mT5Account.findMany.mockResolvedValue([account]);

    const response = await GET(request());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.accounts[0].activeEvaluation).toBeNull();
    expect(body.accounts[0].latestEvaluation).toMatchObject({ id: 'evaluation-1', status: 'FAILED', product: 'Beginner K10' });
    expect(body.accounts[0].riskReview.status).toBe('EVALUATION_FAILED');
  });

  it('keeps full breach, warning and open-item totals when older evidence is outside the latest ten items', async () => {
    const account = accountFixture();
    account.evaluations[0].violations = [];
    mocks.prisma.mT5Account.findMany.mockResolvedValue([account]);
    const newestWarnings = Array.from({ length: 10 }, (_, index) => ({
      id: `warning-${index}`, evaluationId: 'evaluation-1', ruleId: 'OPEN_POSITION_RISK_UNAVAILABLE',
      ruleName: 'Position risk unavailable', type: 'WARNING', message: `Warning ${index}`,
      currentValue: 0, threshold: 4, timestamp: new Date(recent.getTime() - index), metadata: null,
    }));
    mocks.prisma.riskEvent.findMany.mockResolvedValue(newestWarnings);
    mocks.prisma.riskEvent.groupBy.mockResolvedValue([
      { evaluationId: 'evaluation-1', type: 'WARNING', _count: { _all: 25 } },
      { evaluationId: 'evaluation-1', type: 'BREACH', _count: { _all: 2 } },
    ]);
    mocks.prisma.violation.groupBy.mockResolvedValue([
      { evaluationId: 'evaluation-1', type: 'DAILY_LOSS', resolved: false, _count: { _all: 2 } },
      { evaluationId: 'evaluation-1', type: 'INACTIVITY', resolved: false, _count: { _all: 4 } },
      { evaluationId: 'evaluation-1', type: 'INACTIVITY', resolved: true, _count: { _all: 3 } },
      { evaluationId: 'evaluation-1', type: 'PROFIT_TARGET', resolved: false, _count: { _all: 1 } },
    ]);

    const response = await GET(request());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.accounts[0].riskReview).toMatchObject({
      status: 'BREACH_RECORDED', recordedBreachCount: 4, warningCount: 32, openItems: 34,
    });
    expect(body.accounts[0].riskReview.items.map((item: { id: string }) => item.id)).toEqual(newestWarnings.map((event) => event.id));
    expect(body.summary).toMatchObject({ recordedBreaches: 4, warnings: 32 });
    expect(mocks.prisma.riskEvent.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { evaluationId: 'evaluation-1' }, take: 10, orderBy: [{ timestamp: 'desc' }, { id: 'desc' }],
    }));
    expect(mocks.prisma.riskEvent.groupBy).toHaveBeenCalledWith({
      by: ['evaluationId', 'type'], where: { evaluationId: { in: ['evaluation-1'] } }, _count: { _all: true },
    });
    expect(mocks.prisma.violation.groupBy).toHaveBeenCalledWith({
      by: ['evaluationId', 'type', 'resolved'], where: { evaluationId: { in: ['evaluation-1'] } }, _count: { _all: true },
    });
  });

  it('fetches a separate bounded history for each displayed evaluation and merges the newest evidence', async () => {
    const first = accountFixture();
    const second = { ...accountFixture(), id: 'mt5-2', accountId: 'inventory-2' };
    second.evaluations[0].id = 'evaluation-2';
    second.evaluations[0].status = 'FAILED';
    second.evaluations[0].violations = [];
    first.evaluations.unshift({ ...structuredClone(activeEvaluation), id: 'non-displayed-newer', status: 'FAILED' });
    mocks.prisma.mT5Account.findMany.mockResolvedValue([first, second]);
    mocks.prisma.violation.groupBy.mockResolvedValue([
      { evaluationId: 'evaluation-1', type: 'DAILY_LOSS', resolved: false, _count: { _all: 1 } },
    ]);
    mocks.prisma.riskEvent.groupBy.mockResolvedValue([
      { evaluationId: 'evaluation-1', type: 'WARNING', _count: { _all: 30 } },
      { evaluationId: 'evaluation-2', type: 'BREACH', _count: { _all: 12 } },
    ]);
    mocks.prisma.riskEvent.findMany.mockImplementation(async ({ where, take }) =>
      Array.from({ length: 30 }, (_, index) => ({
        id: `${where.evaluationId}-${index}`, evaluationId: where.evaluationId, ruleId: 'test-rule',
        ruleName: 'Saved evidence', type: where.evaluationId === 'evaluation-1' ? 'WARNING' : 'BREACH',
        message: 'Saved evidence', currentValue: 0, threshold: 4,
        timestamp: new Date(recent.getTime() - index - 1), metadata: null,
      })).slice(0, take),
    );

    const response = await GET(request());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.prisma.riskEvent.findMany).toHaveBeenCalledTimes(2);
    for (const evaluationId of ['evaluation-1', 'evaluation-2']) {
      expect(mocks.prisma.riskEvent.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { evaluationId }, take: 10 }));
    }
    expect(mocks.prisma.mT5Account.findMany).toHaveBeenCalledWith(expect.objectContaining({ select: expect.objectContaining({
      evaluations: expect.objectContaining({ select: expect.objectContaining({
        violations: expect.objectContaining({ take: 10, orderBy: [{ detectedAt: 'desc' }, { id: 'desc' }] }),
      }) }),
    }) }));
    expect(body.accounts[0].riskReview.items).toHaveLength(10);
    expect(body.accounts[0].riskReview.items[0].id).toBe('violation-1');
    expect(body.accounts[0].riskReview.items[9].id).toBe('evaluation-1-8');
    expect(body.accounts[1].riskReview).toMatchObject({ status: 'BREACH_RECORDED', recordedBreachCount: 12, warningCount: 0 });
    expect(body.accounts[1].riskReview.items).toHaveLength(10);
    // Failed evaluations stay reviewable but do not contribute to active totals.
    expect(body.summary).toMatchObject({ activeEvaluations: 1, recordedBreaches: 1, warnings: 30 });
    expect(mocks.prisma.riskEvent.groupBy).toHaveBeenCalledWith(expect.objectContaining({
      where: { evaluationId: { in: ['evaluation-1', 'evaluation-2'] } },
    }));
  });

  it('skips event and count queries when inventory has no evaluation', async () => {
    const account = accountFixture();
    account.evaluations = [];
    mocks.prisma.mT5Account.findMany.mockResolvedValue([account]);

    const response = await GET(request());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.accounts[0].riskReview).toMatchObject({
      status: 'NO_ACTIVE_EVALUATION', recordedBreachCount: 0, warningCount: 0, openItems: 0, items: [],
    });
    expect(body.summary).toMatchObject({ recordedBreaches: 0, warnings: 0 });
    expect(mocks.prisma.riskEvent.findMany).not.toHaveBeenCalled();
    expect(mocks.prisma.riskEvent.groupBy).not.toHaveBeenCalled();
    expect(mocks.prisma.violation.groupBy).not.toHaveBeenCalled();
  });

  it('reports monitoring unavailable rather than returning inaccurate totals when a count query fails', async () => {
    mocks.prisma.riskEvent.groupBy.mockRejectedValue(new Error('count unavailable'));

    const response = await GET(request());

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'Could not load monitoring records' });
  });

  it('requires an authorized operations role', async () => {
    mocks.getUserRoleFromSession.mockResolvedValue('CUSTOMER');

    const response = await GET(request());

    expect(response.status).toBe(403);
    expect(mocks.prisma.mT5Account.findMany).not.toHaveBeenCalled();
  });
});
