import { getPrisma } from '@/lib/prisma';
import { NotificationType, type Prisma } from '@prisma/client';
import { AccountSize, AccountSizeLabel, AccountSizeValue, AccountStatus, MT5AccountMode, MonitoringStatus, ProductCategory } from '@/types';
import { queueCustomerEmail, deliverEmailOutboxMessage } from '@/lib/email/outbox';
import { decryptCredential } from '@/lib/monitoring/credentials';
import { mt5AccessAction, mt5AccessInstructions } from '@/lib/email/mt5-access';
import { queueCustomerNotification } from '@/lib/notifications/queue';
import { hasMatchingStartingBalance } from '@/lib/accounts/sale-eligibility';
import { getActivationBlockCode } from '@/lib/evaluations/activation-readiness';
import { SETTLED_PAYMENT_PROVIDERS } from '@/lib/payments/sale-availability';
import { closeDemoAssignment } from '@/lib/monitoring/assignment-release';

export interface CreateEvaluationInput {
  customerId: string;
  productId: string;
  discountCode?: unknown;
}

export interface CreateEvaluationResult {
  success: boolean;
  orderId?: string;
  allocationStatus?: 'ASSIGNED' | 'WAITING_FOR_ACCOUNT';
  emailDelivery?: 'sent' | 'pending' | 'skipped';
  pricing?: {
    currency: string;
    baseAmount: number;
    discountAmount: number;
    finalAmount: number;
    code?: string;
    paymentStatus: 'UNPAID';
  };
  evaluation?: {
    id: string;
    status: string;
    customerId: string;
    productId: string;
    startingBalance: number;
    currentBalance: number;
    highestEquity: number;
    dailyLossFloor: number;
    overallLossFloor: number;
    currentStage: string;
    phase: string;
    orderId?: string;
    accountId?: string;
  };
  error?: string;
}

export interface ActivateEvaluationInput {
  evaluationId: string;
  adminId: string | null;
  action: 'activate' | 'suspend' | 'complete';
  notes?: string;
}

export interface AssignAccountInput {
  evaluationId: string;
  adminId?: string;
  accountId: string;
}

export interface EvaluationWithAccount {
  id: string;
  status: string;
  customerId: string;
  productId: string;
  accountId?: string;
  startingBalance: number;
  currentBalance: number;
  highestEquity: number;
  dailyLossFloor: number;
  overallLossFloor: number;
  currentStage: string;
  phase: string;
  product: {
    id: string;
    name: string;
    category: ProductCategory;
    size: AccountSize;
    currency: string;
    price: number;
    stages: Array<{ id: string; name: string; stage: string; target: number; dailyLoss: number; overallLoss: number; overallLossType: string; tradingDays: number }>;
  };
  account?: {
    id: string;
    accountId: string;
    broker: string;
    server: string;
    login: string;
    size: AccountSize;
    category: ProductCategory;
    currency: string;
    status: string;
    monitoringStatus: string;
    lastHeartbeat: Date | null;
  };
  createdAt: Date;
  updatedAt: Date;
}

export function calculateRiskFloors(
  accountSize: AccountSize,
  dailyLossPercent: number,
  overallLossPercent: number,
): { dailyFloor: number; overallFloor: number } {
  const sizeValue = AccountSizeValue[accountSize];
  return {
    dailyFloor: sizeValue * (1 - dailyLossPercent / 100),
    overallFloor: sizeValue * (1 - overallLossPercent / 100),
  };
}

const evaluationInclude = {
  product: { include: { stages: { orderBy: { stage: 'asc' as const } } } },
  account: { select: {
    id: true, accountId: true, broker: true, server: true, login: true, size: true,
    category: true, currency: true, accountMode: true, status: true, monitoringStatus: true, lastHeartbeat: true, assignedAt: true, resetConfirmedAt: true,
  } },
} satisfies Prisma.EvaluationInclude;

type EvaluationRecord = Prisma.EvaluationGetPayload<{ include: typeof evaluationInclude }>;

