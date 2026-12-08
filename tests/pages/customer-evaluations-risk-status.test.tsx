import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

const mocks = vi.hoisted(() => ({ getServerSession: vi.fn(), getPrisma: vi.fn() }));

vi.mock('next-auth', () => ({ getServerSession: mocks.getServerSession }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/prisma', () => ({ getPrisma: mocks.getPrisma }));

import EvaluationsPage from '@/app/customer/(routes)/evaluations/page';

function evaluationRecord(now: Date, calculationSnapshotId = 'snapshot-current') {
  return {
    id: 'evaluation-1',
    status: 'ACTIVE',
    currentStage: 'ONE',
    phase: 'EVALUATION',
    allocations: [{ accountId: 'account-1', assignedAt: new Date(now.getTime() - 60_000) }],
    startingBalance: '5000',
    product: {
      name: 'Beginner K5',
      category: 'BEGINNER',
      size: 'K5',
      currency: 'USD',
      price: '7',
      stages: [{ stage: 'ONE', name: 'Stage 1', target: '5' }],
    },
    order: { id: 'order-1', status: 'FULFILLED', amount: '7', payments: [{ status: 'COMPLETED' }], discountRedemption: null },
    account: {
      id: 'account-1',
      customerId: 'customer-1',
      assignedAt: new Date(now.getTime() - 60_000),
      status: 'ASSIGNED',
      monitoringStatus: 'HEALTHY',
      lastHeartbeat: now,
      accountSnapshots: [{
        id: 'snapshot-current',
        timestamp: now,
        equity: '5000',
        balance: '5000',
        terminalConnected: true,
      }],
    },
    riskCalculations: [{
      snapshotId: calculationSnapshotId,
      status: 'WITHIN_LIMITS',
      rulebookVersion: '2026-11-14',
      calculatedAt: now,
    }],
  };
}

describe('customer evaluation risk status', () => {
  beforeEach(() => {
    const now = new Date();
    mocks.getServerSession.mockResolvedValue({ user: { id: 'customer-1', role: 'CUSTOMER' } });
    mocks.getPrisma.mockReturnValue({
      evaluation: {
        findMany: vi.fn().mockResolvedValue([evaluationRecord(now)]),
      },
    });
  });

  it('shows account progress without payment or backend risk details', async () => {
    const html = renderToStaticMarkup(await EvaluationsPage());

    expect(html).toContain('Equity:');
    expect(html).toContain('Stage target progress');
    expect(html).not.toContain('Risk assessment');
    expect(html).not.toContain('Rulebook 2026-11-14');
    expect(html).not.toContain('payment paid');
    expect(html).not.toContain('Order order-1');
  });

  it('does not expose an older backend assessment to customers', async () => {
    const prisma = mocks.getPrisma();
    prisma.evaluation.findMany.mockResolvedValue([evaluationRecord(new Date(), 'snapshot-older')]);

    const html = renderToStaticMarkup(await EvaluationsPage());

    expect(html).toContain('Equity:');
    expect(html).not.toContain('Risk assessment');
    expect(html).not.toContain('Within configured limits');
  });

  it('keeps a reused demo account out of a closed evaluation and shows its history link', async () => {
    const record = evaluationRecord(new Date());
    record.status = 'FAILED';
    record.allocations = [];
    record.account.accountSnapshots[0].equity = '98765';
    mocks.getPrisma().evaluation.findMany.mockResolvedValue([record]);
    const html = renderToStaticMarkup(await EvaluationsPage());
    expect(html).not.toContain('98,765');
    expect(html).not.toContain('Waiting for demo account');
    expect(html).toContain('View evaluation activity');
  });

  it('shows an administrator-suspended evaluation as paused with its last recorded progress', async () => {
    const record = evaluationRecord(new Date());
    record.status = 'SUSPENDED';
    mocks.getPrisma().evaluation.findMany.mockResolvedValue([record]);

    const html = renderToStaticMarkup(await EvaluationsPage());

    expect(html).toContain('paused');
    expect(html).toContain('Stage target progress');
    expect(html).toContain('Equity:');
    expect(html).not.toContain('MT5 snapshot');
  });

  it('shows funded-phase monitoring without an evaluation target', async () => {
    const record = evaluationRecord(new Date());
    record.phase = 'FUNDED';
    mocks.getPrisma().evaluation.findMany.mockResolvedValue([record]);
    const html = renderToStaticMarkup(await EvaluationsPage());
    expect(html).toContain('Direct-Funded phase');
    expect(html).toContain('Equity:');
    expect(html).not.toContain('Stage target');
  });
});
