import { NextRequest, NextResponse } from 'next/server';
import { getPrisma } from '@/lib/prisma';
import { isAuthorizedMonitoringAgent, isMonitoringAgentKeyConfigured } from '@/lib/monitoring/agent-auth';
import { expireCheckoutReservations, reconcilePaidCryptoOrders } from '@/lib/payments/purchase';
import { reconcilePendingDirectWalletCheckouts } from '@/lib/payments/direct-wallet';
import { reconcilePendingStageAllocations } from '@/lib/evaluations/activation';

export async function POST(request: NextRequest) {
  if (!isMonitoringAgentKeyConfigured()) {
    return NextResponse.json({ error: 'Local monitoring authentication is not configured' }, { status: 503 });
  }
  if (!isAuthorizedMonitoringAgent(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!getPrisma()) {
    return NextResponse.json({ error: 'Local database unavailable' }, { status: 503 });
  }

  try {
    const releasedCount = await expireCheckoutReservations(new Date(), 1);
    const wallet = await reconcilePendingDirectWalletCheckouts(3);
    const paidOrders = await reconcilePaidCryptoOrders(3);
    const stages = await reconcilePendingStageAllocations(3);
    const errors = wallet.errors + paidOrders.errors;
    return NextResponse.json({ success: errors === 0, releasedCount, wallet, paidOrders, stages }, { status: errors ? 503 : 200 });
  } catch {
    return NextResponse.json({ error: 'Checkout reservation maintenance failed' }, { status: 503 });
  }
}
