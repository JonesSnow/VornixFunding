import { NextRequest, NextResponse } from 'next/server';
import { getPrisma, getUserIdFromSession } from '@/lib/prisma';

export async function GET(request: NextRequest) {
  const userId = await getUserIdFromSession(request);
  if (!userId) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  const prisma = getPrisma();
  if (!prisma) return NextResponse.json({ error: 'Local database unavailable' }, { status: 503 });

  try {
    const rewards = await prisma.reward.findMany({
      where: { customerId: userId },
      orderBy: { requestedAt: 'desc' },
      take: 50,
      select: { id: true, status: true, amount: true, requestedAt: true, paidAt: true, evaluationId: true },
    });
    return NextResponse.json({ rewards: rewards.map((reward) => ({
      ...reward,
      amount: Number(reward.amount),
      requestedAt: reward.requestedAt.toISOString(),
      paidAt: reward.paidAt?.toISOString() ?? null,
    })) });
  } catch {
    return NextResponse.json({ error: 'Could not load reward history' }, { status: 503 });
  }
}
