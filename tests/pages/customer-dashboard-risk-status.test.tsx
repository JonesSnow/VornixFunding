import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';

const mocks = vi.hoisted(() => ({ getServerSession: vi.fn(), getPrisma: vi.fn(), isMockModeEnabled: vi.fn() }));

vi.mock('next-auth', () => ({ getServerSession: mocks.getServerSession }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/prisma', () => ({
  getPrisma: mocks.getPrisma,
  isMockModeEnabled: mocks.isMockModeEnabled,
}));

import CustomerDashboard from '@/app/customer/dashboard/page';

async function renderDashboard() {
  const router = { refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), prefetch: vi.fn(), hmrRefresh: vi.fn() };
  return renderToStaticMarkup(<AppRouterContext.Provider value={router}>{await CustomerDashboard()}</AppRouterContext.Provider>);
}

function recordedEvaluation(now: Date) {
  const snapshot = { id: 'final', accountId: 'reused', timestamp: now, equity: 11600, balance: 9800, profit: 1800, freeMargin: 11500, currency: 'USD', terminalConnected: true };
  const assignedAt = new Date(now.getTime() - 300_000);
  const calculation = {
    snapshotId: snapshot.id, snapshot, calculatedAt: now, rulebookVersion: 'test', status: 'WITHIN_LIMITS',
    rules: { stage: { targetPercent: 5 }, overallLossType: 'TRAILING' },
    inputs: { startingBalance: 10000, highestEquity: 12000, openingEquity: 11800 },
    result: { dailyFloor: 11300, overallFloor: 11200 },
  };
  return {
    id: 'owned-evaluation', status: 'ACTIVE', currentStage: 'ONE', phase: 'EVALUATION', startingBalance: 10000,
    qualifyingDays: 0, tradeCount: 0, createdAt: assignedAt, completionDate: null as Date | null,
    product: { name: 'Trader test', category: 'EXPERT', size: 'K10', stages: [{ stage: 'ONE', name: 'Stage 1', target: 8, tradingDays: 3 }] },
    allocations: [{ id: 'owned-allocation', phase: 'EVALUATION', stage: 'ONE', accountId: 'reused', assignedAt, releasedAt: null as Date | null }],
    account: { id: 'reused', customerId: 'customer-1', assignedAt, server: 'Demo server', currency: 'USD', monitoringStatus: 'HEALTHY', accountSnapshots: [snapshot] },
    riskCalculations: [calculation],
  };
}