async function hasConfirmedPaidOrder(
  tx: Prisma.TransactionClient,
  evaluation: { orderId?: string | null; customerId: string; productId: string },
): Promise<boolean> {
  if (!evaluation.orderId) return false;
  const order = await tx.order.findFirst({
    where: {
      id: evaluation.orderId,
      customerId: evaluation.customerId,
      productId: evaluation.productId,
      status: 'FULFILLED',
      payments: { some: { provider: { in: SETTLED_PAYMENT_PROVIDERS }, status: 'COMPLETED' } },
    },
    select: { id: true },
  });
  return Boolean(order);
}

function serializeEvaluation(evaluation: EvaluationRecord): EvaluationWithAccount {
  return {
    id: evaluation.id,
    status: evaluation.status,
    customerId: evaluation.customerId,
    productId: evaluation.productId,
    accountId: evaluation.accountId ?? undefined,
    startingBalance: Number(evaluation.startingBalance),
    currentBalance: Number(evaluation.currentBalance),
    highestEquity: Number(evaluation.highestEquity),
    dailyLossFloor: Number(evaluation.dailyLossFloor),
    overallLossFloor: Number(evaluation.overallLossFloor),
    currentStage: evaluation.currentStage,
    phase: evaluation.phase,
    product: {
      id: evaluation.product.id,
      name: evaluation.product.name,
      category: evaluation.product.category as ProductCategory,
      size: evaluation.product.size as AccountSize,
      currency: evaluation.product.currency,
      price: Number(evaluation.product.price),
      stages: evaluation.product.stages.map((stage) => ({
        id: stage.id,
        name: stage.name,
        stage: stage.stage,
        target: Number(stage.target),
        dailyLoss: Number(stage.dailyLoss),
        overallLoss: Number(stage.overallLoss),
        overallLossType: stage.overallLossType,
        tradingDays: stage.tradingDays,
      })),
    },
    account: evaluation.account ? {
      id: evaluation.account.id,
      accountId: evaluation.account.accountId ?? '',
      broker: evaluation.account.broker,
      server: evaluation.account.server,
      login: evaluation.account.login,
      size: evaluation.account.size as AccountSize,
      category: evaluation.account.category as ProductCategory,
      currency: evaluation.account.currency,
      status: evaluation.account.status,
      monitoringStatus: evaluation.account.monitoringStatus,
      lastHeartbeat: evaluation.account.lastHeartbeat,
    } : undefined,
    createdAt: evaluation.createdAt,
    updatedAt: evaluation.updatedAt,
  };
}

async function queueEvaluationStatusEmail(
  tx: Prisma.TransactionClient,
  input: { evaluationId: string; customerId: string; status: 'ACTIVE' | 'SUSPENDED' | 'COMPLETED'; phase?: 'EVALUATION' | 'FUNDED'; stage?: string },
): Promise<string | null> {
  const customer = await tx.user.findUnique({ where: { id: input.customerId }, select: { name: true, email: true } });
  if (!customer) return null;
  const copy = input.status === 'ACTIVE'
    ? input.phase === 'FUNDED'
      ? { subject: 'Your VORNIX Direct-Funded account is active', title: 'Your trading account is active', paragraphs: ['Your assigned account is active in the Direct-Funded programme. It uses simulated funds, not live capital.', mt5AccessInstructions] }
      : { subject: 'Your VORNIX evaluation is active', title: 'Your evaluation is active', paragraphs: ['Your assigned trading account is ready for the evaluation. It uses simulated funds, not live capital.', mt5AccessInstructions] }
    : input.status === 'SUSPENDED'
      ? { subject: 'Your VORNIX evaluation is paused for review', title: 'Your evaluation is paused', paragraphs: ['An administrator paused your evaluation for review. This is not a rule breach or a failed evaluation. Account monitoring has stopped during the review.', 'Sign in to review the status and contact Support if you need help.'] }
      : { subject: 'Your VORNIX evaluation was completed', title: 'Your evaluation was completed', paragraphs: ['Your evaluation was marked complete after review.', 'This status update is not a payment or reward transfer confirmation. Sign in to review your account records.'] };
  // One evaluation can activate again after it advances to another stage.
  const eventKey = `evaluation:${input.evaluationId}:status:${input.status}`
    + (input.status === 'ACTIVE' ? `:${input.phase}:${input.stage}` : '');
  const emailId = await queueCustomerEmail(tx, {
    to: customer.email,
    name: customer.name,
    eventKey,
    ...copy,
    action: input.status === 'ACTIVE' ? mt5AccessAction(input.evaluationId, true) : undefined,
  });
  await queueCustomerNotification(tx, {
    userId: input.customerId,
    eventKey,
    type: input.status === 'ACTIVE' ? NotificationType.EVALUATION_ACTIVATED
      : input.status === 'SUSPENDED' ? NotificationType.EVALUATION_SUSPENDED : NotificationType.EVALUATION_PASSED,
    title: copy.title,
    content: copy.paragraphs[0],
  });
  return emailId;
}

