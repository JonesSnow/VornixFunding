import { NextRequest, NextResponse } from 'next/server';
import { getPrisma } from '@/lib/prisma';
import { decryptCredential, isCredentialEncryptionConfigured } from '@/lib/monitoring/credentials';
import { isAuthorizedMonitoringAgent, isMonitoringAgentKeyConfigured } from '@/lib/monitoring/agent-auth';
import { AccountStatus, MonitoringStatus } from '@/types';
import { deliverEmailOutboxMessage } from '@/lib/email/outbox';
import { queueAdminMt5VerificationAlert, type Mt5VerificationFailure } from '@/lib/monitoring/verification-alerts';
import { idleStockRecheckWhere, monitoringQueueWhere } from '@/lib/monitoring/agent-queue';

function authorize(request: NextRequest) {
  if (!isMonitoringAgentKeyConfigured()) {
    return NextResponse.json({ error: 'Local monitoring authentication is not configured' }, { status: 503 });
  }
  if (!isAuthorizedMonitoringAgent(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  return null;
}

export async function POST(request: NextRequest) {
  const authError = authorize(request);
  if (authError) return authError;
  const prisma = getPrisma();
  if (!prisma) return NextResponse.json({ error: 'Local database unavailable' }, { status: 503 });

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON' }, { status: 400 });
  }

  const agentId = typeof body.agentId === 'string' ? body.agentId.trim() : '';
  const version = typeof body.version === 'string' ? body.version.trim() : '';
  const acceptedStatuses = [MonitoringStatus.HEALTHY, MonitoringStatus.ERROR, MonitoringStatus.RECONNECTING, MonitoringStatus.SYNCHRONIZING];
  const status = typeof body.status === 'string' && acceptedStatuses.includes(body.status as MonitoringStatus)
    ? body.status as MonitoringStatus
    : null;
  const accountsMonitored = Number(body.accountsMonitored ?? 0);
  const errorCount = Number(body.errorCount ?? 0);
  const accountErrors = Array.isArray(body.accountErrors) ? body.accountErrors : [];
  const errorCodes = ['TERMINAL_LOGIN_FAILED', 'TERMINAL_IPC_TIMEOUT', 'ACCOUNT_IDENTITY_MISMATCH', 'TERMINAL_DISCONNECTED', 'SYNC_FAILED'];

  if (!/^[a-zA-Z0-9._-]{1,128}$/.test(agentId) || !version || version.length > 40 || !status ||
      !Number.isInteger(accountsMonitored) || accountsMonitored < 0 || accountsMonitored > 1000 ||
      !Number.isInteger(errorCount) || errorCount < 0 || errorCount > 10000 || accountErrors.length > 100 ||
      accountErrors.some((item) => !item || typeof item !== 'object' ||
        !/^[a-zA-Z0-9_-]{1,80}$/.test(String((item as Record<string, unknown>).accountId ?? '')) ||
        !errorCodes.includes(String((item as Record<string, unknown>).code ?? '')))) {
    return NextResponse.json({ error: 'Invalid agent heartbeat fields' }, { status: 400 });
  }

  try {
    const emailIds = await prisma.$transaction(async (tx) => {
      await tx.monitoringAgent.upsert({
        where: { agentId },
        create: {
          agentId,
          version,
          status,
          lastHeartbeat: new Date(),
          accountsMonitored,
          errorCount,
          lastError: errorCount > 0 ? 'The agent reported one or more account errors.' : null,
        },
        update: {
          version,
          status,
          lastHeartbeat: new Date(),
          accountsMonitored,
          errorCount,
          lastError: errorCount > 0 ? 'The agent reported one or more account errors.' : null,
        },
      });
      const queuedEmailIds: string[] = [];
      const seenAccountIds = new Set<string>();
      for (const item of accountErrors as Array<{ accountId: string; code: string }>) {
        if (seenAccountIds.has(item.accountId)) continue;
        seenAccountIds.add(item.accountId);
        const note = item.code === 'TERMINAL_IPC_TIMEOUT'
          ? 'The MT5 desktop did not respond over its local IPC connection. Confirm it is connected to the registered demo account, then retry.'
          : item.code === 'ACCOUNT_IDENTITY_MISMATCH'
          ? 'MT5 login or server did not match the registered inventory record.'
          : item.code === 'TERMINAL_DISCONNECTED'
            ? 'The local MT5 terminal is disconnected.'
            : item.code === 'TERMINAL_LOGIN_FAILED'
              ? 'The local MT5 terminal could not verify this account.'
              : 'The local MT5 agent could not complete a sync.';
        const current = await tx.mT5Account.findUnique({
          where: { id: item.accountId },
          select: { id: true, login: true, status: true, monitoringStatus: true, verificationNote: true, size: true, category: true, updatedAt: true },
        });
        if (!current || ![AccountStatus.PENDING_VERIFICATION, AccountStatus.AVAILABLE, AccountStatus.RESERVED, AccountStatus.ASSIGNED].includes(current.status as AccountStatus)) continue;

        const permanentFailure = item.code === 'TERMINAL_LOGIN_FAILED' || item.code === 'ACCOUNT_IDENTITY_MISMATCH';
        const stockFailure = current.status === AccountStatus.AVAILABLE;
        // An assigned account stays in the rotation even when its login fails.
        const statusChanged = current.status !== AccountStatus.ASSIGNED && (permanentFailure || stockFailure);
        if (item.code === 'SYNC_FAILED' && current.monitoringStatus === MonitoringStatus.ERROR &&
            current.verificationNote && current.verificationNote !== note) continue;
        const failureStateChanged = statusChanged || current.monitoringStatus !== MonitoringStatus.ERROR || current.verificationNote !== note;
        if (!failureStateChanged) continue;

        const data = {
          ...(statusChanged ? { status: AccountStatus.UNHEALTHY } : {}),
          monitoringStatus: MonitoringStatus.ERROR,
          verificationNote: note,
        };
        const updated = await tx.mT5Account.updateMany({
          where: { id: current.id, status: current.status, updatedAt: current.updatedAt },
          data,
        });
        if (updated.count !== 1) continue;

        await tx.auditLog.create({
          data: {
            actorType: 'SERVICE',
            action: statusChanged ? 'MARK_MT5_ACCOUNT_UNHEALTHY' : 'RECORD_MT5_ACCOUNT_MONITORING_ERROR',
            resource: 'MT5Account',
            resourceId: current.id,
            details: { code: item.code, reason: note, previousStatus: current.status },
          },
        });

        const failure: Mt5VerificationFailure = item.code === 'TERMINAL_LOGIN_FAILED'
          ? 'LOGIN_FAILED'
          : item.code === 'ACCOUNT_IDENTITY_MISMATCH'
            ? 'IDENTITY_MISMATCH'
            : item.code === 'TERMINAL_IPC_TIMEOUT'
              ? 'TERMINAL_IPC_TIMEOUT'
              : item.code === 'TERMINAL_DISCONNECTED'
                ? 'TERMINAL_DISCONNECTED'
                : 'SYNC_FAILED';
        const attemptKey = current.updatedAt instanceof Date ? current.updatedAt.toISOString() : String(current.updatedAt);
        queuedEmailIds.push(...await queueAdminMt5VerificationAlert(tx, {
          eventKey: `mt5-verification:${current.id}:${attemptKey}:${item.code}`,
          login: current.login,
          size: current.size,
          category: current.category,
          failure,
          assigned: current.status === AccountStatus.ASSIGNED,
        }));
      }
      return queuedEmailIds;
    });
    for (const emailId of emailIds) {
      try { await deliverEmailOutboxMessage(emailId); } catch { /* The outbox retries failed delivery. */ }
    }
    return NextResponse.json({ success: true, nextPollSeconds: 30 });
  } catch {
    return NextResponse.json({ error: 'Could not record agent heartbeat' }, { status: 503 });
  }
}

export async function GET(request: NextRequest) {
  const authError = authorize(request);
  if (authError) return authError;
  const prisma = getPrisma();
  if (!prisma) return NextResponse.json({ error: 'Local database unavailable' }, { status: 503 });
  if (!isCredentialEncryptionConfigured()) {
    return NextResponse.json({ error: 'Local credential decryption is not configured' }, { status: 503 });
  }

  try {
    const accountId = request.nextUrl.searchParams.get('accountId');
    if (accountId !== null && (!accountId.trim() || accountId.length > 80)) {
      return NextResponse.json({ error: 'Invalid monitoring account ID' }, { status: 400 });
    }
    const select = {
      id: true, accountId: true, broker: true, server: true, login: true, password: true,
      size: true, category: true, currency: true, leverage: true, status: true,
      accountMode: true, lastHeartbeat: true, resetConfirmedAt: true,
      accountSnapshots: { orderBy: { timestamp: 'desc' as const }, take: 1, select: { timestamp: true } },
    };
    const orderBy = [{ updatedAt: 'asc' as const }, { createdAt: 'asc' as const }];
    const accounts = await prisma.mT5Account.findMany({
      where: {
        ...(accountId ? { id: accountId } : {}),
        ...(accountId ? { OR: [monitoringQueueWhere(), idleStockRecheckWhere()] } : monitoringQueueWhere()),
      },
      select,
      // Every verification or sync attempt updates `updatedAt`. Prioritizing
      // the least recently attempted account rotates failed/stale work too;
      // ordering only by the last successful heartbeat can starve it forever.
      orderBy,
      take: accountId ? 1 : 45,
    });
    const idleAccounts = accountId ? [] : await prisma.mT5Account.findMany({
      where: idleStockRecheckWhere(),
      select,
      orderBy: [{ lastVerifiedAt: 'asc' }, { updatedAt: 'asc' }],
      take: 5,
    });

    const queue = [];
    for (const account of [...accounts, ...idleAccounts]) {
      if (!account.password) continue;
      try {
        const lastSnapshot = account.accountSnapshots?.[0]?.timestamp ?? null;
        const historyCursor = account.resetConfirmedAt && (!lastSnapshot || lastSnapshot < account.resetConfirmedAt)
          ? account.resetConfirmedAt : lastSnapshot;
        queue.push({
          id: account.id,
          accountId: account.accountId,
          broker: account.broker,
          server: account.server,
          login: account.login,
          password: decryptCredential(account.password),
          size: account.size,
          category: account.category,
          currency: account.currency,
          leverage: account.leverage,
          status: account.status,
          accountMode: account.accountMode,
          lastHeartbeat: account.lastHeartbeat,
          historyCursor,
        });
      } catch {
        await prisma.mT5Account.update({
          where: { id: account.id },
          data: {
            status: account.status === AccountStatus.AVAILABLE ? AccountStatus.UNHEALTHY : account.status,
            monitoringStatus: MonitoringStatus.ERROR,
            verificationNote: 'Stored credential could not be decrypted. Re-enter the demo account password.',
          },
        });
      }
    }

    return NextResponse.json({ accounts: queue, polledAt: new Date().toISOString() });
  } catch {
    return NextResponse.json({ error: 'Could not load the local monitoring queue' }, { status: 503 });
  }
}
