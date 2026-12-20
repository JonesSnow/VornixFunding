import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { AccountSize, AccountStatus, MonitoringStatus, MT5AccountMode, ProductCategory, UserRole } from '@/types';
import { getPrisma, getUserIdFromSession, getUserRoleFromSession } from '@/lib/prisma';
import { encryptCredential, decryptCredential, isCredentialEncryptionConfigured } from '@/lib/monitoring/credentials';
import { getEffectiveMonitoringStatus } from '@/lib/monitoring/freshness';
import { getRulebookCatalogue } from '@/lib/products/rulebook';
import { cancelDeletedCustomerEvaluations } from '@/lib/evaluations/cancellation';

const accountSelect = {
  id: true,
  accountId: true,
  broker: true,
  server: true,
  login: true,
  size: true,
  category: true,
  currency: true,
  leverage: true,
  accountMode: true,
  status: true,
  monitoringStatus: true,
  lastVerifiedAt: true,
  verificationNote: true,
  customerId: true,
  assignedAt: true,
  lastHeartbeat: true,
  createdAt: true,
  updatedAt: true,
} as const;

const allowedSizes: Record<ProductCategory, AccountSize[]> = Object.fromEntries(
  Object.values(ProductCategory).map((category) => [
    category,
    getRulebookCatalogue().filter((product) => product.category === category).map((product) => product.size),
  ]),
) as Record<ProductCategory, AccountSize[]>;

const canRead = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.SUPPORT, UserRole.RISK_ANALYST, UserRole.VIEWER];
const canManage = [UserRole.SUPER_ADMIN, UserRole.ADMIN];

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

