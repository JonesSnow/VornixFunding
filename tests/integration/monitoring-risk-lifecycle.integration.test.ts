import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const emailMocks = vi.hoisted(() => ({
  queueCustomerEmail: vi.fn().mockResolvedValue('integration-risk-email'),
  deliverEmailOutboxMessage: vi.fn().mockResolvedValue('sent'),
}));

vi.mock('@/lib/email/outbox', () => emailMocks);

const enabled = process.env.VORNIX_INTEGRATION_TESTS === 'true';
const agentId = `risk-lifecycle-${randomUUID()}`;

describe.skipIf(!enabled)('local PostgreSQL MT5 risk lifecycle', () => {
  let prisma: Awaited<ReturnType<(typeof import('@/lib/prisma'))['getPrisma']>>;
  let ingestPost: typeof import('@/app/api/monitoring/ingest/route')['POST'];
  let activateEvaluation: typeof import('@/lib/evaluations/activation')['activateEvaluation'];
  let reconcilePendingStageAllocations: typeof import('@/lib/evaluations/activation')['reconcilePendingStageAllocations'];
  let customerId: string | undefined;
  let adminId: string | undefined;
  let productId: string | undefined;
  let orderId: string | undefined;
  let assignedAccountId: string | undefined;
  let nextAccountId: string | undefined;
  let evaluationId: string | undefined;
  let connected = false;

  beforeAll(async () => {
    const { ensureLocalDatabase } = await import('../../scripts/local-postgres.mjs');
    const localDatabaseUrl = ensureLocalDatabase();
    const database = new URL(localDatabaseUrl);
    if (database.hostname !== '127.0.0.1' || database.port !== '55432' || database.pathname !== '/vornix_dev') {
      throw new Error('Risk integration is restricted to the local VORNIX development database');
    }

    process.env.VORNIX_DATABASE_MODE = 'local';
    process.env.DATABASE_URL = localDatabaseUrl;
    process.env.DATABASE_URL_UNPOOLED = localDatabaseUrl;
    process.env.NEXTAUTH_URL = 'http://127.0.0.1:3000';
    process.env.NEXTAUTH_SECRET = randomBytes(32).toString('hex');
    process.env.CREDENTIAL_ENCRYPTION_KEY = randomBytes(32).toString('hex');
    process.env.MONITORING_AGENT_API_KEY = randomBytes(32).toString('hex');
    process.env.VORNIX_MOCK_DATA = '';

    const prismaModule = await import('@/lib/prisma');
    prisma = prismaModule.getPrisma();
    if (!prisma) throw new Error('Risk integration requires the local PostgreSQL DATABASE_URL');
    ingestPost = (await import('@/app/api/monitoring/ingest/route')).POST;
    const activation = await import('@/lib/evaluations/activation');
    activateEvaluation = activation.activateEvaluation;
    reconcilePendingStageAllocations = activation.reconcilePendingStageAllocations;
    await prisma.$connect();
    connected = true;
  });

  afterAll(async () => {
    if (!prisma || !connected) return;
    const evaluationIds = evaluationId ? [evaluationId] : [];
    await prisma.$transaction(async (tx) => {
      if (evaluationIds.length) {
        await tx.auditLog.deleteMany({ where: { resourceId: { in: evaluationIds } } });
        await tx.evaluationAllocation.deleteMany({ where: { evaluationId: { in: evaluationIds } } });
        await tx.riskEvent.deleteMany({ where: { evaluationId: { in: evaluationIds } } });
        await tx.violation.deleteMany({ where: { evaluationId: { in: evaluationIds } } });
        await tx.riskCalculation.deleteMany({ where: { evaluationId: { in: evaluationIds } } });
        await tx.dailyRiskBaseline.deleteMany({ where: { evaluationId: { in: evaluationIds } } });
        await tx.evaluation.deleteMany({ where: { id: { in: evaluationIds } } });
      }
      if (orderId) {
        await tx.auditLog.deleteMany({ where: { resourceId: orderId } });
        await tx.payment.deleteMany({ where: { orderId } });
        await tx.order.delete({ where: { id: orderId } });
      }
      const accountIds = [assignedAccountId, nextAccountId].filter((id): id is string => Boolean(id));
      if (accountIds.length) {
        await tx.auditLog.deleteMany({ where: { resourceId: { in: accountIds } } });
        await tx.accountSnapshot.deleteMany({ where: { accountId: { in: accountIds } } });
        await tx.mT5Account.deleteMany({ where: { id: { in: accountIds } } });
      }
      if (productId) {
        await tx.stage.deleteMany({ where: { productId } });
        await tx.product.deleteMany({ where: { id: productId } });
      }
      const userIds = [customerId, adminId].filter((id): id is string => Boolean(id));
      if (userIds.length) {
        await tx.auditLog.deleteMany({ where: { userId: { in: userIds } } });
        await tx.notification.deleteMany({ where: { userId: { in: userIds } } });
        await tx.user.deleteMany({ where: { id: { in: userIds } } });
      }
    });
    await prisma.$disconnect();
  });

  it('advances on verified trades, then fails and audits the evaluation when a verified snapshot reaches its loss floor', async () => {
    const suffix = randomUUID();
    const now = new Date();
    const startOfTodayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const evaluationStart = new Date(startOfTodayUtc.getTime() - 2 * 86_400_000);
    const tradingDates = [
      new Date(evaluationStart.getTime() + 12 * 60 * 60 * 1000),
      new Date(evaluationStart.getTime() + 86_400_000 + 12 * 60 * 60 * 1000),
      new Date(now.getTime() - 60_000),
    ];

    const customer = await prisma.user.create({
      data: { email: `risk-customer-${suffix}@example.invalid`, name: 'Risk Lifecycle Trader', password: 'integration-only', emailVerified: now, role: 'CUSTOMER' },
      select: { id: true },
    });
    customerId = customer.id;
    const admin = await prisma.user.create({
      data: { email: `risk-admin-${suffix}@example.invalid`, name: 'Risk Lifecycle Admin', password: 'integration-only', emailVerified: now, role: 'ADMIN' },
      select: { id: true },
    });
    adminId = admin.id;

    const product = await prisma.product.create({
      data: {
        name: `Integration Risk ${suffix.slice(0, 8)}`, category: 'PRO', tier: 'pro', size: 'K10', currency: 'USD',
        price: '19.00', profitTarget: '8.00', dailyDrawdown: '5.00', maxLoss: '10.00', rewardShare: 80,
        isPublished: true, publishedAt: now,
        terms: { version: '2026-11-14', inactivityWarningAfterCalendarDays: 30, risk: { maximumRiskPerTradePercent: 2, maximumCombinedOpenRiskPercent: 4 } },
        stages: { create: [
          { name: 'Foundation', stage: 'ONE', target: '5.00', maxLoss: '10.00', dailyLoss: '5.00', overallLoss: '10.00', overallLossType: 'STATIC', tradingDays: 3 },
          { name: 'Consistency', stage: 'TWO', target: '4.00', maxLoss: '10.00', dailyLoss: '5.00', overallLoss: '10.00', overallLossType: 'STATIC', tradingDays: 3 },
        ] },
      },
      select: { id: true },
    });
    productId = product.id;
    const order = await prisma.order.create({
      data: {
        customerId: customer.id, productId: product.id, amount: '19.00', currency: 'USD',
        status: 'FULFILLED', completedAt: now,
        payments: { create: { provider: 'DIRECT_WALLET', status: 'COMPLETED', amount: '19.00', currency: 'USD', confirmedAt: now } },
      },
      select: { id: true },
    });
    orderId = order.id;

    const assignedAccount = await prisma.mT5Account.create({
      data: {
        accountId: `risk-assigned-${suffix.slice(0, 16)}`, broker: 'Integration Demo Broker', server: `Risk-Demo-${suffix.slice(0, 8)}`,
        login: `risk-${suffix.slice(0, 12)}`, password: 'integration-placeholder', size: 'K10', category: 'PRO', currency: 'USD',
        leverage: 100, accountMode: 'DEMO', status: 'ASSIGNED', monitoringStatus: 'HEALTHY', customerId: customer.id,
        assignedAt: now, lastVerifiedAt: now, lastHeartbeat: now,
      },
      select: { id: true, login: true, server: true },
    });
    assignedAccountId = assignedAccount.id;

    const nextAccount = await prisma.mT5Account.create({
      data: {
        accountId: `risk-next-${suffix.slice(0, 16)}`, broker: 'Integration Demo Broker', server: `Risk-Next-${suffix.slice(0, 8)}`,
        login: `next-${suffix.slice(0, 12)}`, password: 'integration-placeholder', size: 'K10', category: 'PRO', currency: 'USD',
        leverage: 100, accountMode: 'DEMO', status: 'AVAILABLE', monitoringStatus: 'HEALTHY', lastVerifiedAt: now, lastHeartbeat: now,
      },
      select: { id: true, login: true, server: true },
    });
    nextAccountId = nextAccount.id;

    const evaluation = await prisma.evaluation.create({
      data: {
        customerId: customer.id, productId: product.id, orderId: order.id, accountId: assignedAccount.id, status: 'ACTIVE',
        currentStage: 'ONE', phase: 'EVALUATION', startingBalance: '10000.00', currentBalance: '10000.00', highestEquity: '10000.00',
        dailyLossFloor: '9500.00', overallLossFloor: '9000.00', startDate: evaluationStart,
      },
      select: { id: true },
    });
    evaluationId = evaluation.id;
    await prisma.evaluationAllocation.create({
      data: { evaluationId: evaluation.id, accountId: assignedAccount.id, phase: 'EVALUATION', stage: 'ONE', assignedAt: evaluationStart },
    });
    await prisma.accountSnapshot.create({
      data: {
        accountId: nextAccount.id, timestamp: now, agentId, equity: '10000.00', balance: '10000.00', profit: '0.00',
        margin: '0.00', freeMargin: '10000.00', currency: 'USD', leverage: 100, terminalConnected: true,
      },
    });
    await prisma.product.update({ where: { id: product.id }, data: { isPublished: false, publishedAt: null } });

    const monitoringSnapshot = {
      agentId,
      accountId: assignedAccount.id,
      login: assignedAccount.login,
      server: assignedAccount.server,
      currency: 'USD',
      accountMode: 'DEMO',
      terminalConnected: true,
      timestamp: now.toISOString(),
      balance: 10_500,
      equity: 10_500,
      profit: 500,
      margin: 0,
      freeMargin: 10_500,
      leverage: 100,
      positions: [],
      deals: tradingDates.map((occurredAt, index) => ({
        ticket: `risk-trade-${index}-${suffix.slice(0, 8)}`,
        positionTicket: `risk-position-${index}-${suffix.slice(0, 8)}`,
        symbol: 'EURUSD',
        entry: 'OUT',
        type: '0',
        volume: 0.1,
        price: 1.1,
        profit: index === 2 ? 300 : 100,
        commission: 0,
        swap: 0,
        occurredAt: occurredAt.toISOString(),
      })),
    };
    const sendReport = (report: unknown) => ingestPost(new NextRequest('http://127.0.0.1/api/monitoring/ingest', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${process.env.MONITORING_AGENT_API_KEY}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(report),
    }));
    const { positions: _positions, ...historyHeader } = monitoringSnapshot;
    const trade = monitoringSnapshot.deals[0];
    const backlog = Array.from({ length: 5_498 }, (_, index) => ({
      ...trade, ticket: `recovered-${index}`, symbol: '', type: '2', positionTicket: null, volume: 0, profit: 0,
    }));
    const recoveredDeals = [...backlog, ...monitoringSnapshot.deals];
    for (let offset = 0; offset < 5_500; offset += 500) {
      const fragment = { ...historyHeader, historyOnly: true, deals: recoveredDeals.slice(offset, offset + 500) };
      const batchResponse = await sendReport(fragment);
      expect(batchResponse.status).toBe(201);
      expect(await batchResponse.json()).toEqual({ historyOnly: true, dealsReceived: 500 });
      if (offset === 0) {
        expect((await sendReport(fragment)).status).toBe(201);
        expect((await sendReport({ ...fragment, deals: [{ ...trade, ticket: '' }] })).status).toBe(400);
        expect(await prisma.mT5Deal.count({ where: { accountId: assignedAccount.id } })).toBe(500);
      }
    }
    expect(await prisma.mT5Deal.count({ where: { accountId: assignedAccount.id } })).toBe(5_500);
    expect(await prisma.accountSnapshot.count({ where: { accountId: assignedAccount.id } })).toBe(0);
    expect(await prisma.riskCalculation.count({ where: { evaluationId: evaluation.id } })).toBe(0);
    expect(await prisma.mT5Account.findUnique({ where: { id: assignedAccount.id }, select: { lastHeartbeat: true } }))
      .toEqual({ lastHeartbeat: now });
    await prisma.mT5Account.update({ where: { id: nextAccount.id }, data: { status: 'RESERVED' } });
    const response = await sendReport({ ...monitoringSnapshot, deals: recoveredDeals.slice(5_500) });
    expect(await prisma.mT5Deal.count({ where: { accountId: assignedAccount.id } })).toBe(5_501);
    const responseBody = await response.json();

    expect(response.status).toBe(201);
    expect(responseBody).toMatchObject({ accepted: true, riskStatus: 'ADVANCED', dealsProcessed: 1 });
    expect(await prisma.evaluation.findUnique({ where: { id: evaluation.id }, select: { status: true, accountId: true, currentStage: true } }))
      .toMatchObject({ status: 'PENDING', accountId: null, currentStage: 'TWO' });
    await prisma.mT5Account.update({ where: { id: nextAccount.id }, data: { status: 'AVAILABLE' } });
    expect(await reconcilePendingStageAllocations(3)).toEqual(expect.objectContaining({ assigned: 1 }));
    expect(await reconcilePendingStageAllocations(3)).toEqual({ checked: 0, assigned: 0 });

    const persisted = await prisma.evaluation.findUnique({
      where: { id: evaluation.id },
      include: { allocations: { orderBy: { assignedAt: 'asc' } } },
    });
    expect(persisted).toMatchObject({ status: 'PENDING', phase: 'EVALUATION', currentStage: 'TWO', accountId: nextAccount.id });
    expect(persisted?.allocations).toHaveLength(2);
    expect(persisted?.allocations[0]).toMatchObject({ accountId: assignedAccount.id, stage: 'ONE', releasedAt: now });
    expect(await prisma.mT5Account.findUnique({ where: { id: assignedAccount.id }, select: { status: true, monitoringStatus: true } }))
      .toEqual({ status: 'SUSPENDED', monitoringStatus: 'DISABLED' });
    expect(persisted?.allocations[1]).toMatchObject({ accountId: nextAccount.id, stage: 'TWO', releasedAt: null });

    const { getCustomerEvaluationActivity } = await import('@/lib/evaluations/customer-activity');
    const releasedAllocation = persisted!.allocations[0];
    const history = await getCustomerEvaluationActivity(prisma, customer.id, evaluation.id, releasedAllocation.id);
    expect(history?.current).toBe(false);
    expect(history?.snapshot?.id).toBe(responseBody.snapshotId);
    expect(history?.positions).toEqual([]);
    expect(history?.deals).toHaveLength(3);
    expect(history?.realized?.toNumber()).toBe(500);
    expect(await getCustomerEvaluationActivity(prisma, admin.id, evaluation.id, releasedAllocation.id)).toBeNull();

    await prisma.mT5Deal.create({ data: {
      accountId: assignedAccount.id, ticket: `later-owner-${suffix}`, symbol: 'GBPUSD', entry: 'OUT', type: '1',
      volume: '0.1', price: '1.2', profit: '800', occurredAt: new Date(now.getTime() + 1_000),
    } });
    const pastActivity = await getCustomerEvaluationActivity(prisma, customer.id, evaluation.id, releasedAllocation.id);
    expect(pastActivity?.deals).toHaveLength(3);
    expect(pastActivity?.realized?.toNumber()).toBe(500);

    const calculation = await prisma.riskCalculation.findUnique({
      where: { evaluationId_snapshotId: { evaluationId: evaluation.id, snapshotId: responseBody.snapshotId } },
    });
    expect(calculation).toMatchObject({ rulebookVersion: '2026-11-14', status: 'STAGE_PASSED' });
    expect(calculation?.inputs).toMatchObject({ qualifyingDays: 3, startingBalance: 10_000, balance: 10_500, equity: 10_500 });
    expect(calculation?.result).toMatchObject({ kind: 'STAGE_PASSED', nextStage: 'TWO', dailyFloor: 9_690, overallFloor: 9_000 });
    expect(await prisma.auditLog.count({ where: { resourceId: evaluation.id, action: 'ADVANCE_EVALUATION_STAGE' } })).toBe(1);
    expect(emailMocks.queueCustomerEmail).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      eventKey: `evaluation:${evaluation.id}:stage:TWO:ready`,
    }));
    expect(await prisma.notification.findFirst({
      where: { userId: customer.id, eventKey: `evaluation:${evaluation.id}:stage:TWO:ready` },
      select: { type: true },
    })).toEqual({ type: 'EVALUATION_PASSED' });

    const activationBeforeSnapshot = await activateEvaluation({ evaluationId: evaluation.id, adminId: admin.id, action: 'activate' });
    expect(activationBeforeSnapshot).toMatchObject({ success: false, error: 'A current, verified MT5 demo connection is required before activation' });

    const preActivationPosition = await ingestPost(new NextRequest('http://127.0.0.1/api/monitoring/ingest', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${process.env.MONITORING_AGENT_API_KEY}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        agentId, accountId: nextAccount.id, login: nextAccount.login, server: nextAccount.server,
        currency: 'USD', accountMode: 'DEMO', terminalConnected: true,
        timestamp: new Date().toISOString(), balance: 10_000, equity: 10_000, profit: 0,
        margin: 100, freeMargin: 9_900, leverage: 100,
        positions: [{
          ticket: `pre-activation-${suffix.slice(0, 8)}`, symbol: 'EURUSD', side: 'BUY', volume: 0.1,
          openPrice: 1.1, currentPrice: 1.1, stopLoss: null, takeProfit: null,
          profit: 0, swap: 0, commission: null, openedAt: new Date(Date.now() - 10_000).toISOString(),
        }],
        deals: [],
      }),
    }));
    expect(preActivationPosition.status).toBe(201);
    expect(await preActivationPosition.json()).toMatchObject({ accepted: true, autoActivated: false });
    expect(await prisma.evaluation.count({ where: { id: evaluation.id, status: 'PENDING' } })).toBe(1);
    await new Promise((resolve) => setTimeout(resolve, 5));

    const firstAssignedSnapshot = await ingestPost(new NextRequest('http://127.0.0.1/api/monitoring/ingest', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${process.env.MONITORING_AGENT_API_KEY}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        agentId,
        accountId: nextAccount.id,
        login: nextAccount.login,
        server: nextAccount.server,
        currency: 'USD',
        accountMode: 'DEMO',
        terminalConnected: true,
        timestamp: new Date().toISOString(),
        balance: 10_000,
        equity: 10_000,
        profit: 0,
        margin: 0,
        freeMargin: 10_000,
        leverage: 100,
        positions: [],
        deals: [],
      }),
    }));
    expect(firstAssignedSnapshot.status).toBe(201);
    expect(await firstAssignedSnapshot.json()).toMatchObject({ accepted: true, autoActivated: true });
    expect(await prisma.evaluation.findUnique({ where: { id: evaluation.id }, select: { status: true, currentStage: true, accountId: true } }))
      .toMatchObject({ status: 'ACTIVE', currentStage: 'TWO', accountId: nextAccount.id });
    expect(await prisma.notification.findFirst({
      where: { userId: customer.id, eventKey: `evaluation:${evaluation.id}:status:ACTIVE:EVALUATION:TWO` },
      select: { type: true },
    })).toEqual({ type: 'EVALUATION_ACTIVATED' });
    expect(emailMocks.queueCustomerEmail).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      eventKey: `evaluation:${evaluation.id}:status:ACTIVE:EVALUATION:TWO`,
    }));

    const breachTimestamp = new Date();
    const breachReport = {
      ...monitoringSnapshot,
      accountId: nextAccount.id,
      login: nextAccount.login,
      server: nextAccount.server,
      timestamp: breachTimestamp.toISOString(),
      balance: 9_000,
      equity: 9_000,
      profit: -1_000,
      freeMargin: 9_000,
      deals: [],
    };
    const snapshotBeforeBreach = await prisma.accountSnapshot.findFirstOrThrow({
      where: { accountId: nextAccount.id }, orderBy: { timestamp: 'desc' }, select: { id: true },
    });
    const heartbeatBeforeBreach = await prisma.mT5Account.findUniqueOrThrow({ where: { id: nextAccount.id }, select: { lastHeartbeat: true } });
    emailMocks.queueCustomerEmail.mockRejectedValueOnce(new Error('Simulated database outage while queueing the failure notice'));
    const failedIngestion = await sendReport(breachReport);
    expect(failedIngestion.status).toBe(503);
    expect(await prisma.accountSnapshot.findFirst({
      where: { accountId: nextAccount.id }, orderBy: { timestamp: 'desc' }, select: { id: true },
    })).toEqual(snapshotBeforeBreach);
    expect(await prisma.mT5Account.findUnique({ where: { id: nextAccount.id }, select: { lastHeartbeat: true } }))
      .toEqual(heartbeatBeforeBreach);
    expect(await prisma.evaluation.count({ where: { id: evaluation.id, status: 'ACTIVE' } })).toBe(1);
    expect(await prisma.violation.count({ where: { evaluationId: evaluation.id, severity: 'CRITICAL' } })).toBe(0);

    const breachResponse = await sendReport(breachReport);
    const breachBody = await breachResponse.json();

    expect(breachResponse.status).toBe(201);
    expect(breachBody).toMatchObject({ accepted: true, riskStatus: 'FAILED', dealsProcessed: 0 });

    const failedEvaluation = await prisma.evaluation.findUnique({ where: { id: evaluation.id } });
    expect(failedEvaluation).toMatchObject({ status: 'FAILED', accountId: nextAccount.id, completionDate: breachTimestamp });
    expect(await prisma.mT5Account.findUnique({ where: { id: nextAccount.id }, select: { status: true, monitoringStatus: true } }))
      .toEqual({ status: 'SUSPENDED', monitoringStatus: 'DISABLED' });
    expect(emailMocks.queueCustomerEmail.mock.calls.map(([, message]) => ({ to: message.to, subject: message.subject })))
      .toContainEqual({ to: `risk-admin-${suffix}@example.invalid`, subject: 'VORNIX risk breach: revoke MT5 access' });
    const { GET: queueGet } = await import('@/app/api/monitoring/agent/route');
    const queueResponse = await queueGet(new NextRequest(`http://127.0.0.1/api/monitoring/agent/queue?accountId=${nextAccount.id}`, {
      headers: { authorization: `Bearer ${process.env.MONITORING_AGENT_API_KEY}` },
    }));
    expect(queueResponse.status).toBe(200);
    expect(await queueResponse.json()).toMatchObject({ accounts: [] });
    const persistedBreach = await prisma.riskCalculation.findUnique({
      where: { evaluationId_snapshotId: { evaluationId: evaluation.id, snapshotId: breachBody.snapshotId } },
    });
    expect(persistedBreach).toMatchObject({ status: 'BREACHED', result: expect.objectContaining({ kind: 'BREACH' }) });
    expect(await prisma.violation.count({ where: { evaluationId: evaluation.id, severity: 'CRITICAL' } })).toBeGreaterThan(0);
    expect(await prisma.auditLog.count({ where: { resourceId: evaluation.id, action: 'AUTO_FAIL_EVALUATION_RISK_BREACH' } })).toBe(1);
    expect(emailMocks.queueCustomerEmail).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      eventKey: `evaluation:${evaluation.id}:failed:${breachBody.snapshotId}`,
    }));
    const { encode } = await import('next-auth/jwt');
    const token = await encode({ token: { sub: customer.id, role: 'CUSTOMER' }, secret: process.env.NEXTAUTH_SECRET!, maxAge: 3600 });
    const notificationsGet = (await import('@/app/api/customer/notifications/route')).GET;
    const notificationsResponse = await notificationsGet(new NextRequest('http://127.0.0.1/api/customer/notifications', {
      headers: { authorization: `Bearer ${token}` },
    }));
    expect(notificationsResponse.status).toBe(200);
    const notificationsBody = await notificationsResponse.json();
    expect(notificationsBody.notifications.map((item: { type: string }) => item.type)).toEqual(expect.arrayContaining([
      'EVALUATION_PASSED', 'ACCOUNT_ASSIGNED', 'EVALUATION_ACTIVATED', 'EVALUATION_FAILED',
    ]));
    const failureNotice = notificationsBody.notifications.find((item: { type: string }) => item.type === 'EVALUATION_FAILED');
    expect(failureNotice).toMatchObject({ read: false });
    const notificationsPatch = (await import('@/app/api/customer/notifications/route')).PATCH;
    const markReadResponse = await notificationsPatch(new NextRequest('http://127.0.0.1/api/customer/notifications', {
      method: 'PATCH',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ notificationId: failureNotice.id }),
    }));
    expect(markReadResponse.status).toBe(200);
    expect(await prisma.notification.findUnique({ where: { id: failureNotice.id }, select: { read: true } })).toEqual({ read: true });
  });
});
