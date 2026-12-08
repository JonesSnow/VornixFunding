import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  prisma: { mT5Account: { findMany: vi.fn(), update: vi.fn() } },
  isAuthorizedMonitoringAgent: vi.fn(),
  isMonitoringAgentKeyConfigured: vi.fn(),
  isCredentialEncryptionConfigured: vi.fn(),
  decryptCredential: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({ getPrisma: () => mocks.prisma }));
vi.mock('@/lib/monitoring/agent-auth', () => ({
  isAuthorizedMonitoringAgent: mocks.isAuthorizedMonitoringAgent,
  isMonitoringAgentKeyConfigured: mocks.isMonitoringAgentKeyConfigured,
}));
vi.mock('@/lib/monitoring/credentials', () => ({
  decryptCredential: mocks.decryptCredential,
  isCredentialEncryptionConfigured: mocks.isCredentialEncryptionConfigured,
}));

import { GET } from '@/app/api/monitoring/agent/route';

describe('monitoring-agent work queue', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isAuthorizedMonitoringAgent.mockReturnValue(true);
    mocks.isMonitoringAgentKeyConfigured.mockReturnValue(true);
    mocks.isCredentialEncryptionConfigured.mockReturnValue(true);
    mocks.prisma.mT5Account.findMany.mockResolvedValue([]);
  });

  it('rotates previously attempted accounts so failures cannot starve later inventory', async () => {
    const request = new NextRequest('http://127.0.0.1:3000/api/monitoring/agent/queue', {
      headers: { authorization: 'Bearer test-agent-key' },
    });

    const response = await GET(request);

    expect(response.status).toBe(200);
    expect(mocks.prisma.mT5Account.findMany).toHaveBeenCalledWith(expect.objectContaining({
      orderBy: [{ updatedAt: 'asc' }, { createdAt: 'asc' }],
      take: 45,
    }));
  });

  it('verifies new stock once and starts recurring monitoring only after assignment', async () => {
    const request = new NextRequest('http://127.0.0.1:3000/api/monitoring/agent/queue', {
      headers: { authorization: 'Bearer test-agent-key' },
    });

    const response = await GET(request);

    expect(response.status).toBe(200);
    expect(mocks.prisma.mT5Account.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        OR: expect.arrayContaining([
          { status: 'PENDING_VERIFICATION' },
          { status: 'ASSIGNED', customerId: { not: null }, evaluations: { some: { status: { in: ['PENDING', 'ACTIVE'] } } } },
        ]),
        password: { not: null },
      },
    }));
    const query = mocks.prisma.mT5Account.findMany.mock.calls[0][0];
    expect(query.where.OR).toHaveLength(2);
    expect(query.where.OR).not.toContainEqual(expect.objectContaining({ status: 'RESERVED' }));
  });

  it('also schedules due idle stock for a 48-hour health check', async () => {
    const now = new Date();
    const request = new NextRequest('http://127.0.0.1:3000/api/monitoring/agent/queue', {
      headers: { authorization: 'Bearer test-agent-key' },
    });
    const response = await GET(request);
    expect(response.status).toBe(200);
    const queries = mocks.prisma.mT5Account.findMany.mock.calls.map(([query]) => query);
    const idle = queries.find((query) => query.where.status === 'AVAILABLE');
    expect(idle).toBeDefined();
    expect(idle.where.customerId).toBeNull();
    expect(idle.where.password).toEqual({ not: null });
    expect(idle.where.OR[0]).toEqual({ lastVerifiedAt: null });
    const cutoff = idle.where.OR[1].lastVerifiedAt.lte as Date;
    expect(now.getTime() - cutoff.getTime()).toBeGreaterThanOrEqual(48 * 60 * 60 * 1000 - 1000);
    expect(now.getTime() - cutoff.getTime()).toBeLessThan(48 * 60 * 60 * 1000 + 5000);
  });

  it('returns due idle stock to the agent and keeps active accounts first', async () => {
    const account = {
      id: 'idle-account', accountId: 'demo-id', broker: 'Demo Broker', server: 'Demo Server',
      login: '123456', password: 'encrypted', size: 'K5', category: 'BEGINNER', currency: 'USD',
      leverage: 100, status: 'AVAILABLE', accountMode: 'DEMO', lastHeartbeat: null,
      resetConfirmedAt: null, accountSnapshots: [],
    };
    mocks.prisma.mT5Account.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([account]);
    mocks.decryptCredential.mockReturnValue('decrypted-for-agent');
    const response = await GET(new NextRequest('http://127.0.0.1:3000/api/monitoring/agent/queue', {
      headers: { authorization: 'Bearer test-agent-key' },
    }));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.accounts).toEqual([expect.objectContaining({ id: 'idle-account', status: 'AVAILABLE', password: 'decrypted-for-agent' })]);
    expect(mocks.prisma.mT5Account.findMany.mock.calls[1][0].take).toBe(5);
  });
});
