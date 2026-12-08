import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

const mocks = vi.hoisted(() => ({
  getServerSession: vi.fn(),
  getPrisma: vi.fn(),
  isMockModeEnabled: vi.fn(),
  isEmailDeliveryConfigured: vi.fn(),
  getDirectWalletAddress: vi.fn(),
}));

vi.mock('next-auth', () => ({ getServerSession: mocks.getServerSession }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/prisma', () => ({
  getPrisma: mocks.getPrisma,
  isMockModeEnabled: mocks.isMockModeEnabled,
}));
vi.mock('@/lib/email/mailer', () => ({ isEmailDeliveryConfigured: mocks.isEmailDeliveryConfigured }));
vi.mock('@/lib/payments/wallet-chain', () => ({ getDirectWalletAddress: mocks.getDirectWalletAddress }));

import AdminDashboard from '@/app/admin/dashboard/page';

describe('admin risk status notice', () => {
  beforeEach(() => {
    const count = vi.fn().mockResolvedValue(0);
    const now = Date.now();
    const mt5Count = vi.fn().mockImplementation((args: { where?: { status?: unknown } }) =>
      Promise.resolve(args.where?.status === 'ASSIGNED' ? 3 : 0),
    );
    const evaluationCount = vi.fn().mockImplementation((args: { where?: { status?: unknown } }) =>
      Promise.resolve(args.where?.status === 'ACTIVE' ? 1 : 0),
    );
    const monitoringAgentFindFirst = vi.fn().mockResolvedValue(null);
    mocks.getPrisma.mockReturnValue({
      user: { count },
      order: { count: vi.fn().mockResolvedValue(0) },
      evaluation: { count: evaluationCount },
      mT5Account: {
        count: mt5Count,
        findMany: vi.fn().mockResolvedValue([
          { monitoringStatus: 'HEALTHY', accountSnapshots: [{ id: 'snapshot-1', timestamp: new Date(now - 15_000), terminalConnected: true }], evaluations: [{ id: 'active-1', dailyRiskBaselines: [], riskCalculations: [{ snapshotId: 'snapshot-1', status: 'WITHIN_LIMITS' }] }] },
          { monitoringStatus: 'HEALTHY', accountSnapshots: [{ id: 'snapshot-2', timestamp: new Date(now - 120_000), terminalConnected: true }], evaluations: [] },
          { monitoringStatus: 'ERROR', accountSnapshots: [{ id: 'snapshot-3', timestamp: new Date(now - 5_000), terminalConnected: true }], evaluations: [] },
        ]),
      },
      violation: { count },
      accountSnapshot: { count },
      monitoringAgent: { findFirst: monitoringAgentFindFirst },
    });
    mocks.isMockModeEnabled.mockReturnValue(false);
    mocks.isEmailDeliveryConfigured.mockReturnValue(false);
    mocks.getDirectWalletAddress.mockReturnValue(null);
    mocks.getServerSession.mockResolvedValue({ user: { id: 'admin-1', name: 'Operations Admin', role: 'SUPER_ADMIN' } });
  });

  it('describes automatic checks as current only when an assigned evaluation has a fresh snapshot assessment', async () => {
    const html = renderToStaticMarkup(await AdminDashboard());

    expect(html).toContain('Risk rules have current assessments for all active evaluations');
    expect(html).toContain('automatically fail the evaluation');
    expect(html).toContain('Missing or stale monitoring data is never a breach');
    expect(html).toMatch(/Evaluations with a current risk check[\s\S]{0,400}<dd[^>]*>1<\/dd>/);
  });

  it('shows assigned accounts with stale or unhealthy monitoring feeds in the overview', async () => {
    const html = renderToStaticMarkup(await AdminDashboard());

    expect(html).toMatch(/Assigned feeds needing attention[\s\S]{0,400}<dd[^>]*>2<\/dd>/);
  });

  it('surfaces paid and complimentary orders still waiting for demo inventory', async () => {
    const prisma = mocks.getPrisma();
    prisma.order.count.mockResolvedValue(2);

    const html = renderToStaticMarkup(await AdminDashboard());

    expect(prisma.order.count).toHaveBeenCalledWith({ where: {
      status: 'PAID',
      payments: { some: { provider: { in: ['NOWPAYMENTS', 'DIRECT_WALLET', 'PROMO_CODE'] }, status: 'COMPLETED' } },
    } });
    expect(html).toMatch(/Confirmed orders awaiting stock[\s\S]{0,400}<dd[^>]*>2<\/dd>/);
    expect(html).toContain('Open payment preparation queue');
    expect(html).toContain('href="/admin/payments"');
  });

  it('does not claim risk checks are running before the first account is assigned', async () => {
    const prisma = mocks.getPrisma();
    prisma.mT5Account.count.mockResolvedValue(0);
    prisma.mT5Account.findMany.mockResolvedValue([]);
    const html = renderToStaticMarkup(await AdminDashboard());

    expect(html).toContain('Risk checks await an assigned MT5 account');
    expect(html).toContain('A missing or stale feed is never recorded as a breach');
  });

  it('waits for an active evaluation and a fresh connected snapshot before reporting risk checks as live', async () => {
    const prisma = mocks.getPrisma();
    prisma.mT5Account.count.mockResolvedValue(1);
    prisma.mT5Account.findMany.mockResolvedValue([{
      monitoringStatus: 'HEALTHY',
      accountSnapshots: [{ id: 'snapshot-waiting', timestamp: new Date(), terminalConnected: true }],
      evaluations: [],
    }]);
    const html = renderToStaticMarkup(await AdminDashboard());

    expect(html).toContain('No assigned account is in an active evaluation');
    expect(html).not.toContain('Risk rules have current assessments for all active evaluations');
  });

  it('does not report risk as ready when the current MT5 report has no usable rule calculation', async () => {
    const prisma = mocks.getPrisma();
    prisma.mT5Account.count.mockResolvedValue(1);
    prisma.mT5Account.findMany.mockResolvedValue([{
      monitoringStatus: 'HEALTHY',
      accountSnapshots: [{ id: 'snapshot-rules-missing', timestamp: new Date(), terminalConnected: true }],
      evaluations: [{ id: 'active-rules-missing', dailyRiskBaselines: [], riskCalculations: [{ snapshotId: 'snapshot-rules-missing', status: 'RULES_UNAVAILABLE' }] }],
    }]);
    const html = renderToStaticMarkup(await AdminDashboard());

    expect(html).toContain('Some active evaluations need a current risk assessment');
    expect(html).not.toContain('Risk rules have current assessments for all active evaluations');
  });

  it('shows actionable order setup gaps without exposing environment values', async () => {
    const previousAddress = process.env.DIRECT_WALLET_ADDRESS;
    process.env.DIRECT_WALLET_ADDRESS = 'must-not-render-this-value';
    try {
      const html = renderToStaticMarkup(await AdminDashboard());

      expect(html).toContain('Launch readiness');
      expect(html).toContain('No sale-ready account');
      expect(html).toContain('No monitoring agent heartbeat');
      expect(html).toContain('Add DIRECT_WALLET_ADDRESS to .env.local');
      expect(html).toContain('Gmail delivery is not configured');
      expect(html).not.toContain('must-not-render-this-secret');
    } finally {
      if (previousAddress === undefined) delete process.env.DIRECT_WALLET_ADDRESS;
      else process.env.DIRECT_WALLET_ADDRESS = previousAddress;
    }
  });

  it('keeps a configured receiving address under review and shows healthy setup services', async () => {
    const prisma = mocks.getPrisma();
    prisma.monitoringAgent.findFirst.mockResolvedValue({ status: 'HEALTHY', lastHeartbeat: new Date() });
    mocks.isEmailDeliveryConfigured.mockReturnValue(true);
    mocks.getDirectWalletAddress.mockReturnValue('0x0000000000000000000000000000000000001234');

    const html = renderToStaticMarkup(await AdminDashboard());

    expect(html).toContain('Test required');
    expect(html).toContain('Confirm a real stablecoin transfer, network confirmations and paid-order reconciliation');
    expect(html).toContain('The local Windows agent has a recent heartbeat.');
    expect(html).toContain('SMTP settings are present. Check Email delivery for failed sends');
  });

  it('does not claim payment verification from receiving address presence alone', async () => {
    mocks.getDirectWalletAddress.mockReturnValue('0x0000000000000000000000000000000000001234');

    const html = renderToStaticMarkup(await AdminDashboard());

    expect(html).toContain('Test required');
    expect(html).toContain('Confirm a real stablecoin transfer, network confirmations and paid-order reconciliation');
  });
});
