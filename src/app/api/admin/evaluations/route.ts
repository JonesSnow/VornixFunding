import { NextRequest, NextResponse } from 'next/server';
import { getPrisma, getUserIdFromSession, getUserRoleFromSession } from '@/lib/prisma';
import { activateEvaluation } from '@/lib/evaluations/activation';
import { activationBlockMessages, getActivationBlockCode } from '@/lib/evaluations/activation-readiness';
import { AccountSize, EvaluationStatus, UserRole } from '@/types';
import { getEffectiveMonitoringStatus } from '@/lib/monitoring/freshness';
import { SETTLED_PAYMENT_PROVIDERS } from '@/lib/payments/sale-availability';

async function requireAdmin(request: NextRequest) {
  const userId = await getUserIdFromSession(request);
  if (!userId) return { response: NextResponse.json({ error: 'Authentication required' }, { status: 401 }) };
  const role = await getUserRoleFromSession(request);
  if (role !== UserRole.ADMIN && role !== UserRole.SUPER_ADMIN) {
    return { response: NextResponse.json({ error: 'Administrator access required' }, { status: 403 }) };
  }
  return { userId };
}

export async function GET(request: NextRequest) {
  const access = await requireAdmin(request);
  if (access.response) return access.response;
  const prisma = getPrisma();
  if (!prisma) return NextResponse.json({ error: 'Local database unavailable' }, { status: 503 });

  const status = request.nextUrl.searchParams.get('status');
  if (status && !Object.values(EvaluationStatus).includes(status as EvaluationStatus)) {
    return NextResponse.json({ error: 'Invalid evaluation status' }, { status: 400 });
  }

  try {
    const evaluations = await prisma.evaluation.findMany({
      where: status ? { status: status as EvaluationStatus } : undefined,
      include: {
        customer: { select: { email: true, name: true } },
        order: { select: { id: true, status: true, customerId: true, productId: true,
          payments: { where: { provider: { in: SETTLED_PAYMENT_PROVIDERS }, status: 'COMPLETED' }, select: { id: true }, take: 1 } } },
        product: { select: { id: true, name: true, category: true, size: true, currency: true, isPublished: true, dailyDrawdown: true, maxLoss: true, stages: { select: { stage: true, target: true, dailyLoss: true, overallLoss: true, tradingDays: true } } } },
        account: {
          select: {
            id: true, status: true, accountMode: true, monitoringStatus: true, assignedAt: true, lastHeartbeat: true, resetConfirmedAt: true,
            accountSnapshots: { orderBy: { timestamp: 'desc' }, take: 1, select: { timestamp: true, equity: true, balance: true, terminalConnected: true } },
          },
        },
        violations: { where: { resolved: false }, select: { id: true, type: true, reason: true, detectedAt: true, evidence: true }, orderBy: { detectedAt: 'desc' } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    const now = Date.now();
    return NextResponse.json({
      riskEngineAvailable: true,
      activationBlockReason: 'Activation still requires a fresh, verified MT5 demo snapshot.',
      evaluations: evaluations.map((evaluation) => {
      const stage = evaluation.product.stages.find((item) => item.stage === evaluation.currentStage);
      const latestSnapshot = evaluation.account?.accountSnapshots[0] ?? null;
      const paidOrderConfirmed = Boolean(evaluation.order?.status === 'FULFILLED' &&
        evaluation.order.customerId === evaluation.customerId && evaluation.order.productId === evaluation.productId &&
        evaluation.order.payments.length > 0);
      const activationBlockCode = evaluation.status === 'PENDING' ? getActivationBlockCode({
        paidOrderConfirmed,
        size: evaluation.product.size as AccountSize,
        account: evaluation.account,
        snapshot: latestSnapshot,
        now,
      }) : null;
      return {
        id: evaluation.id,
        traderName: evaluation.customer.name || evaluation.customer.email,
        traderEmail: evaluation.customer.email,
        orderId: evaluation.order?.id ?? null,
        orderStatus: evaluation.order?.status ?? null,
        paidOrderConfirmed,
        activationReady: evaluation.status === 'PENDING' && activationBlockCode === null,
        activationIssue: activationBlockCode ? activationBlockMessages[activationBlockCode] : null,
        status: evaluation.status,
        phase: evaluation.phase,
        currentStage: evaluation.currentStage,
        qualifyingDays: evaluation.qualifyingDays,
        currentBalance: Number(evaluation.currentBalance),
        startingBalance: Number(evaluation.startingBalance),
        dailyLossFloor: Number(evaluation.dailyLossFloor),
        overallLossFloor: Number(evaluation.overallLossFloor),
        profit: Number(evaluation.currentBalance) - Number(evaluation.startingBalance),
        currency: evaluation.product.currency,
        violations: evaluation.violations.length,
        latestViolation: evaluation.violations[0] ? {
          type: evaluation.violations[0].type,
          reason: evaluation.violations[0].reason,
          detectedAt: evaluation.violations[0].detectedAt,
          evidence: evaluation.violations[0].evidence,
        } : null,
        durationDays: evaluation.startDate ? Math.max(0, Math.floor((now - evaluation.startDate.getTime()) / 86_400_000)) : 0,
        productId: evaluation.product.name,
        productPublished: evaluation.product.isPublished,
        productCategory: evaluation.product.category,
        accountSize: evaluation.product.size,
        targetPercent: stage ? Number(stage.target) : null,
        dailyLossPercent: stage ? Number(stage.dailyLoss) : Number(evaluation.product.dailyDrawdown),
        overallLossPercent: stage ? Number(stage.overallLoss) : Number(evaluation.product.maxLoss),
        requiredTradingDays: stage?.tradingDays ?? 0,
        currentEquity: latestSnapshot ? Number(latestSnapshot.equity) : null,
        accountStatus: evaluation.account?.status ?? null,
        monitoringStatus: evaluation.account
          ? getEffectiveMonitoringStatus(evaluation.account.monitoringStatus, latestSnapshot?.timestamp, now)
          : null,
        lastHeartbeat: latestSnapshot?.timestamp ?? evaluation.account?.lastHeartbeat ?? null,
        createdAt: evaluation.createdAt,
      };
      }),
    });
  } catch {
    return NextResponse.json({ error: 'Could not load evaluations' }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  const access = await requireAdmin(request);
  if (access.response) return access.response;

  let body: { evaluationId?: unknown; status?: unknown; notes?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON' }, { status: 400 });
  }
  if (typeof body.evaluationId !== 'string' || !body.evaluationId || body.status !== EvaluationStatus.SUSPENDED) {
    return NextResponse.json({ error: 'Only an active evaluation may be suspended from this page' }, { status: 400 });
  }

  const result = await activateEvaluation({
    evaluationId: body.evaluationId,
    adminId: access.userId,
    action: 'suspend',
    notes: typeof body.notes === 'string' ? body.notes.slice(0, 500) : undefined,
  });
  if (!result.success) return NextResponse.json({ error: result.error }, { status: result.error?.includes('unavailable') ? 503 : 409 });
  return NextResponse.json({ evaluation: result.evaluation });
}