export async function createEvaluation(_input: CreateEvaluationInput): Promise<CreateEvaluationResult> {
  void _input;
  return { success: false, error: 'A confirmed checkout is required before an evaluation can be created or an account can be assigned' };
}
export async function activateEvaluation(input: ActivateEvaluationInput): Promise<{ success: boolean; evaluation?: EvaluationWithAccount; error?: string }> {
  const prisma = getPrisma();
  if (!prisma) return { success: false, error: 'Local database unavailable' };
  try {
    const transactionResult = await prisma.$transaction(async (tx) => {
      const evaluation = await tx.evaluation.findUnique({ where: { id: input.evaluationId }, include: evaluationInclude });
      if (!evaluation) throw new Error('EVALUATION_NOT_FOUND');

      if (input.action === 'activate') {
        if (evaluation.status !== 'PENDING' || !evaluation.account) throw new Error('EVALUATION_NOT_READY');
        const paidOrderConfirmed = await hasConfirmedPaidOrder(tx, evaluation);
        const latestSnapshot = await tx.accountSnapshot.findFirst({
          where: { accountId: evaluation.account.id },
          orderBy: { timestamp: 'desc' },
          select: { timestamp: true, balance: true, equity: true, terminalConnected: true },
        });
        const blockCode = getActivationBlockCode({
          paidOrderConfirmed,
          size: evaluation.product.size as AccountSize,
          account: evaluation.account,
          snapshot: latestSnapshot,
        });
        if (blockCode) throw new Error(blockCode);
        const result = await tx.evaluation.update({
          where: { id: evaluation.id },
          data: { status: 'ACTIVE', startDate: new Date() },
          include: evaluationInclude,
        });
        await tx.auditLog.create({ data: { userId: input.adminId, actorType: input.adminId ? 'ADMIN' : 'SERVICE', action: input.adminId ? 'ACTIVATE_EVALUATION' : 'AUTO_ACTIVATE_EVALUATION', resource: 'Evaluation', resourceId: evaluation.id, details: { accountId: evaluation.account.id, phase: evaluation.phase } } });
        return { evaluation: result, emailId: await queueEvaluationStatusEmail(tx, { evaluationId: evaluation.id, customerId: evaluation.customerId, status: 'ACTIVE', phase: evaluation.phase, stage: evaluation.currentStage }), adminEmailIds: [] as string[] };
      }

      if (!input.adminId) throw new Error('ADMIN_REQUIRED');
      if (input.action === 'suspend') {
        if (evaluation.status !== 'ACTIVE' || !evaluation.account) throw new Error('INVALID_EVALUATION_TRANSITION');
        const stoppedAt = new Date();
        const adminEmailIds = await closeDemoAssignment(tx, {
          evaluationId: evaluation.id, accountId: evaluation.account.id, timestamp: stoppedAt, reason: 'ADMIN_SUSPENSION',
        });
        const result = await tx.evaluation.update({ where: { id: evaluation.id }, data: { status: 'SUSPENDED' }, include: evaluationInclude });
        await tx.auditLog.create({ data: { userId: input.adminId, actorType: 'ADMIN', action: 'SUSPEND_EVALUATION', resource: 'Evaluation', resourceId: evaluation.id, details: { note: (input.notes ?? '').slice(0, 500) } } });
        return { evaluation: result, emailId: await queueEvaluationStatusEmail(tx, { evaluationId: evaluation.id, customerId: evaluation.customerId, status: 'SUSPENDED' }), adminEmailIds };
      }

      if (evaluation.status !== 'PASSED') throw new Error('REVIEW_REQUIRED');
      const result = await tx.evaluation.update({ where: { id: evaluation.id }, data: { status: 'COMPLETED', completionDate: new Date() }, include: evaluationInclude });
      await tx.auditLog.create({ data: { userId: input.adminId, actorType: 'ADMIN', action: 'COMPLETE_EVALUATION', resource: 'Evaluation', resourceId: evaluation.id, details: {} } });
      return { evaluation: result, emailId: await queueEvaluationStatusEmail(tx, { evaluationId: evaluation.id, customerId: evaluation.customerId, status: 'COMPLETED' }), adminEmailIds: [] as string[] };
    }, { isolationLevel: 'Serializable' });
    if (transactionResult.emailId) {
      try { await deliverEmailOutboxMessage(transactionResult.emailId); }
      catch { console.error('[VORNIX] Evaluation email delivery deferred; the outbox worker will retry.'); }
    }
    for (const emailId of transactionResult.adminEmailIds) {
      try { await deliverEmailOutboxMessage(emailId); }
      catch { console.error('[VORNIX] Account reset alert deferred; the outbox worker will retry.'); }
    }
    return { success: true, evaluation: serializeEvaluation(transactionResult.evaluation) };
  } catch (error) {
    const code = error instanceof Error ? error.message : '';
    const messages: Record<string, string> = {
      EVALUATION_NOT_FOUND: 'Evaluation not found',
      EVALUATION_NOT_READY: 'Assign a demo account before activating this evaluation',
      PURCHASE_NOT_CONFIRMED: 'A confirmed purchase or complimentary order is required before account allocation or activation',
      ACCOUNT_NOT_VERIFIED: 'A current, verified MT5 demo connection is required before activation',
      ACCOUNT_BALANCE_MISMATCH: 'The latest MT5 balance must match the account size before it can be used',
      ACCOUNT_PASSWORD_UNAVAILABLE: 'The saved account password cannot be opened. Replace it in Admin → Accounts before assigning this account.',
      ACCOUNT_EQUITY_MISMATCH: 'The assigned demo account equity changed before activation. Review the account in Admin → Accounts.',
      INVALID_EVALUATION_TRANSITION: 'This evaluation cannot be suspended from its current status',
      REVIEW_REQUIRED: 'Only an evaluation marked passed after review can be completed',
      ADMIN_REQUIRED: 'An administrator is required for this action',
    };
    return { success: false, error: messages[code] ?? 'Could not update evaluation status' };
  }
}

