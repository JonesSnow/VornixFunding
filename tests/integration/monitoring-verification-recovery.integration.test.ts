import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const emailMocks = vi.hoisted(() => ({
  queueCustomerEmail: vi.fn().mockResolvedValue('integration-verification-alert'),
  deliverEmailOutboxMessage: vi.fn().mockResolvedValue('sent'),
}));

vi.mock('@/lib/email/outbox', () => emailMocks);

const enabled = process.env.VORNIX_INTEGRATION_TESTS === 'true';
const suffix = randomUUID();
const agentId = `verification-recovery-${suffix}`;

describe.skipIf(!enabled)('local PostgreSQL MT5 verification recovery', () => {
  let prisma: Awaited<ReturnType<(typeof import('@/lib/prisma'))['getPrisma']>>;
  let ingestPost: typeof import('@/app/api/monitoring/ingest/route')['POST'];
  let adminAccountsPost: typeof import('@/app/api/admin/accounts/route')['POST'];
  let adminId: string | undefined;
  let accountId: string | undefined;

  beforeAll(async () => {
    const { ensureLocalDatabase } = await import('../../scripts/local-postgres.mjs');
    const localDatabaseUrl = ensureLocalDatabase();
    const database = new URL(localDatabaseUrl);
    if (database.hostname !== '127.0.0.1' || database.port !== '55432' || database.pathname !== '/vornix_dev') {
      throw new Error('Verification recovery is restricted to the local VORNIX development database');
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
    if (!prisma) throw new Error('Verification recovery requires the local PostgreSQL DATABASE_URL');
    ingestPost = (await import('@/app/api/monitoring/ingest/route')).POST;
    adminAccountsPost = (await import('@/app/api/admin/accounts/route')).POST;
    await prisma.$connect();
  });

  afterAll(async () => {
    if (!prisma) return;
    if (accountId) {
      await prisma.$transaction(async (tx) => {
        await tx.auditLog.deleteMany({ where: { resourceId: accountId } });
        await tx.accountSnapshot.deleteMany({ where: { accountId } });
        await tx.mT5Deal.deleteMany({ where: { accountId } });
        await tx.mT5Position.deleteMany({ where: { accountId } });
        await tx.monitoringRecord.deleteMany({ where: { accountId } });
        await tx.mT5Account.deleteMany({ where: { id: accountId } });
        await tx.monitoringAgent.deleteMany({ where: { agentId } });
      });
    }
    if (adminId) {
      await prisma.auditLog.deleteMany({ where: { userId: adminId } });
      await prisma.user.deleteMany({ where: { id: adminId } });
    }
    await prisma.$disconnect();
  });

  it('marks failed demo verification unhealthy, lets an admin requeue it, then accepts a fresh valid MT5 report', async () => {
    const now = new Date();
    const admin = await prisma.user.create({
      data: {
        email: `verification-admin-${suffix}@example.invalid`,
        name: 'Verification Recovery QA',
        password: 'integration-only',
        emailVerified: now,
        role: 'ADMIN',
      },
      select: { id: true, email: true },
    });
    adminId = admin.id;

    const account = await prisma.mT5Account.create({
      data: {
        accountId: `MT5-${suffix.slice(0, 24)}`,
        broker: 'Integration Demo Broker',
        server: `Recovery-Demo-${suffix.slice(0, 8)}`,
        login: `recovery-${suffix.slice(0, 12)}`,
        size: 'K5',
        category: 'BEGINNER',
        currency: 'USD',
        leverage: 1000,
        accountMode: 'UNVERIFIED',
        status: 'PENDING_VERIFICATION',
        monitoringStatus: 'DISCONNECTED',
      },
      select: { id: true, login: true, server: true },
    });
    accountId = account.id;

    const { encode } = await import('next-auth/jwt');
    const adminToken = await encode({
      token: { sub: admin.id, role: 'ADMIN' },
      secret: process.env.NEXTAUTH_SECRET!,
      maxAge: 60 * 60,
    });
    const agentHeaders = {
      authorization: `Bearer ${process.env.MONITORING_AGENT_API_KEY}`,
      'content-type': 'application/json',
    };
    const baseSnapshot = {
      agentId,
      accountId: account.id,
      login: account.login,
      server: account.server,
      currency: 'USD',
      accountMode: 'DEMO',
      terminalConnected: true,
      verificationComplete: true,
      profit: 0,
      margin: 0,
      freeMargin: 4950,
      leverage: 1000,
      positions: [],
      deals: [],
    };

    const failedVerification = await ingestPost(new NextRequest('http://127.0.0.1/api/monitoring/ingest', {
      method: 'POST',
      headers: agentHeaders,
      body: JSON.stringify({ ...baseSnapshot, timestamp: new Date().toISOString(), balance: 4950, equity: 4950 }),
    }));
    expect(failedVerification.status).toBe(409);
    expect((await failedVerification.json()).error).toMatch(/balance does not match/i);
    expect(await prisma.mT5Account.findUnique({ where: { id: account.id }, select: { status: true, monitoringStatus: true } }))
      .toEqual({ status: 'UNHEALTHY', monitoringStatus: 'ERROR' });
    expect(emailMocks.queueCustomerEmail).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      to: admin.email,
      subject: 'VORNIX MT5 account verification needs attention',
    }));

    const queued = await adminAccountsPost(new NextRequest('http://127.0.0.1/api/admin/accounts', {
      method: 'POST',
      headers: { authorization: `Bearer ${adminToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'verify', accountId: account.id }),
    }));
    expect(queued.status).toBe(202);
    expect(await queued.json()).toMatchObject({ queued: true, verificationStatus: 'PENDING' });
    expect(await prisma.mT5Account.findUnique({ where: { id: account.id }, select: { status: true, accountMode: true, monitoringStatus: true } }))
      .toEqual({ status: 'PENDING_VERIFICATION', accountMode: 'UNVERIFIED', monitoringStatus: 'STARTING' });

    const recovered = await ingestPost(new NextRequest('http://127.0.0.1/api/monitoring/ingest', {
      method: 'POST',
      headers: agentHeaders,
      body: JSON.stringify({
        ...baseSnapshot,
        timestamp: new Date().toISOString(),
        balance: 5000,
        equity: 5000,
        freeMargin: 5000,
        verificationComplete: true,
      }),
    }));
    expect(recovered.status).toBe(201);
    expect(await recovered.json()).toMatchObject({ accepted: true, verificationStatus: 'VERIFIED' });
    expect(await prisma.mT5Account.findUnique({
      where: { id: account.id },
      select: { status: true, accountMode: true, monitoringStatus: true, verificationNote: true },
    })).toEqual({
      status: 'AVAILABLE',
      accountMode: 'DEMO',
      monitoringStatus: 'DISABLED',
      verificationNote: 'Verified by the local MT5 desktop agent.',
    });
    expect(await prisma.accountSnapshot.count({ where: { accountId: account.id } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { resourceId: account.id, action: 'MARK_MT5_ACCOUNT_UNHEALTHY' } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { resourceId: account.id, action: 'QUEUE_MT5_ACCOUNT_VERIFICATION' } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { resourceId: account.id, action: 'VERIFY_MT5_DEMO_ACCOUNT' } })).toBe(1);
  });
});
