import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  prisma: {
    $queryRaw: vi.fn(),
    monitoringAgent: { findFirst: vi.fn() },
    mT5Account: { count: vi.fn() },
  },
}));

vi.mock('@/lib/prisma', () => ({ getPrisma: () => mocks.prisma }));

import { GET } from '@/app/api/monitoring/route';

describe('monitoring service health', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.prisma.$queryRaw.mockResolvedValue([{ stale: 0 }]);
    mocks.prisma.mT5Account.count.mockResolvedValue(1);
    mocks.prisma.monitoringAgent.findFirst.mockResolvedValue({
      agentId: 'local-agent',
      version: '0.1.0',
      status: 'HEALTHY',
      lastHeartbeat: new Date(Date.now() - 1_000),
      accountsMonitored: 1,
      errorCount: 0,
    });
  });

  it('treats an actively synchronizing agent as operational', async () => {
    mocks.prisma.monitoringAgent.findFirst.mockResolvedValue({
      agentId: 'local-agent', version: '0.1.0', status: 'SYNCHRONIZING',
      lastHeartbeat: new Date(Date.now() - 1_000), accountsMonitored: 1, errorCount: 0,
    });

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.status).toBe('healthy');
    expect(body.agent.status).toBe('SYNCHRONIZING');
  });

  it('does not report a heartbeat with account errors as healthy', async () => {
    mocks.prisma.monitoringAgent.findFirst.mockResolvedValue({
      agentId: 'local-agent', version: '0.1.0', status: 'HEALTHY',
      lastHeartbeat: new Date(Date.now() - 1_000), accountsMonitored: 1, errorCount: 1,
    });

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.status).toBe('degraded');
    expect(body.agent.errorCount).toBe(1);
  });

  it('reports a quiet agent as stale', async () => {
    mocks.prisma.monitoringAgent.findFirst.mockResolvedValue({
      agentId: 'local-agent', version: '0.1.0', status: 'HEALTHY',
      lastHeartbeat: new Date(Date.now() - 91_000), accountsMonitored: 1, errorCount: 0,
    });

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.status).toBe('degraded');
    expect(body.agent.status).toBe('STALE');
  });

  it('flags a stalled account report even while agent heartbeats are healthy', async () => {
    mocks.prisma.$queryRaw.mockResolvedValue([{ stale: 1 }]);
    const response = await GET();
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ status: 'degraded', staleAssignedAccounts: 1, agent: { status: 'HEALTHY' } });
  });

  it('reports ten queued accounts within the 90-second freshness window at a five-second login gap', async () => {
    mocks.prisma.mT5Account.count.mockResolvedValue(10);
    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.status).toBe('healthy');
    expect(body.agent.status).toBe('HEALTHY');
    expect(body.capacity).toMatchObject({ queuedAccounts: 10, loginGapSeconds: 5, minimumRotationSeconds: 50, exceedsFreshnessWindow: false });
  });
});
