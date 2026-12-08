import { NextRequest, NextResponse } from 'next/server';
import { getPrisma, getUserIdFromSession, getUserRoleFromSession } from '@/lib/prisma';
import { isMonitoringFresh } from '@/lib/monitoring/freshness';
import { UserRole } from '@/types';

const reviewRoles = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.RISK_ANALYST, UserRole.VIEWER];

export async function GET(request: NextRequest) {
  const userId = await getUserIdFromSession(request);
  if (!userId) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  const evaluationId = request.nextUrl.searchParams.get('evaluationId');
  if (!evaluationId || evaluationId.length > 80) return NextResponse.json({ error: 'A valid evaluation ID is required' }, { status: 400 });
  const prisma = getPrisma();
  if (!prisma) return NextResponse.json({ error: 'Local database unavailable' }, { status: 503 });

  try {
    const evaluation = await prisma.evaluation.findUnique({
      where: { id: evaluationId },
      select: {
        id: true, customerId: true, status: true, currentStage: true, startingBalance: true, currentBalance: true,
        dailyLossFloor: true, overallLossFloor: true, startDate: true, accountId: true,
        product: { select: { name: true, currency: true, stages: { select: { stage: true, name: true, target: true, dailyLoss: true, overallLoss: true, overallLossType: true, tradingDays: true } } } },
      },
    });
    if (!evaluation) return NextResponse.json({ error: 'Evaluation not found' }, { status: 404 });
    const role = await getUserRoleFromSession(request);
    if (evaluation.customerId !== userId && !reviewRoles.includes(role as UserRole)) return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    const stage = evaluation.product.stages.find((item) => item.stage === evaluation.currentStage) ?? null;
    const [snapshot, riskEvents] = await Promise.all([
      evaluation.accountId ? prisma.accountSnapshot.findFirst({ where: { accountId: evaluation.accountId }, orderBy: { timestamp: 'desc' }, select: { timestamp: true, equity: true, balance: true, currency: true, terminalConnected: true } }) : null,
      prisma.riskEvent.findMany({ where: { evaluationId: evaluation.id }, orderBy: { timestamp: 'desc' }, take: 50 }),
    ]);
    const freshSnapshot = Boolean(snapshot?.terminalConnected && isMonitoringFresh(snapshot.timestamp));
    const riskCalculation = evaluation.status !== 'ACTIVE'
      ? 'NOT_RUNNING'
      : freshSnapshot
        ? 'MONITORING_FRESH'
        : 'WAITING_FOR_VERIFIED_SNAPSHOT';
    const note = evaluation.status !== 'ACTIVE'
      ? 'Risk checks run only while an evaluation is active.'
      : freshSnapshot
        ? 'Risk rules are evaluated server-side from each accepted, fresh MT5 snapshot. Client-supplied trading values are never used.'
        : 'Waiting for a current, verified MT5 snapshot. No breach is inferred from missing or stale monitoring data.';
    return NextResponse.json({
      evaluation: {
        id: evaluation.id, status: evaluation.status, currentStage: evaluation.currentStage,
        startingBalance: Number(evaluation.startingBalance), currentBalance: Number(evaluation.currentBalance),
        dailyLossFloor: Number(evaluation.dailyLossFloor), overallLossFloor: Number(evaluation.overallLossFloor), startDate: evaluation.startDate,
        product: evaluation.product,
        stage: stage ? { ...stage, target: Number(stage.target), dailyLoss: Number(stage.dailyLoss), overallLoss: Number(stage.overallLoss) } : null,
      },
      latestSnapshot: snapshot ? { ...snapshot, equity: Number(snapshot.equity), balance: Number(snapshot.balance) } : null,
      riskEvents,
      riskCalculation,
      note,
    }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } });
  } catch {
    return NextResponse.json({ error: 'Could not load evaluation risk records' }, { status: 503 });
  }
}

export async function POST() {
  return NextResponse.json({ error: 'Risk is evaluated from verified MT5 monitoring records. Client-supplied risk updates are not accepted.' }, { status: 409, headers: { Allow: 'GET' } });
}
