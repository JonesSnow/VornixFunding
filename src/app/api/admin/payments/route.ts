import { NextRequest, NextResponse } from 'next/server';
import { getPrisma, getUserIdFromSession, getUserRoleFromSession } from '@/lib/prisma';
import { UserRole, PaymentStatus } from '@/types';
import { SETTLED_PAYMENT_PROVIDERS } from '@/lib/payments/sale-availability';

function walletReviewReason(payload: unknown, status: string): string | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const record = payload as Record<string, unknown>;
  const review = record.review;
  const tokenContract = (record as Record<string, unknown>).tokenContract;
  const tokenLabel = tokenContract ? 'token' : 'native asset';
  const transactionReferences = (value: Record<string, unknown>) => {
    const hashes = [
      ...(typeof value.transactionHash === 'string' ? [value.transactionHash] : []),
      ...(Array.isArray(value.transactionHashes) ? value.transactionHashes.filter((item): item is string => typeof item === 'string') : []),
    ].filter((hash, index, all) => /^0x[0-9a-fA-F]{64}$/.test(hash) && all.indexOf(hash) === index);
    return hashes.length ? ` Transactions: ${hashes.join(', ')}.` : '';
  };
  if (review && typeof review === 'object' && !Array.isArray(review) &&
      (review as Record<string, unknown>).reason === 'AMBIGUOUS_SHARED_WALLET_MATCH') {
    const record = review as Record<string, unknown>;
    const reference = transactionReferences(record);
    return `This transfer matched more than one open checkout. No order was credited and no account was assigned. Review the transaction and contact the affected customers.${reference}`;
  }
  if (review && typeof review === 'object' && !Array.isArray(review) &&
      (review as Record<string, unknown>).reason === 'POSSIBLE_AMOUNT_MISMATCH') {
    const reference = transactionReferences(review as Record<string, unknown>);
    return `A confirmed ${tokenLabel} transfer did not match this order’s quoted amount. It may belong to another payment. Review chain evidence before contacting the customer or assigning an account.${reference}`;
  }
  return status === PaymentStatus.DISPUTED &&
    ['TRANSFER_AFTER_QUOTE_EXPIRY', 'TRANSFER_FOUND_AFTER_ORDER_CLOSED'].includes(String(record.reason))
    ? 'A transfer was found after the payment request closed. Review it before resolving the order; a customer notice was queued and no account was assigned.'
    : null;
}

export async function GET(request: NextRequest) {
  const userId = await getUserIdFromSession(request);
  if (!userId) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  const role = await getUserRoleFromSession(request);
  if (role !== UserRole.SUPER_ADMIN && role !== UserRole.ADMIN) return NextResponse.json({ error: 'Administrator access required' }, { status: 403 });
  const prisma = getPrisma();
  if (!prisma) return NextResponse.json({ error: 'Local database unavailable' }, { status: 503 });

  const status = request.nextUrl.searchParams.get('status');
  if (status && status !== 'PREPARATION' && !Object.values(PaymentStatus).includes(status as PaymentStatus)) return NextResponse.json({ error: 'Invalid payment status' }, { status: 400 });
  const cursor = request.nextUrl.searchParams.get('cursor');
  const limit = request.nextUrl.searchParams.get('limit') ?? '50';
  if (!/^[1-9]\d{0,2}$/.test(limit) || Number(limit) > 100) return NextResponse.json({ error: 'Limit must be an integer from 1 to 100' }, { status: 400 });
  if (cursor !== null && !/^[a-zA-Z0-9_-]{1,80}$/.test(cursor)) return NextResponse.json({ error: 'Invalid payment page cursor' }, { status: 400 });
  const take = Number(limit);
  try {
    const [payments, preparationCount] = await Promise.all([prisma.payment.findMany({
      where: status === 'PREPARATION' ? { status: PaymentStatus.COMPLETED, order: { status: 'PAID' } }
        : status ? { status: status as PaymentStatus } : undefined,
      select: {
        id: true, status: true, amount: true, currency: true, provider: true, providerPaymentId: true, onchainTransferId: true,
        payAmount: true, payCurrency: true, network: true, address: true, senderAddress: true, createdAt: true, confirmedAt: true, refundedAt: true, expiresAt: true,
        providerPayload: true,
        order: { select: {
          id: true, status: true, reservedAccountId: true, customer: { select: { id: true, name: true, email: true } },
          product: { select: { name: true, size: true, category: true } },
        } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      take: take + 1,
    }), prisma.order.count({ where: { status: 'PAID', payments: { some: { provider: { in: SETTLED_PAYMENT_PROVIDERS }, status: PaymentStatus.COMPLETED } } } })]);
    const hasMore = payments.length > take;
    const page = payments.slice(0, take);
    return NextResponse.json({ preparationCount, hasMore, nextCursor: hasMore ? page[page.length - 1].id : null, payments: page.map((payment) => {
      const payload = payment.providerPayload && typeof payment.providerPayload === 'object' && !Array.isArray(payment.providerPayload)
        ? payment.providerPayload as Record<string, unknown>
        : null;
      const tokenDecimals = typeof payload?.tokenDecimals === 'number' ? payload.tokenDecimals : 6;
      const quoteDecimals = typeof payload?.quoteDecimals === 'number'
        ? Math.max(0, Math.min(tokenDecimals, Math.trunc(payload.quoteDecimals))) : tokenDecimals;
      return {
        id: payment.id, status: payment.status, amount: Number(payment.amount), currency: payment.currency, provider: payment.provider,
        providerPaymentId: payment.providerPaymentId, onchainTransferId: payment.onchainTransferId,
        payAmount: payment.payAmount ? payment.provider === 'DIRECT_WALLET' ? payment.payAmount.toFixed(quoteDecimals) : payment.payAmount.toString() : null,
        payCurrency: payment.payCurrency,
        address: payment.address,
        network: payment.network, senderAddress: payment.senderAddress, expiresAt: payment.expiresAt,
        chainId: typeof payload?.chainId === 'number' ? payload.chainId : null,
        tokenContract: typeof payload?.tokenContract === 'string' ? payload.tokenContract : null,
        tokenDecimals: typeof payload?.tokenDecimals === 'number' ? payload.tokenDecimals : null,
        networkId: typeof payload?.networkId === 'string' ? payload.networkId : null,
        reviewReason: payment.provider === 'DIRECT_WALLET' ? walletReviewReason(payment.providerPayload, payment.status) : null,
        createdAt: payment.createdAt, confirmedAt: payment.confirmedAt, refundedAt: payment.refundedAt,
        order: { id: payment.order.id, status: payment.order.status, reservedAccountId: payment.order.reservedAccountId, product: payment.order.product }, customer: payment.order.customer,
      };
    }) });
  } catch {
    return NextResponse.json({ error: 'Could not load payment records' }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  const userId = await getUserIdFromSession(request);
  if (!userId) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  const role = await getUserRoleFromSession(request);
  if (role !== UserRole.SUPER_ADMIN && role !== UserRole.ADMIN) {
    return NextResponse.json({ error: 'Administrator access required' }, { status: 403 });
  }
  return NextResponse.json({ error: 'Payment state is updated only from verified payment evidence. Manual payment overrides are disabled.' }, { status: 409 });
}