async function requireRole(request: NextRequest, roles: UserRole[]) {
  const userId = await getUserIdFromSession(request);
  if (!userId) return { error: jsonError('Authentication required', 401) };
  const role = await getUserRoleFromSession(request);
  if (!role || !roles.includes(role as UserRole)) return { error: jsonError('Access denied', 403) };
  return { userId, role: role as UserRole };
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);

  // Reveal stored credentials only on an explicit admin request. Never include them in inventory lists.
  const revealId = searchParams.get('reveal');
  if (revealId) {
    const auth = await requireRole(request, canManage);
    if ('error' in auth) return auth.error;
    const prisma = getPrisma();
    if (!prisma) return jsonError('Local database unavailable', 503);
    if (!isCredentialEncryptionConfigured()) return jsonError('Local credential encryption is not configured', 503);
    try {
      const account = await prisma.mT5Account.findUnique({ where: { id: revealId }, select: { id: true, password: true } });
      if (!account) return jsonError('Account not found', 404);
      try {
        const history = await prisma.mT5CredentialHistory.findMany({
          where: { accountId: revealId },
          orderBy: [{ replacedAt: 'desc' }, { id: 'desc' }],
          select: { id: true, password: true, replacedAt: true },
        });
        const passwords = {
          password: account.password ? decryptCredential(account.password) : null,
          previousPasswords: history.map((entry) => ({
            id: entry.id,
            password: decryptCredential(entry.password),
            replacedAt: entry.replacedAt,
          })),
        };
        await prisma.auditLog.create({
          data: {
            userId: auth.userId,
            actorType: 'ADMIN',
            action: 'REVEAL_MT5_ACCOUNT_CREDENTIALS',
            resource: 'MT5Account',
            resourceId: revealId,
            details: { previousCount: history.length },
          },
        });
        return NextResponse.json(passwords, { headers: { 'Cache-Control': 'private, no-store, max-age=0', Pragma: 'no-cache' } });
      } catch {
        return jsonError('Stored passwords could not be shown', 500);
      }
    } catch {
      return jsonError('Could not reveal the account password', 503);
    }
  }

  const auth = await requireRole(request, canRead);
  if ('error' in auth) return auth.error;
  const prisma = getPrisma();
  if (!prisma) return jsonError('Local database unavailable', 503);

  const id = searchParams.get('id');
  const status = searchParams.get('status');
  const category = searchParams.get('category');
  const size = searchParams.get('size');
  const search = searchParams.get('search')?.trim().slice(0, 100);

  try {
    if (id) {
      const account = await prisma.mT5Account.findUnique({
        where: { id },
        select: {
          ...accountSelect,
          accountSnapshots: { orderBy: { timestamp: 'desc' }, take: 1, select: { timestamp: true } },
          evaluations: {
            include: { product: { select: { name: true, size: true } }, customer: { select: { email: true, name: true } } },
            orderBy: { createdAt: 'desc' },
          },
        },
      });
      if (!account) return jsonError('Account not found', 404);
      const { evaluations, accountSnapshots, ...safeAccount } = account;
      const lastSnapshotAt = accountSnapshots[0]?.timestamp ?? null;
      return NextResponse.json({
        account: {
          ...safeAccount,
          lastHeartbeat: lastSnapshotAt ?? safeAccount.lastHeartbeat,
          monitoringStatus: safeAccount.status === AccountStatus.AVAILABLE
            ? MonitoringStatus.DISABLED
            : getEffectiveMonitoringStatus(safeAccount.monitoringStatus, lastSnapshotAt),
        },
        assignmentHistory: evaluations.map((evaluation) => ({
          evaluationId: evaluation.id,
          traderName: evaluation.customer.name,
          traderEmail: evaluation.customer.email,
          productName: evaluation.product.name,
          productSize: evaluation.product.size,
          status: evaluation.status,
          assignedAt: evaluation.startDate,
          completedAt: evaluation.completionDate,
        })),
      });
    }

    const where: Record<string, unknown> = {};
    if (status && Object.values(AccountStatus).includes(status as AccountStatus)) where.status = status;
    if (category && Object.values(ProductCategory).includes(category as ProductCategory)) where.category = category;
    if (size && Object.values(AccountSize).includes(size as AccountSize)) where.size = size;
    if (search) where.OR = [
      { login: { contains: search, mode: 'insensitive' } },
      { accountId: { contains: search, mode: 'insensitive' } },
      { broker: { contains: search, mode: 'insensitive' } },
      { server: { contains: search, mode: 'insensitive' } },
    ];

    const accounts = await prisma.mT5Account.findMany({
      where,
      select: {
        ...accountSelect,
        accountSnapshots: { orderBy: { timestamp: 'desc' }, take: 1, select: { timestamp: true } },
        evaluations: { where: { status: { notIn: ['FAILED', 'COMPLETED', 'CANCELLED'] } }, select: { id: true, status: true, customerId: true, customer: { select: { email: true } } } },
      },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    });
    return NextResponse.json({ canRevealCredentials: canManage.includes(auth.role), accounts: accounts.map(({ accountSnapshots, evaluations, ...account }) => {
      const lastSnapshotAt = accountSnapshots[0]?.timestamp ?? null;
      return {
        ...account,
        inventoryBlockedByEvaluation: evaluations.length > 0,
        inventoryRecoverableDeletedOwner: evaluations.length > 0 && evaluations.every((evaluation) =>
          ['PENDING', 'ACTIVE', 'SUSPENDED'].includes(evaluation.status) &&
          /^deleted\+[^@]+@privacy\.invalid$/.test(evaluation.customer.email) &&
          (!account.customerId || account.customerId === evaluation.customerId)),
        lastHeartbeat: lastSnapshotAt ?? account.lastHeartbeat,
        monitoringStatus: account.status === AccountStatus.AVAILABLE
          ? MonitoringStatus.DISABLED
          : getEffectiveMonitoringStatus(account.monitoringStatus, lastSnapshotAt),
      };
    }) });
  } catch {
    return jsonError('Could not load MT5 inventory', 503);
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireRole(request, canManage);
  if ('error' in auth) return auth.error;
  const prisma = getPrisma();
  if (!prisma) return jsonError('Local database unavailable', 503);

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return jsonError('Request body must be valid JSON', 400);
  }

  if (body.action === 'verify') {
    if (typeof body.accountId !== 'string' || !body.accountId.trim()) return jsonError('Account ID is required', 400);
    const id = body.accountId.trim();
    try {
      await prisma.$transaction(async (tx) => {
        const account = await tx.mT5Account.findUnique({ where: { id }, select: {
          id: true, status: true, customerId: true, resetConfirmedAt: true, password: true,
          evaluations: { where: { status: { notIn: ['FAILED', 'COMPLETED', 'CANCELLED'] } }, take: 1, select: { id: true } },
        } });
        if (!account) throw new Error('ACCOUNT_NOT_FOUND');
        if (account.customerId || account.evaluations.length) throw new Error('EVALUATION_REVIEW_REQUIRED');
        if (![AccountStatus.PENDING_VERIFICATION, AccountStatus.UNHEALTHY].includes(account.status as AccountStatus)) {
          throw new Error('ACCOUNT_NOT_VERIFIABLE');
        }
        if (account.resetConfirmedAt && !account.password) throw new Error('RESET_PASSWORD_REQUIRED');
        await tx.mT5Account.update({
          where: { id: account.id },
          data: {
            status: AccountStatus.PENDING_VERIFICATION,
            accountMode: MT5AccountMode.UNVERIFIED,
            monitoringStatus: MonitoringStatus.STARTING,
            verificationNote: 'Queued for verification by the local MT5 desktop agent.',
          },
        });
        await tx.auditLog.create({
          data: {
            userId: auth.userId,
            actorType: 'ADMIN',
            action: 'QUEUE_MT5_ACCOUNT_VERIFICATION',
            resource: 'MT5Account',
            resourceId: account.id,
            details: { result: 'QUEUED', previousStatus: account.status },
          },
        });
      }, { isolationLevel: 'Serializable' });
      return NextResponse.json({ queued: true, verificationStatus: 'PENDING' }, { status: 202 });
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      if (code === 'ACCOUNT_NOT_FOUND') return jsonError('Account not found', 404);
      if (code === 'EVALUATION_REVIEW_REQUIRED') return jsonError('This account is linked to a trader or open evaluation. Review it before requesting a stock health check', 409);
      if (code === 'ACCOUNT_NOT_VERIFIABLE') return jsonError('Only pending or unhealthy accounts can be queued for verification', 409);
      if (code === 'RESET_PASSWORD_REQUIRED') return jsonError('Enter the MT5 password before starting a health check', 409);
      return jsonError('Could not queue this account for MT5 verification', 500);
    }
  }

  if (body.action === 'close-deleted-owner') {
    if (typeof body.accountId !== 'string' || !body.accountId.trim() || body.confirmed !== true) {
      return jsonError('Confirm the deleted customer account before closing its evaluations', 400);
    }
    const id = body.accountId.trim();
    try {
      const result = await prisma.$transaction(async (tx) => {
        const account = await tx.mT5Account.findUnique({
          where: { id },
          select: {
            id: true, customerId: true,
            evaluations: {
              where: { status: { notIn: ['FAILED', 'COMPLETED', 'CANCELLED'] } },
              select: { id: true, status: true, customerId: true, customer: { select: { email: true } } },
            },
          },
        });
        if (!account) throw new Error('ACCOUNT_NOT_FOUND');
        if (!account.evaluations.length || account.evaluations.some((evaluation) =>
          !['PENDING', 'ACTIVE', 'SUSPENDED'].includes(evaluation.status) ||
          !/^deleted\+[^@]+@privacy\.invalid$/.test(evaluation.customer.email) ||
          (account.customerId && account.customerId !== evaluation.customerId))) {
          throw new Error('DELETED_OWNER_REVIEW_REQUIRED');
        }
        const timestamp = new Date();
        const evaluationIds: string[] = [];
        for (const customerId of new Set(account.evaluations.map((evaluation) => evaluation.customerId))) {
          const cancelled = await cancelDeletedCustomerEvaluations(tx, customerId, timestamp, id);
          evaluationIds.push(...cancelled.evaluationIds);
        }
        await tx.auditLog.create({ data: {
          userId: auth.userId, actorType: 'ADMIN', action: 'CLOSE_DELETED_CUSTOMER_EVALUATIONS',
          resource: 'MT5Account', resourceId: id,
          details: { evaluationIds, nextStep: 'RESET_AND_VERIFY_MT5_ACCOUNT' },
        } });
        return { evaluationIds };
      }, { isolationLevel: 'Serializable' });
      return NextResponse.json({ closedEvaluationIds: result.evaluationIds });
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      if (code === 'ACCOUNT_NOT_FOUND') return jsonError('Account not found', 404);
      if (code === 'DELETED_OWNER_REVIEW_REQUIRED' || code === 'EVALUATION_CHANGED') {
        return jsonError('Only evaluations belonging to a deleted customer can be closed here. Refresh and review this account.', 409);
      }
      return jsonError('Could not close the deleted customer’s evaluations', 500);
    }
  }

  if (body.action === 'release') {
    if (typeof body.accountId !== 'string' || !body.accountId.trim() || (body.confirmed !== true && body.resetConfirmed !== true)) {
      return jsonError('Confirm the MT5 login, password and balance are correct before releasing it', 400);
    }
    const id = body.accountId.trim();
    try {
      const result = await prisma.$transaction(async (tx) => {
        const current = await tx.mT5Account.findUnique({
          where: { id },
          select: { id: true, status: true, customerId: true },
        });
        if (!current) throw new Error('ACCOUNT_NOT_FOUND');
        if (!current.customerId || ![
          AccountStatus.ASSIGNED,
          AccountStatus.SUSPENDED,
          AccountStatus.UNHEALTHY,
        ].includes(current.status as AccountStatus)) {
          throw new Error('ACCOUNT_NOT_RELEASABLE');
        }
        const evaluations = await tx.evaluation.findMany({
          where: { accountId: id },
          select: { id: true, status: true },
        });
        const allocations = await tx.evaluationAllocation.findMany({ where: { accountId: id }, select: { evaluationId: true, releasedAt: true } });
        const terminalIds = evaluations.filter((evaluation) => ['COMPLETED', 'FAILED', 'CANCELLED'].includes(evaluation.status)).map((evaluation) => evaluation.id);
        if ((!evaluations.length && !allocations.length) || evaluations.length !== terminalIds.length ||
            allocations.some((allocation) => !allocation.releasedAt && !terminalIds.includes(allocation.evaluationId))) {
          throw new Error('EVALUATION_REVIEW_REQUIRED');
        }
        const resetConfirmedAt = new Date();
        await tx.evaluationAllocation.updateMany({ where: { accountId: id, releasedAt: null }, data: { releasedAt: resetConfirmedAt } });
        await tx.order.updateMany({
          where: { reservedAccountId: id, status: 'FULFILLED', evaluation: { allocations: { some: { accountId: id } } } },
          data: { reservedAccountId: null },
        });
        const account = await tx.mT5Account.update({
          where: { id },
          data: {
            status: AccountStatus.PENDING_VERIFICATION,
            customerId: null,
            assignedAt: null,
            resetConfirmedAt,
            lastHeartbeat: resetConfirmedAt,
            accountMode: MT5AccountMode.UNVERIFIED,
            lastVerifiedAt: null,
            monitoringStatus: MonitoringStatus.STARTING,
            verificationNote: 'Reset confirmed. The local MT5 agent will check the saved login, password, server and balance before this account returns to stock.',
          },
          select: accountSelect,
        });
        await tx.auditLog.create({
          data: {
            userId: auth.userId,
            actorType: 'ADMIN',
            action: 'RELEASE_MT5_ACCOUNT_FOR_REUSE',
            resource: 'MT5Account',
            resourceId: id,
            details: {
              balanceConfirmed: true,
              priorCustomerId: current.customerId,
              evaluationIds: [...new Set([...terminalIds, ...allocations.map((allocation) => allocation.evaluationId)])],
              nextStatus: AccountStatus.PENDING_VERIFICATION,
            },
          },
        });
        return account;
      }, { isolationLevel: 'Serializable' });
      return NextResponse.json({ account: result, verificationStatus: 'PENDING' }, { status: 202 });
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      if (code === 'ACCOUNT_NOT_FOUND') return jsonError('Account not found', 404);
      if (code === 'ACCOUNT_NOT_RELEASABLE') return jsonError('Only an assigned, suspended, or unhealthy account can be released', 409);
      if (code === 'EVALUATION_REVIEW_REQUIRED') return jsonError('End or review every associated evaluation before reassigning this account', 409);
      return jsonError('Could not release this account for re-verification', 500);
    }
  }

  if (body.action === 'delete') {
    if (typeof body.accountId !== 'string' || !body.accountId.trim() || body.confirmed !== true) {
      return jsonError('Confirm the account before deleting it', 400);
    }
    const id = body.accountId.trim();
    try {
      const result = await prisma.$transaction(async (tx) => {
        const account = await tx.mT5Account.findUnique({
          where: { id },
          select: {
            id: true, accountId: true, login: true, server: true, status: true, customerId: true,
            evaluations: { select: { id: true } },
            reservedOrder: { select: { id: true } },
            allocations: { select: { id: true } },
            credentialHistory: { select: { id: true } },
            monitoringRecords: { select: { id: true } },
            accountSnapshots: { select: { id: true } },
            positions: { select: { id: true } },
            deals: { select: { id: true } },
          },
        });
        if (!account) throw new Error('ACCOUNT_NOT_FOUND');
        if (account.customerId) throw new Error('ACCOUNT_ASSIGNED');
        if ([AccountStatus.ASSIGNED, AccountStatus.RESERVED].includes(account.status as AccountStatus)) {
          throw new Error('ACCOUNT_ASSIGNED_OR_RESERVED');
        }
        if (account.evaluations.length > 0) throw new Error('ACCOUNT_HAS_EVALUATIONS');
        if (account.reservedOrder) throw new Error('ACCOUNT_HAS_RESERVED_ORDER');
        if (account.allocations.length > 0) throw new Error('ACCOUNT_HAS_ALLOCATIONS');
        if (account.credentialHistory.length > 0) throw new Error('ACCOUNT_HAS_CREDENTIAL_HISTORY');
        if (account.monitoringRecords.length > 0) throw new Error('ACCOUNT_HAS_MONITORING_RECORDS');
        if (account.accountSnapshots.length > 0) throw new Error('ACCOUNT_HAS_SNAPSHOTS');
        if (account.positions.length > 0) throw new Error('ACCOUNT_HAS_POSITIONS');
        if (account.deals.length > 0) throw new Error('ACCOUNT_HAS_DEALS');
        await tx.mT5Account.delete({ where: { id } });
        await tx.auditLog.create({
          data: {
            userId: auth.userId,
            actorType: 'ADMIN',
            action: 'DELETE_MT5_ACCOUNT',
            resource: 'MT5Account',
            resourceId: id,
            details: { accountId: account.accountId, login: account.login, server: account.server },
          },
        });
        return { accountId: account.accountId, login: account.login, server: account.server };
      }, { isolationLevel: 'Serializable' });
      return NextResponse.json({ deleted: true, account: result });
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      if (code === 'ACCOUNT_NOT_FOUND') return jsonError('Account not found', 404);
      if (code === 'ACCOUNT_ASSIGNED') return jsonError('This account belongs to a trader. Use Retire or review the evaluation first.', 409);
      if (code === 'ACCOUNT_ASSIGNED_OR_RESERVED') return jsonError('This account is assigned or reserved and cannot be deleted.', 409);
      if (code === 'ACCOUNT_HAS_EVALUATIONS') return jsonError('This account has linked evaluations. Review them before removal.', 409);
      if (code === 'ACCOUNT_HAS_RESERVED_ORDER') return jsonError('This account has a reserved order. Clear it before removal.', 409);
      if (code === 'ACCOUNT_HAS_ALLOCATIONS') return jsonError('This account has evaluation allocations. Review them before removal.', 409);
      if (code === 'ACCOUNT_HAS_CREDENTIAL_HISTORY') return jsonError('This account has saved credential history. Review before removal.', 409);
      if (code === 'ACCOUNT_HAS_MONITORING_RECORDS') return jsonError('This account has monitoring records. Review before removal.', 409);
      if (code === 'ACCOUNT_HAS_SNAPSHOTS') return jsonError('This account has monitoring snapshots. Review before removal.', 409);
      if (code === 'ACCOUNT_HAS_POSITIONS') return jsonError('This account has MT5 positions. Review before removal.', 409);
      if (code === 'ACCOUNT_HAS_DEALS') return jsonError('This account has MT5 deals. Review before removal.', 409);
      if (error && typeof error === 'object' && 'code' in error && error.code === 'P2025') {
        return jsonError('Account not found or was already deleted', 404);
      }
      return jsonError('Could not delete this account', 500);
    }
  }

  if (body.action !== 'create') return jsonError('Unknown inventory action', 400);

  if (body.accountId !== undefined && typeof body.accountId !== 'string') {
    return jsonError('Inventory reference must be text', 400);
  }
  const providedAccountId = typeof body.accountId === 'string' ? body.accountId.trim() : '';
  const accountId = providedAccountId || `MT5-${randomUUID()}`;
  const broker = typeof body.broker === 'string' ? body.broker.trim() : '';
  const server = typeof body.server === 'string' ? body.server.trim() : '';
  const login = typeof body.login === 'string' ? body.login.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const currency = typeof body.currency === 'string' ? body.currency.trim().toUpperCase() : '';
  const size = body.size as AccountSize;
  const category = body.category as ProductCategory;
  const leverage = body.leverage === '' || body.leverage == null ? null : Number(body.leverage);

  if (accountId.length > 80 || !broker || broker.length > 100 || !server || server.length > 160 || !login || login.length > 64) {
    return jsonError('Enter a broker, server and MT5 login within the allowed lengths', 400);
  }
  if (!password || password.length > 256) return jsonError('Enter an MT5 demo password under 256 characters', 400);
  if (!/^[A-Z]{3}$/.test(currency)) return jsonError('Enter a three-letter account currency', 400);
  if (!Object.values(AccountSize).includes(size) || !Object.values(ProductCategory).includes(category) || !allowedSizes[category]?.includes(size)) {
    return jsonError('This account size is not supported for the selected category', 400);
  }
  if (leverage !== null && (!Number.isInteger(leverage) || leverage < 1 || leverage > 10000)) {
    return jsonError('Leverage must be a whole number between 1 and 10000', 400);
  }
  if (!isCredentialEncryptionConfigured()) return jsonError('Local credential encryption is not configured', 503);

  try {
    const duplicate = await prisma.mT5Account.findFirst({
      where: { OR: [{ accountId }, { login, server }] },
      select: { id: true },
    });
    if (duplicate) return jsonError('An account with this internal ID or MT5 login and server already exists', 409);

    const encryptedPassword = encryptCredential(password);
    const created = await prisma.$transaction(async (tx) => {
      const account = await tx.mT5Account.create({
        data: {
          accountId,
          broker,
          server,
          login,
          password: encryptedPassword,
          size,
          category,
          currency,
          leverage,
          status: AccountStatus.PENDING_VERIFICATION,
          accountMode: MT5AccountMode.UNVERIFIED,
          monitoringStatus: MonitoringStatus.DISCONNECTED,
        },
        select: accountSelect,
      });
      await tx.auditLog.create({
        data: {
          userId: auth.userId,
          actorType: 'ADMIN',
          action: 'CREATE_MT5_ACCOUNT',
          resource: 'MT5Account',
          resourceId: account.id,
          details: { accountId, broker, server, login, size, category, currency, leverage },
        },
      });
      return account;
    });
    return NextResponse.json({ account: created, verificationStatus: 'PENDING' }, { status: 201 });
  } catch {
    return jsonError('Could not save this account. Check that its ID and login/server pair are unique.', 409);
  }
}

