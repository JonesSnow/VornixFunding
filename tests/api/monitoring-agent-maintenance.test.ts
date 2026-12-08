import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  prisma: {},
  isAuthorizedMonitoringAgent: vi.fn(),
  isMonitoringAgentKeyConfigured: vi.fn(),
  expireCheckoutReservations: vi.fn(),
  reconcilePaidCryptoOrders: vi.fn(),
  reconcilePendingDirectWalletCheckouts: vi.fn(),
  reconcilePendingStageAllocations: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({ getPrisma: () => mocks.prisma }));
vi.mock('@/lib/monitoring/agent-auth', () => ({
  isAuthorizedMonitoringAgent: mocks.isAuthorizedMonitoringAgent,
  isMonitoringAgentKeyConfigured: mocks.isMonitoringAgentKeyConfigured,
}));
vi.mock('@/lib/payments/purchase', () => ({
  expireCheckoutReservations: mocks.expireCheckoutReservations,
  reconcilePaidCryptoOrders: mocks.reconcilePaidCryptoOrders,
}));
vi.mock('@/lib/payments/direct-wallet', () => ({ reconcilePendingDirectWalletCheckouts: mocks.reconcilePendingDirectWalletCheckouts }));
vi.mock('@/lib/evaluations/activation', () => ({ reconcilePendingStageAllocations: mocks.reconcilePendingStageAllocations }));

import { POST } from '@/app/api/monitoring/agent/maintenance/route';

function request() {
  return new NextRequest('http://127.0.0.1:3002/api/monitoring/agent/maintenance', {
    method: 'POST',
    headers: { authorization: 'Bearer test-agent-key' },
  });
}

describe('monitoring-agent checkout maintenance', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isMonitoringAgentKeyConfigured.mockReturnValue(true);
    mocks.isAuthorizedMonitoringAgent.mockReturnValue(true);
    mocks.expireCheckoutReservations.mockResolvedValue(1);
    mocks.reconcilePaidCryptoOrders.mockResolvedValue({ checked: 1, fulfilled: 1, errors: 0 });
    mocks.reconcilePendingDirectWalletCheckouts.mockResolvedValue({ checked: 2, fulfilled: 1, pending: 1, errors: 0 });
    mocks.reconcilePendingStageAllocations.mockResolvedValue({ checked: 1, assigned: 1 });
  });

  it('runs one bounded cleanup pass for the authenticated local monitor', async () => {
    const response = await POST(request());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ success: true, releasedCount: 1, wallet: { checked: 2, fulfilled: 1, pending: 1, errors: 0 }, paidOrders: { checked: 1, fulfilled: 1, errors: 0 }, stages: { checked: 1, assigned: 1 } });
    expect(mocks.expireCheckoutReservations).toHaveBeenCalledWith(expect.any(Date), 1);
    expect(mocks.reconcilePendingDirectWalletCheckouts).toHaveBeenCalledWith(3);
    expect(mocks.reconcilePaidCryptoOrders).toHaveBeenCalledWith(3);
    expect(mocks.reconcilePendingStageAllocations).toHaveBeenCalledWith(3);
  });

  it('rejects an unauthorized agent before touching checkout reservations', async () => {
    mocks.isAuthorizedMonitoringAgent.mockReturnValue(false);

    const response = await POST(request());

    expect(response.status).toBe(401);
    expect(mocks.expireCheckoutReservations).not.toHaveBeenCalled();
    expect(mocks.reconcilePendingDirectWalletCheckouts).not.toHaveBeenCalled();
    expect(mocks.reconcilePaidCryptoOrders).not.toHaveBeenCalled();
    expect(mocks.reconcilePendingStageAllocations).not.toHaveBeenCalled();
  });
});
