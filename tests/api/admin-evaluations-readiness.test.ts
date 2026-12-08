import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  getUserIdFromSession: vi.fn(),
  getUserRoleFromSession: vi.fn(),
  getPrisma: vi.fn(),
  findMany: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  getUserIdFromSession: mocks.getUserIdFromSession,
  getUserRoleFromSession: mocks.getUserRoleFromSession,
  getPrisma: mocks.getPrisma,
}));
vi.mock('@/lib/evaluations/activation', () => ({ activateEvaluation: vi.fn() }));

import { GET } from '@/app/api/admin/evaluations/route';

function row(overrides: Record<string, unknown> = {}) {
  const now = Date.now();
  return {
    id: 'evaluation-1', customerId: 'customer-1', productId: 'product-1', status: 'PENDING',
    phase: 'EVALUATION', currentStage: 'ONE', qualifyingDays: 0,
    currentBalance: '10000.00', startingBalance: '10000.00', dailyLossFloor: '9500.00', overallLossFloor: '9000.00',
    startDate: null, createdAt: new Date(now - 60_000),
    customer: { name: 'Trader', email: 'trader@example.invalid' },
    order: { id: 'order-1', status: 'FULFILLED', customerId: 'customer-1', productId: 'product-1', payments: [{ id: 'payment-1' }] },
    product: { id: 'product-1', name: 'Pro 10K', category: 'PRO', size: 'K10', currency: 'USD', isPublished: false,
      dailyDrawdown: '5', maxLoss: '10', stages: [{ stage: 'ONE', target: '5', dailyLoss: '5', overallLoss: '10', tradingDays: 3 }] },
    account: { id: 'account-1', status: 'ASSIGNED', accountMode: 'DEMO', monitoringStatus: 'HEALTHY', assignedAt: new Date(now - 60_000), lastHeartbeat: new Date(now - 1_000),
      accountSnapshots: [{ timestamp: new Date(now - 1_000), balance: '10000.00', equity: '10000.00', terminalConnected: true }],
      positions: [{ id: 'position-1' }], deals: [] },
    violations: [],
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getUserIdFromSession.mockResolvedValue('admin-1');
  mocks.getUserRoleFromSession.mockResolvedValue('ADMIN');
  mocks.getPrisma.mockReturnValue({ evaluation: { findMany: mocks.findMany } });
});

describe('admin evaluation activation readiness', () => {
  it('does not block a reset account because MT5 retains its old position history', async () => {
    mocks.findMany.mockResolvedValue([row()]);

    const response = await GET(new NextRequest('http://127.0.0.1/api/admin/evaluations'));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.evaluations[0]).toMatchObject({ productPublished: false, orderStatus: 'FULFILLED', paidOrderConfirmed: true, activationReady: true });
    expect(body.evaluations[0].activationIssue).toBeNull();
  });

  it('allows assignment of an unallocated paid evaluation after its offer is unpublished', async () => {
    mocks.findMany.mockResolvedValue([row({ account: null })]);

    const body = await (await GET(new NextRequest('http://127.0.0.1/api/admin/evaluations'))).json();

    expect(body.evaluations[0]).toMatchObject({ productPublished: false, orderStatus: 'FULFILLED', paidOrderConfirmed: true, activationReady: false });
    expect(body.evaluations[0].activationIssue).toMatch(/matching verified demo account/i);
  });

  it('does not suggest activation without a completed customer payment', async () => {
    mocks.findMany.mockResolvedValue([row({ order: { id: 'order-1', status: 'FULFILLED', customerId: 'customer-1', productId: 'product-1', payments: [] } })]);

    const body = await (await GET(new NextRequest('http://127.0.0.1/api/admin/evaluations'))).json();

    expect(body.evaluations[0].activationReady).toBe(false);
    expect(body.evaluations[0].paidOrderConfirmed).toBe(false);
    expect(body.evaluations[0].activationIssue).toMatch(/confirmed purchase or complimentary order/i);
  });
});