export async function autoActivateReadyEvaluationForAccount(accountId: string): Promise<boolean> {
  const prisma = getPrisma();
  if (!prisma) return false;
  try {
    const evaluation = await prisma.evaluation.findFirst({
      where: {
        accountId, status: 'PENDING',
        order: { is: { status: 'FULFILLED', payments: { some: { provider: { in: SETTLED_PAYMENT_PROVIDERS }, status: 'COMPLETED' } } } },
      },
      select: { id: true },
    });
    if (!evaluation) return false;
    return (await activateEvaluation({ evaluationId: evaluation.id, adminId: null, action: 'activate' })).success;
  } catch {
    return false;
  }
}

export async function assignAccountToEvaluation(input: AssignAccountInput): Promise<{ success: boolean; evaluation?: EvaluationWithAccount; error?: string }> {
  const prisma = getPrisma();
  if (!prisma) return { success: false, error: 'Local database unavailable' };

  try {
    const transactionResult = await prisma.$transaction(async (tx) => {
      const evaluation = await tx.evaluation.findUnique({
        where: { id: input.evaluationId },
        include: { product: { include: { stages: true } }, customer: { select: { name: true, email: true } } },
      });
      if (!evaluation) throw new Error('EVALUATION_NOT_FOUND');
      if (evaluation.status !== 'PENDING' || evaluation.accountId) throw new Error('EVALUATION_NOT_PENDING');
      if (!(await hasConfirmedPaidOrder(tx, evaluation))) throw new Error('PURCHASE_NOT_CONFIRMED');
      const stage = evaluation.product.stages.find((item) => item.stage === evaluation.currentStage);
      const phase = evaluation.phase === 'FUNDED' || evaluation.product.category === ProductCategory.DIRECT_FUNDED
        ? 'FUNDED'
        : 'EVALUATION';
      if (!stage && phase !== 'FUNDED') throw new Error('PRODUCT_RULES_UNAVAILABLE');

      const account = await tx.mT5Account.findUnique({ where: { id: input.accountId } });
      if (!account) throw new Error('ACCOUNT_NOT_FOUND');
      if (account.status !== AccountStatus.AVAILABLE || account.accountMode !== MT5AccountMode.DEMO ||
          account.category !== evaluation.product.category || account.size !== evaluation.product.size ||
          account.currency !== evaluation.product.currency) {
        throw new Error('ACCOUNT_INCOMPATIBLE');
      }

      const latestSnapshot = await tx.accountSnapshot.findFirst({
        where: { accountId: account.id },
        orderBy: { timestamp: 'desc' },
        select: { timestamp: true, balance: true },
      });
      if (!account.lastVerifiedAt || !latestSnapshot ||
          (account.resetConfirmedAt && (latestSnapshot.timestamp < account.resetConfirmedAt || account.lastVerifiedAt < account.resetConfirmedAt))) {
        throw new Error('ACCOUNT_NOT_VERIFIED');
      }
      if (account.resetConfirmedAt && await tx.evaluationAllocation.findUnique({
        where: { evaluationId_accountId: { evaluationId: evaluation.id, accountId: account.id } }, select: { id: true },
      })) throw new Error('ACCOUNT_ALREADY_USED_FOR_EVALUATION');
      if (!hasMatchingStartingBalance(latestSnapshot?.balance, account.size as AccountSize)) {
        throw new Error('ACCOUNT_BALANCE_MISMATCH');
      }
      const reserved = await tx.mT5Account.updateMany({
        where: {
          id: account.id,
          status: AccountStatus.AVAILABLE,
          customerId: null,
          evaluations: { none: { status: { notIn: ['FAILED', 'COMPLETED', 'CANCELLED'] } } },
          accountMode: MT5AccountMode.DEMO,
          lastVerifiedAt: { not: null },
          category: evaluation.product.category,
          size: evaluation.product.size,
          currency: evaluation.product.currency,
        },
        data: {
          status: AccountStatus.ASSIGNED,
          customerId: evaluation.customerId,
          assignedAt: new Date(),
          monitoringStatus: MonitoringStatus.STARTING,
        },
      });
      if (reserved.count !== 1) throw new Error('ACCOUNT_TAKEN');

      const startingBalance = AccountSizeValue[evaluation.product.size];
      const floors = calculateRiskFloors(
        evaluation.product.size as AccountSize,
        Number(stage?.dailyLoss ?? evaluation.product.dailyDrawdown),
        Number(stage?.overallLoss ?? evaluation.product.maxLoss),
      );
      const result = await tx.evaluation.update({
        where: { id: evaluation.id },
        data: {
          accountId: account.id,
          startingBalance: String(startingBalance),
          currentBalance: String(startingBalance),
          highestEquity: String(startingBalance),
          dailyLossFloor: String(floors.dailyFloor),
          overallLossFloor: String(floors.overallFloor),
        },
        include: evaluationInclude,
      });
      await tx.evaluationAllocation.create({
        data: {
          evaluationId: evaluation.id,
          accountId: account.id,
          phase,
          stage: phase === 'FUNDED' ? null : evaluation.currentStage,
        },
      });
      await tx.auditLog.create({
        data: {
          userId: input.adminId ?? null,
          actorType: input.adminId ? 'ADMIN' : 'SERVICE',
          action: input.adminId ? 'ASSIGN_MT5_ACCOUNT' : 'AUTO_ASSIGN_MT5_ACCOUNT',
          resource: 'Evaluation',
          resourceId: evaluation.id,
          details: { accountId: account.id, phase, stage: phase === 'FUNDED' ? null : evaluation.currentStage },
        },
      });
       let plainPassword: string | null = null;
       if (account.password) {
         try { plainPassword = decryptCredential(account.password); }
         catch { plainPassword = null; }
       }
       if (!plainPassword) throw new Error('ACCOUNT_PASSWORD_UNAVAILABLE');
       const emailId = await queueCustomerEmail(tx, {
         to: evaluation.customer.email,
         name: evaluation.customer.name,
         eventKey: `evaluation:${evaluation.id}:account-assigned:${account.id}`,
         subject: phase === 'FUNDED' ? 'Your VORNIX Direct-Funded account was assigned' : 'A trading account was assigned to your VORNIX evaluation',
         title: 'Your trading account was assigned',
         action: mt5AccessAction(evaluation.id, false),
         paragraphs: [
           `Broker: ${account.broker}. Server: ${account.server}.`,
           `MT5 login: ${account.login}. Master password: ${plainPassword}.`,
           `Account size: ${AccountSizeLabel[evaluation.product.size as AccountSize]} ${evaluation.product.currency}. This trading account uses simulated funds, not live capital.`,
           'Use these details in MetaTrader 5. VORNIX will email you again when the account monitoring and activation checks are complete.',
           mt5AccessInstructions,
         ],
       });
      await queueCustomerNotification(tx, {
        userId: evaluation.customerId,
        eventKey: `evaluation:${evaluation.id}:account-assigned:${account.id}`,
        type: NotificationType.ACCOUNT_ASSIGNED,
        title: 'Next trading account assigned',
        content: `A ${evaluation.product.size} trading account is assigned for your ${phase === 'FUNDED' ? 'Direct-Funded programme' : 'next evaluation stage'}. Monitoring starts now; activation follows a fresh account check.`,
      });
      return { evaluation: result, emailId };
    }, { isolationLevel: 'Serializable' });
    try { await deliverEmailOutboxMessage(transactionResult.emailId); }
    catch { console.error('[VORNIX] Allocation email delivery deferred; the outbox worker will retry.'); }
    return { success: true, evaluation: serializeEvaluation(transactionResult.evaluation) };
  } catch (error) {
    const code = error instanceof Error ? error.message : '';
    const messages: Record<string, string> = {
      EVALUATION_NOT_FOUND: 'Evaluation not found',
      EVALUATION_NOT_PENDING: 'Only a pending, unallocated evaluation can receive an account',
      PURCHASE_NOT_CONFIRMED: 'A confirmed purchase or complimentary order is required before account allocation or activation',
      PRODUCT_RULES_UNAVAILABLE: 'The programme has no current stage rules',
      ACCOUNT_NOT_FOUND: 'Account not found',
      ACCOUNT_INCOMPATIBLE: 'The account must be verified, available, demo-only, and match the programme category, size and currency',
      ACCOUNT_NOT_VERIFIED: 'This account needs its initial MT5 verification before it can be assigned',
      ACCOUNT_BALANCE_MISMATCH: 'The latest MT5 balance must match the account size before it can be used',
      ACCOUNT_PASSWORD_UNAVAILABLE: 'The saved account password cannot be opened. Replace it in Admin → Accounts before assigning this account.',
      ACCOUNT_ALREADY_USED_FOR_EVALUATION: 'This evaluation already used that account in an earlier stage. Choose a different demo account.',
      ACCOUNT_TAKEN: 'This account was allocated by another operation. Refresh inventory and try again.',
    };
    return { success: false, error: messages[code] ?? 'Could not allocate the MT5 demo account' };
  }
}

