import { NextRequest, NextResponse } from 'next/server';
import { getPrisma, getUserIdFromSession } from '@/lib/prisma';
import { currentAccountSelection, currentEvaluationAccount } from '@/lib/evaluations/current-account';

export async function GET(request: NextRequest) {
  const userId = await getUserIdFromSession(request);
  if (!userId) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  const prisma = getPrisma();
  if (!prisma) return NextResponse.json({ error: 'Local database unavailable' }, { status: 503 });

  try {
    const [active, totalEvaluations, passedEvaluations, paidRewards] = await Promise.all([
      prisma.evaluation.findFirst({
        where: { customerId: userId, status: 'ACTIVE' },
        orderBy: { startDate: 'desc' },
        include: {
          product: { include: { stages: true } },
          ...currentAccountSelection,
        },
      }),
      prisma.evaluation.count({ where: { customerId: userId } }),
      prisma.evaluation.count({ where: { customerId: userId, status: 'PASSED' } }),
      prisma.reward.aggregate({ where: { customerId: userId, status: 'PAID' }, _sum: { amount: true } }),
    ]);

    const snapshot = active ? currentEvaluationAccount(active, userId).snapshot : null;
    const equity = snapshot ? Number(snapshot.equity) : Number(active?.currentBalance ?? 0);
    const stage = active?.phase === 'EVALUATION' ? active.product.stages.find((item) => item.stage === active.currentStage) : undefined;

    return NextResponse.json({
      activeEvaluation: active
        ? {
            id: active.id,
            status: active.status,
            category: active.product.category,
            accountSize: active.product.size,
            currency: active.product.currency,
            currentProfit: equity - Number(active.startingBalance),
            profitTarget: stage ? Number(active.startingBalance) * Number(stage.target) / 100 : null,
            balance: snapshot ? Number(snapshot.balance) : Number(active.currentBalance),
            equity,
            lastUpdatedAt: snapshot?.timestamp ?? null,
            daysActive: active.startDate ? Math.max(0, Math.floor((Date.now() - active.startDate.getTime()) / 86_400_000)) : 0,
            qualifyingDays: active.qualifyingDays,
          }
        : null,
      stats: {
        totalEvaluations,
        passedEvaluations,
        totalRewards: Number(paidRewards._sum.amount ?? 0),
      },
    });
  } catch {
    return NextResponse.json({ error: 'Could not load dashboard data' }, { status: 503 });
  }
}
