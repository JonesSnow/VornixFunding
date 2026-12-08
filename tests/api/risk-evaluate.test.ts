import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  getPrisma: vi.fn(),
  getUserIdFromSession: vi.fn(),
  getUserRoleFromSession: vi.fn(),
  evaluationFindUnique: vi.fn(),
  snapshotFindFirst: vi.fn(),
  riskEventFindMany: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  getPrisma: mocks.getPrisma,
  getUserIdFromSession: mocks.getUserIdFromSession,
  getUserRoleFromSession: mocks.getUserRoleFromSession,
}));

import { GET, POST } from '@/app/api/risk/evaluate/route';

const evaluation = {
  id: 'evaluation-1',
  customerId: 'customer-1',
  status: 'ACTIVE',
  currentStage: 'ONE',
  startingBalance: '10000',
  currentBalance: '10100',
  dailyLossFloor: '9500',
  overallLossFloor: '9000',
  startDate: new Date('2026-11-12T10:00:00.000Z'),
  accountId: 'account-1',
  product: {
    name: 'Beginner',
    currency: 'USD',
    stages: [{ stage: 'ONE', name: 'Foundation', target: '5', dailyLoss: '5', overallLoss: '10', overallLossType: 'STATIC', tradingDays: 3 }],
  },
};

function createRequest() {
  return new NextRequest('http://localhost/api/risk/evaluate?evaluationId=evaluation-1');
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getUserIdFromSession.mockResolvedValue('customer-1');
  mocks.getUserRoleFromSession.mockResolvedValue('CUSTOMER');
  mocks.evaluationFindUnique.mockResolvedValue(evaluation);
  mocks.snapshotFindFirst.mockResolvedValue({
    timestamp: new Date(Date.now() - 10_000),
    equity: '10100',
    balance: '10100',
    currency: 'USD',
    terminalConnected: true,
  });
  mocks.riskEventFindMany.mockResolvedValue([]);
  mocks.getPrisma.mockReturnValue({
    evaluation: { findUnique: mocks.evaluationFindUnique },
    accountSnapshot: { findFirst: mocks.snapshotFindFirst },
    riskEvent: { findMany: mocks.riskEventFindMany },
  });
});

describe('evaluation risk status API', () => {
  it('reports fresh trusted MT5 snapshots as the active risk input', async () => {
    const response = await GET(createRequest());
    const result = await response.json();

    expect(response.status).toBe(200);
    expect(result.riskCalculation).toBe('MONITORING_FRESH');
    expect(result.note).toContain('server-side');
    expect(result.latestSnapshot.terminalConnected).toBe(true);
  });

  it('reports stale monitoring as waiting without inferring a breach', async () => {
    mocks.snapshotFindFirst.mockResolvedValue({
      timestamp: new Date(Date.now() - 5 * 60_000),
      equity: '8000',
      balance: '8000',
      currency: 'USD',
      terminalConnected: true,
    });

    const response = await GET(createRequest());
    const result = await response.json();

    expect(result.riskCalculation).toBe('WAITING_FOR_VERIFIED_SNAPSHOT');
    expect(result.note).toContain('No breach is inferred');
    expect(result.riskEvents).toEqual([]);
  });

  it('does not report inactive evaluations as running risk checks', async () => {
    mocks.evaluationFindUnique.mockResolvedValue({ ...evaluation, status: 'PENDING', accountId: null });
    mocks.snapshotFindFirst.mockResolvedValue(null);

    const response = await GET(createRequest());
    const result = await response.json();

    expect(result.riskCalculation).toBe('NOT_RUNNING');
    expect(result.note).toContain('only while an evaluation is active');
  });

  it('rejects client-provided risk updates and explains that monitoring owns calculations', async () => {
    const response = await POST();
    const result = await response.json();

    expect(response.status).toBe(409);
    expect(result.error).toContain('verified MT5 monitoring records');
  });
});
