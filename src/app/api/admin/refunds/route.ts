import { NextRequest, NextResponse } from 'next/server';
import { RefundStatus, UserRole } from '@/types';
import { getPrisma, getUserIdFromSession, getUserRoleFromSession } from '@/lib/prisma';

const adminRoles = [UserRole.SUPER_ADMIN, UserRole.ADMIN];

export async function GET(request: NextRequest) {
  const userId = await getUserIdFromSession(request);
  if (!userId) return NextResponse.json({ error: 'Sign in to review refund requests.' }, { status: 401 });
  if (!adminRoles.includes((await getUserRoleFromSession(request)) as UserRole)) {
    return NextResponse.json({ error: 'Administrator access is required.' }, { status: 403 });
  }
  const prisma = getPrisma();
  if (!prisma) return NextResponse.json({ error: 'The local database is unavailable.' }, { status: 503 });

  const status = request.nextUrl.searchParams.get('status');
  if (status && !Object.values(RefundStatus).includes(status as RefundStatus)) {
    return NextResponse.json({ error: 'Choose a valid refund review status.' }, { status: 400 });
  }
  const cursor = request.nextUrl.searchParams.get('cursor');
  if (cursor !== null && (!cursor.trim() || cursor.length > 80)) {
    return NextResponse.json({ error: 'Choose a valid refund page cursor.' }, { status: 400 });
  }

  try {
    const refunds = await prisma.refund.findMany({
      where: status ? { status: status as RefundStatus } : {},
      include: {
        payment: {
          select: {
            id: true,
            status: true,
            provider: true,
            payAmount: true,
            payCurrency: true,
            network: true,
            address: true,
            senderAddress: true,
            onchainTransferId: true,
            order: {
              select: {
                id: true,
                status: true,
                amount: true,
                currency: true,
                product: { select: { name: true, size: true, category: true } },
                customer: { select: { id: true, name: true, email: true } },
              },
            },
          },
        },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      take: 101,
    });
    const hasMore = refunds.length > 100;
    const page = refunds.slice(0, 100);
    const nextCursor = hasMore ? page[page.length - 1]?.id ?? null : null;
    return NextResponse.json({ refunds: page.map((refund) => ({
      ...refund,
      amount: Number(refund.amount),
      payment: {
        ...refund.payment,
        payAmount: refund.payment.payAmount?.toString() ?? null,
        order: { ...refund.payment.order, amount: Number(refund.payment.order.amount) },
      },
    })), hasMore, nextCursor });
  } catch {
    return NextResponse.json({ error: 'Refund requests could not be loaded.' }, { status: 503 });
  }
}

export async function POST() {
  return NextResponse.json({ error: 'Refund decisions are not available for this programme.' }, { status: 410 });
}