export async function allocateOldestPendingEvaluationForAccount(
  accountId: string,
): Promise<{ assigned: boolean; evaluationId?: string }> {
  const prisma = getPrisma();
  if (!prisma) return { assigned: false };

  try {
    const account = await prisma.mT5Account.findUnique({
      where: { id: accountId },
      select: {
        id: true,
        status: true,
        accountMode: true,
        monitoringStatus: true,
        lastVerifiedAt: true,
        category: true,
        size: true,
        currency: true,
      },
    });
    if (!account || account.status !== AccountStatus.AVAILABLE || account.accountMode !== MT5AccountMode.DEMO ||
        !account.lastVerifiedAt || !['DISABLED', 'HEALTHY'].includes(account.monitoringStatus)) return { assigned: false };

    const pendingEvaluations = await prisma.evaluation.findMany({
      where: {
        status: 'PENDING',
        accountId: null,
        order: { is: { status: 'FULFILLED', payments: { some: { provider: { in: SETTLED_PAYMENT_PROVIDERS }, status: 'COMPLETED' } } } },
        product: {
          category: account.category,
          size: account.size,
          currency: account.currency,
        },
      },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
      take: 100,
    });

    for (const evaluation of pendingEvaluations) {
      const result = await assignAccountToEvaluation({
        evaluationId: evaluation.id,
        accountId: account.id,
      });
      if (result.success) return { assigned: true, evaluationId: evaluation.id };
      if (result.error === 'This account needs its initial MT5 verification before it can be assigned' ||
          result.error === 'The latest MT5 balance must match the account size before it can be used' ||
          result.error === 'The demo account has trading activity or an open position. Review the account in Admin → Accounts.' ||
          result.error === 'The account must be verified, available, demo-only, and match the programme category, size and currency' ||
          result.error === 'This account was allocated by another operation. Refresh inventory and try again.') {
        return { assigned: false };
      }
    }
    return { assigned: false };
  } catch {
    return { assigned: false };
  }
}

