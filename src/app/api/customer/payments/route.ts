import { NextRequest, NextResponse } from 'next/server';
import { UserRole } from '@/types';
import { getPrisma, getUserIdFromSession, getUserRoleFromSession } from '@/lib/prisma';

export async function GET(request: NextRequest) {
  const userId = await getUserIdFromSession(request);
  if (!userId) return NextResponse.json({ error: 'Sign in to view your payment history.' }, { status: 401 });
  if (await getUserRoleFromSession(request) !== UserRole.CUSTOMER) return NextResponse.json({ error: 'Customer access is required.' }, { status: 403 });
  const prisma = getPrisma();
  if (!prisma) return NextResponse.json({ error: 'The local database is unavailable.' }, { status: 503 });
  try {
    const orders = await prisma.order.findMany({
      where: { customerId: userId },
      include: {
        product: { select: { name: true, size: true, category: true } },
        payments: { orderBy: { createdAt: 'desc' }, take: 1, select: { id: true, provider: true, status: true, amount: true, currency: true, payAmount: true, payCurrency: true, network: true, address: true, onchainTransferId: true, createdAt: true, confirmedAt: true, expiresAt: true, providerPayload: true } },
        evaluation: { select: { id: true, status: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return NextResponse.json({ orders: orders.map((order) => {
      const payment = order.payments[0] ?? null;
      const payload = payment?.providerPayload && typeof payment.providerPayload === 'object' && !Array.isArray(payment.providerPayload)
        ? payment.providerPayload as Record<string, unknown> : null;
      const tokenDecimals = typeof payload?.tokenDecimals === 'number' ? payload.tokenDecimals : 6;
      const quoteDecimals = typeof payload?.quoteDecimals === 'number'
        ? Math.max(0, Math.min(tokenDecimals, Math.trunc(payload.quoteDecimals))) : tokenDecimals;
      return {
        id: order.id, status: order.status, amount: Number(order.amount), currency: order.currency,
        createdAt: order.createdAt, completedAt: order.completedAt,
        product: order.product,
        payment: payment ? {
          id: payment.id, provider: payment.provider,
          status: order.status === 'CANCELLED' && payment.status !== 'DISPUTED' ? 'CANCELLED' : payment.status,
          amount: Number(payment.amount), currency: payment.currency,
          payAmount: payment.payAmount ? payment.provider === 'DIRECT_WALLET' ? payment.payAmount.toFixed(quoteDecimals) : payment.payAmount.toString() : null,
          payCurrency: payment.payCurrency, network: payment.network, onchainTransferId: payment.onchainTransferId,
          hasAddress: Boolean(payment.address), createdAt: payment.createdAt, confirmedAt: payment.confirmedAt, expiresAt: payment.expiresAt,
        } : null,
        evaluation: order.evaluation,
      };
    }) });
  } catch {
    return NextResponse.json({ error: 'Payment history could not be loaded.' }, { status: 503 });
  }
}
