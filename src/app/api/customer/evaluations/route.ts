import { NextRequest, NextResponse } from 'next/server';
import { getPrisma, getUserIdFromSession } from '@/lib/prisma';
import { currentAccountSelection, currentEvaluationAccount } from '@/lib/evaluations/current-account';

export async function GET(request: NextRequest) {
  const userId = await getUserIdFromSession(request);
  if (!userId) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  const prisma = getPrisma();
  if (!prisma) return NextResponse.json({ error: 'Local database unavailable' }, { status: 503 });

  try {
    const records = await prisma.evaluation.findMany({
      where: { customerId: userId },
      include: {
        product: { include: { stages: true } },
        order: { select: {
          id: true,
          status: true,
          amount: true,
          currency: true,
          discountRedemption: { select: { codeValue: true, baseAmount: true, discountAmount: true, finalAmount: true } },
          payments: { orderBy: { createdAt: 'desc' }, take: 1, select: { status: true } },
        } },
        ...currentAccountSelection,
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    const evaluations = records.map((evaluation) => {
      const stage = evaluation.phase === 'EVALUATION' ? evaluation.product.stages.find((item) => item.stage === evaluation.currentStage) : undefined;
      const { snapshot } = currentEvaluationAccount(evaluation, userId);
      const currentEquity = snapshot ? Number(snapshot.equity) : Number(evaluation.currentBalance);
      return {
        id: evaluation.id,
        status: evaluation.status,
        category: evaluation.product.category,
        accountSize: evaluation.product.size,
        currency: evaluation.product.currency,
        startDate: evaluation.startDate?.toISOString() ?? null,
        completionDate: evaluation.completionDate?.toISOString() ?? null,
        currentProfit: currentEquity - Number(evaluation.startingBalance),
        profitTarget: stage ? Number(evaluation.startingBalance) * Number(stage.target) / 100 : null,
        currentStage: evaluation.currentStage,
        lastUpdatedAt: snapshot?.timestamp.toISOString() ?? null,
        order: evaluation.order ? {
          id: evaluation.order.id,
          status: evaluation.order.status,
          amount: evaluation.order.amount.toString(),
          currency: evaluation.order.currency,
          discount: evaluation.order.discountRedemption ? {
            code: evaluation.order.discountRedemption.codeValue,
            baseAmount: evaluation.order.discountRedemption.baseAmount.toString(),
            discountAmount: evaluation.order.discountRedemption.discountAmount.toString(),
            finalAmount: evaluation.order.discountRedemption.finalAmount.toString(),
          } : null,
          paymentStatus: evaluation.order.payments[0]?.status ?? 'NOT_CREATED',
        } : null,
      };
    });
    return NextResponse.json({ evaluations });
  } catch {
    return NextResponse.json({ error: 'Could not load evaluation history' }, { status: 503 });
  }
}