export async function allocateAnyCompatibleAccountForEvaluation(
  evaluationId: string,
): Promise<{ assigned: boolean; accountId?: string }> {
  const prisma = getPrisma();
  if (!prisma) return { assigned: false };

  try {
    const evaluation = await prisma.evaluation.findUnique({
      where: { id: evaluationId },
      select: {
        id: true,
        status: true,
        accountId: true,
        product: { select: { category: true, size: true, currency: true } },
      },
    });
    if (!evaluation || evaluation.status !== 'PENDING' || evaluation.accountId) {
      return { assigned: false };
    }
    const accounts = await prisma.mT5Account.findMany({
      where: {
        status: AccountStatus.AVAILABLE,
        customerId: null,
        evaluations: { none: { status: { notIn: ['FAILED', 'COMPLETED', 'CANCELLED'] } } },
        accountMode: MT5AccountMode.DEMO,
        lastVerifiedAt: { not: null },
        category: evaluation.product.category,
        size: evaluation.product.size,
        currency: evaluation.product.currency,
      },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
      take: 100,
    });
    for (const account of accounts) {
      const result = await assignAccountToEvaluation({ evaluationId, accountId: account.id });
      if (result.success) return { assigned: true, accountId: account.id };
    }
    return { assigned: false };
  } catch {
    return { assigned: false };
  }
}