describe('customer dashboard risk status', () => {
  beforeEach(() => {
    const now = new Date();
    const snapshot = {
      id: 'snapshot-future',
      timestamp: new Date(now.getTime() + 1_000),
      equity: '5000',
      balance: '5000',
      currency: 'USD',
      terminalConnected: true,
    };
    mocks.getServerSession.mockResolvedValue({ user: { id: 'customer-1', role: 'CUSTOMER', name: 'Trader One' } });
    mocks.isMockModeEnabled.mockReturnValue(false);
    mocks.getPrisma.mockReturnValue({
      evaluation: {
        findMany: vi.fn().mockResolvedValue([{
          id: 'evaluation-1',
          status: 'ACTIVE',
          currentStage: 'ONE',
          phase: 'EVALUATION',
          allocations: [{ accountId: 'account-1', assignedAt: new Date(now.getTime() - 60_000) }],
          startingBalance: '5000',
          qualifyingDays: 0,
          createdAt: now,
          product: {
            name: 'Beginner K5',
            size: 'K5',
            category: 'BEGINNER',
            stages: [{ stage: 'ONE', name: 'Stage 1', target: '5', tradingDays: 3 }],
          },
          account: {
            id: 'account-1',
            customerId: 'customer-1',
            assignedAt: new Date(now.getTime() - 60_000),
            status: 'ASSIGNED',
            server: 'Demo-Server',
            currency: 'USD',
            monitoringStatus: 'HEALTHY',
            lastHeartbeat: snapshot.timestamp,
            accountSnapshots: [snapshot],
          },
          riskCalculations: [{
            snapshotId: snapshot.id,
            status: 'WITHIN_LIMITS',
            rulebookVersion: '2026-11-14',
            calculatedAt: now,
          }],
        }]),
      },
    });
  });

  it('does not show a future-dated risk result as current on the dashboard', async () => {
    const html = await renderDashboard();

    expect(html).toContain('Account monitoring needs attention');
    expect(html).toContain('Last available update');
    expect(html).not.toContain('Risk assessment');
    expect(html).not.toContain('aria-label="Stage net profit"');
    expect(html).not.toContain('Last update <time');
  });

  it('shows a negative stage result and uses the recorded opening and high-water allowances', async () => {
    const record = recordedEvaluation(new Date());
    mocks.getPrisma().evaluation.findMany.mockResolvedValue([record]);
    const html = await renderDashboard();
    expect(html).toContain('Last update');
    expect(html).toContain(`dateTime="${record.account.accountSnapshots[0].timestamp.toISOString()}"`);
    expect(html).toContain('aria-label="Stage net profit"');
    expect(html).toContain('-$200.00 of $500.00');
    expect(html).toContain('-40%');
    expect(html).toContain('aria-valuenow="0"');
    expect(html).toContain('$300.00 of $500.00');
    expect(html).toContain('aria-valuenow="60"');
    expect(html).toContain('$400.00 of $800.00');
    expect(html).toContain('aria-valuenow="50"');
    expect(html).toContain('Trailing floor');
  });

  it('preserves above-scale headroom and clamps the bar at its labelled maximum', async () => {
    const record = recordedEvaluation(new Date());
    record.riskCalculations[0].rules.overallLossType = 'STATIC';
    record.riskCalculations[0].result.overallFloor = 9000;
    mocks.getPrisma().evaluation.findMany.mockResolvedValue([record]);
    const html = await renderDashboard();
    expect(html).toContain('$2,600.00 of $1,000.00');
    expect(html).toContain('260%');
    expect(html).toContain('aria-valuenow="100"');
    expect(html).toContain('Static floor');
  });

  it('keeps last verified progress visible on stale reports and withholds unrelated or incomplete reports', async () => {
    const record = recordedEvaluation(new Date(Date.now() - 120_000));
    mocks.getPrisma().evaluation.findMany.mockResolvedValue([record]);
    const stale = await renderDashboard();
    expect(stale).toContain('aria-label="Stage net profit"');
    expect(stale).toContain('Last available update');
    record.account.accountSnapshots[0].timestamp = new Date();
    record.riskCalculations[0].snapshotId = 'prior-stage';
    expect(await renderDashboard()).not.toContain('aria-label="Stage net profit"');
    record.riskCalculations[0].snapshotId = 'final';
    Object.assign(record.riskCalculations[0].result, { dailyFloor: null });
    record.phase = 'FUNDED';
    const html = await renderDashboard();
    expect(html.match(/role="progressbar"/g)).toHaveLength(1);
    expect(html).toContain('aria-label="Overall loss headroom"');
    expect(html).not.toContain('aria-label="Stage net profit"');
  });

  it('shows a failed assignment’s closing report, floors, decision and evidence after account reuse', async () => {
    const closedAt = new Date('2026-11-10T12:30:00Z');
    const record = recordedEvaluation(closedAt);
    record.status = 'FAILED';
    record.completionDate = closedAt;
    record.allocations[0].releasedAt = closedAt;
    const final = { ...record.account.accountSnapshots[0], equity: 11000, balance: 11010 };
    record.account.accountSnapshots[0] = { ...final, id: 'foreign', timestamp: new Date(), equity: 98765, balance: 98765 };
    record.account.customerId = 'different-owner';
    record.riskCalculations[0].status = 'BREACHED';
    const findFirst = vi.fn().mockResolvedValue({ ...final, riskCalculations: record.riskCalculations });
    const prisma = mocks.getPrisma();
    prisma.accountSnapshot = { findFirst };
    prisma.evaluation.findMany.mockResolvedValue([record]);
    const html = await renderDashboard();
    expect(prisma.evaluation.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { customerId: 'customer-1' } }));
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { accountId: 'reused', timestamp: { gte: record.allocations[0].assignedAt, lte: closedAt } },
      select: expect.objectContaining({ riskCalculations: expect.objectContaining({ where: { evaluationId: record.id } }) }),
    }));
    for (const value of ['Final recorded equity', '$11,000.00', 'Final recorded balance', '$11,010.00', '$11,300.00', '$11,200.00', 'Final decision · Failed', closedAt.toISOString(), '/customer/evaluations/owned-evaluation?allocation=owned-allocation']) expect(html).toContain(value);
    expect(html).not.toContain('Rulebook 2026-11-14');
    expect(html).not.toContain('98,765');
    expect(html).not.toContain('role="progressbar"');
    expect(html).not.toContain('Connected to');
  });

  it('keeps the failure decision when the final assignment cannot be verified', async () => {
    const record = recordedEvaluation(new Date());
    record.status = 'FAILED';
    record.allocations = [];
    mocks.getPrisma().evaluation.findMany.mockResolvedValue([record]);
    const html = await renderDashboard();
    expect(html).toContain('Final recorded equity');
    expect(html).toContain('Unavailable');
    expect(html).toContain('View decision evidence');
    expect(html).not.toContain('$11,600.00');
    expect(html).not.toContain('role="progressbar"');
  });
});