export async function PATCH(request: NextRequest) {
  const auth = await requireRole(request, canManage);
  if ('error' in auth) return auth.error;
  const prisma = getPrisma();
  if (!prisma) return jsonError('Local database unavailable', 503);

  let body: { action?: unknown; accountId?: unknown; status?: unknown; broker?: unknown; server?: unknown; category?: unknown; size?: unknown; currency?: unknown; leverage?: unknown; password?: unknown };
  try {
    body = await request.json();
  } catch {
    return jsonError('Request body must be valid JSON', 400);
  }
  if (typeof body.accountId !== 'string' || !body.accountId ||
      (body.action !== 'edit' && (typeof body.status !== 'string' || !Object.values(AccountStatus).includes(body.status as AccountStatus)))) {
    return jsonError('Provide a valid account and status', 400);
  }
  if (body.action === 'edit') {
    const id = body.accountId.trim();
    const broker = typeof body.broker === 'string' ? body.broker.trim() : '';
    const server = typeof body.server === 'string' ? body.server.trim() : '';
    const currency = typeof body.currency === 'string' ? body.currency.trim().toUpperCase() : '';
    const category = body.category as ProductCategory;
    const size = body.size as AccountSize;
    const leverage = body.leverage === '' || body.leverage == null ? null : Number(body.leverage);
    const replacementPassword = typeof body.password === 'string' && body.password.length > 0 ? body.password : null;
    if (body.password !== undefined && typeof body.password !== 'string') return jsonError('Replacement password must be text', 400);
    if (replacementPassword && replacementPassword.length > 256) return jsonError('Replacement password must be under 256 characters', 400);
    if (replacementPassword && !isCredentialEncryptionConfigured()) return jsonError('Local credential encryption is not configured', 503);
    const encryptedReplacementPassword = replacementPassword ? encryptCredential(replacementPassword) : undefined;

    if (!broker || broker.length > 100 || !server || server.length > 160 ||
        !/^[A-Z]{3}$/.test(currency) || !Object.values(ProductCategory).includes(category) ||
        !Object.values(AccountSize).includes(size) || !allowedSizes[category]?.includes(size) ||
        (leverage !== null && (!Number.isInteger(leverage) || leverage < 1 || leverage > 10000))) {
      return jsonError('Provide valid broker, server, category, account size, currency and leverage details', 400);
    }

    try {
      const result = await prisma.$transaction(async (tx) => {
        const current = await tx.mT5Account.findUnique({
          where: { id },
          select: {
            id: true, accountId: true, status: true, customerId: true, resetConfirmedAt: true, password: true, broker: true,
            server: true, category: true, size: true, currency: true, leverage: true,
            evaluations: { where: { status: { notIn: ['FAILED', 'COMPLETED', 'CANCELLED'] } }, take: 1, select: { id: true } },
          },
        });
        if (!current) throw new Error('ACCOUNT_NOT_FOUND');
        if (current.evaluations?.length) throw new Error('EVALUATION_REVIEW_REQUIRED');
        const assignedFailedAccount = Boolean(current.customerId && current.status === AccountStatus.UNHEALTHY);
        if ((!assignedFailedAccount && current.customerId) || ![
          AccountStatus.PENDING_VERIFICATION,
          AccountStatus.AVAILABLE,
          AccountStatus.UNHEALTHY,
        ].includes(current.status as AccountStatus)) {
          throw new Error('ACCOUNT_NOT_EDITABLE');
        }
        if (assignedFailedAccount && (broker !== current.broker || server !== current.server || category !== current.category ||
            size !== current.size || currency !== current.currency || leverage !== current.leverage)) {
          throw new Error('ASSIGNED_ACCOUNT_METADATA_LOCKED');
        }
        if (current.resetConfirmedAt && !current.password && !encryptedReplacementPassword) {
          throw new Error('RESET_PASSWORD_REQUIRED');
        }

        if (encryptedReplacementPassword && current.password) {
          await tx.mT5CredentialHistory.create({
            data: { accountId: id, password: current.password },
          });
        }

        const account = await tx.mT5Account.update({
          where: { id },
          data: {
            broker, server, category, size, currency, leverage,
            ...(encryptedReplacementPassword ? { password: encryptedReplacementPassword } : {}),
            status: assignedFailedAccount ? AccountStatus.UNHEALTHY : AccountStatus.PENDING_VERIFICATION,
            ...(assignedFailedAccount ? {} : { accountMode: MT5AccountMode.UNVERIFIED }),
            lastVerifiedAt: null,
            monitoringStatus: assignedFailedAccount ? MonitoringStatus.DISABLED : MonitoringStatus.STARTING,
            verificationNote: assignedFailedAccount
              ? 'Replacement password saved. Reset the account balance, then choose Reassign & verify.'
              : 'Inventory details changed. The local MT5 agent will verify this account.',
          },
          select: accountSelect,
        });
        await tx.auditLog.create({
          data: {
            userId: auth.userId,
            actorType: 'ADMIN',
            action: 'UPDATE_MT5_ACCOUNT_METADATA',
            resource: 'MT5Account',
            resourceId: id,
            details: {
              from: {
                broker: current.broker, server: current.server, category: current.category,
                size: current.size, currency: current.currency, leverage: current.leverage,
                status: current.status,
              },
              to: { broker, server, category, size, currency, leverage, status: assignedFailedAccount ? AccountStatus.UNHEALTHY : AccountStatus.PENDING_VERIFICATION },
              credentialReplaced: Boolean(encryptedReplacementPassword),
            },
          },
        });
        return account;
      }, { isolationLevel: 'Serializable' });
      return NextResponse.json({ account: result });
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      if (code === 'ACCOUNT_NOT_FOUND') return jsonError('Account not found', 404);
      if (code === 'EVALUATION_REVIEW_REQUIRED') return jsonError('Review the linked evaluation before editing this account', 409);
      if (code === 'ACCOUNT_NOT_EDITABLE') return jsonError('Assigned or unavailable accounts cannot have their metadata edited', 409);
      if (code === 'ASSIGNED_ACCOUNT_METADATA_LOCKED') return jsonError('An assigned failed account can only have its MT5 password changed. Release it before changing other details.', 409);
      if (code === 'RESET_PASSWORD_REQUIRED') return jsonError('Enter the MT5 password before saving this account', 409);
      if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
        return jsonError('These account details conflict with an existing MT5 login and server', 409);
      }
      return jsonError('Could not update this account', 500);
    }
  }

  const requested = body.status as AccountStatus;
  if ([AccountStatus.AVAILABLE, AccountStatus.ASSIGNED, AccountStatus.RESERVED].includes(requested)) {
    return jsonError('Only verified MT5 monitoring and the allocation flow can set this status', 409);
  }

  const transitions: Record<AccountStatus, AccountStatus[]> = {
    [AccountStatus.PENDING_VERIFICATION]: [AccountStatus.SUSPENDED, AccountStatus.RETIRED],
    [AccountStatus.AVAILABLE]: [AccountStatus.PENDING_VERIFICATION, AccountStatus.SUSPENDED, AccountStatus.RETIRED],
    [AccountStatus.RESERVED]: [AccountStatus.PENDING_VERIFICATION, AccountStatus.SUSPENDED],
    [AccountStatus.ASSIGNED]: [],
    [AccountStatus.UNHEALTHY]: [AccountStatus.PENDING_VERIFICATION, AccountStatus.SUSPENDED, AccountStatus.RETIRED],
    [AccountStatus.SUSPENDED]: [AccountStatus.PENDING_VERIFICATION, AccountStatus.RETIRED],
    [AccountStatus.RETIRED]: [],
  };

  try {
    const result = await prisma.$transaction(async (tx) => {
      const current = await tx.mT5Account.findUnique({ where: { id: body.accountId as string }, select: { id: true, status: true, customerId: true, evaluations: { where: { status: { notIn: ['FAILED', 'COMPLETED', 'CANCELLED'] } }, take: 1, select: { id: true } } } });
      if (!current) throw new Error('ACCOUNT_NOT_FOUND');
      if (current.customerId) throw new Error('ACCOUNT_ASSIGNED');
      if (current.evaluations?.length) throw new Error('EVALUATION_REVIEW_REQUIRED');
      if (!transitions[current.status].includes(requested)) throw new Error('ACCOUNT_STATUS_TRANSITION_INVALID');
      const account = await tx.mT5Account.update({
        where: { id: current.id },
        data: {
          status: requested,
          ...(requested === AccountStatus.PENDING_VERIFICATION ? {
            accountMode: MT5AccountMode.UNVERIFIED,
            lastVerifiedAt: null,
            monitoringStatus: MonitoringStatus.DISCONNECTED,
            verificationNote: null,
          } : {}),
        },
        select: accountSelect,
      });
      await tx.auditLog.create({
        data: {
          userId: auth.userId,
          actorType: 'ADMIN',
          action: 'UPDATE_MT5_ACCOUNT_STATUS',
          resource: 'MT5Account',
          resourceId: current.id,
          details: { from: current.status, to: requested },
        },
      });
      return account;
    }, { isolationLevel: 'Serializable' });
    return NextResponse.json({ account: result });
  } catch (error) {
    const code = error instanceof Error ? error.message : '';
    if (code === 'ACCOUNT_NOT_FOUND') return jsonError('Account not found', 404);
    if (code === 'ACCOUNT_ASSIGNED') return jsonError('This account belongs to a trader. Review the evaluation before changing inventory status', 409);
    if (code === 'EVALUATION_REVIEW_REQUIRED') return jsonError('Review the linked evaluation before changing inventory status', 409);
    if (code === 'ACCOUNT_STATUS_TRANSITION_INVALID' || (error && typeof error === 'object' && 'code' in error && error.code === 'P2034')) {
      return jsonError('Account status changed or cannot make this transition; reload inventory and try again', 409);
    }
    return jsonError('Could not update this account', 500);
  }
}