export async function reconcilePendingStageAllocations(requestedLimit = 3): Promise<{ checked: number; assigned: number }> {
  const prisma = getPrisma();
  if (!prisma) return { checked: 0, assigned: 0 };
  const where = {
    status: 'PENDING' as const,
    accountId: null,
    allocations: { some: {} },
    order: { is: { status: 'FULFILLED' as const, payments: { some: { provider: { in: SETTLED_PAYMENT_PROVIDERS }, status: 'COMPLETED' as const } } } },
  };
  const total = await prisma.evaluation.count({ where });
  if (!total) return { checked: 0, assigned: 0 };
  const size = Math.min(Math.max(1, Math.trunc(requestedLimit)), 10, total);
  const cursor = globalThis as typeof globalThis & { __vornixStageAllocationOffset?: number };
  const offset = (cursor.__vornixStageAllocationOffset ?? 0) % total;
  const selection = { where, orderBy: [{ createdAt: 'asc' as const }, { id: 'asc' as const }], select: { id: true } };
  const first = await prisma.evaluation.findMany({ ...selection, skip: offset, take: size });
  const pending = first.length === size ? first : [
    ...first, ...await prisma.evaluation.findMany({ ...selection, take: size - first.length }),
  ];
  cursor.__vornixStageAllocationOffset = (offset + pending.length) % total;
  let assigned = 0;
  for (const evaluation of pending) {
    if ((await allocateAnyCompatibleAccountForEvaluation(evaluation.id)).assigned) assigned += 1;
  }
  return { checked: pending.length, assigned };
}

export async function getEvaluationById(id: string): Promise<EvaluationWithAccount | null> {
  const prisma = getPrisma();
  if (!prisma) return null;
  try {
    const evaluation = await prisma.evaluation.findUnique({ where: { id }, include: evaluationInclude });
    return evaluation ? serializeEvaluation(evaluation) : null;
  } catch {
    return null;
  }
}
