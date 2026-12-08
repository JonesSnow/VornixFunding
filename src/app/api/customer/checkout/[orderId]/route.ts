import { NextRequest, NextResponse } from 'next/server';

import { UserRole } from '@/types';

import { getUserIdFromSession, getUserRoleFromSession } from '@/lib/prisma';

import { CheckoutError, cancelCheckoutOrder } from '@/lib/payments/purchase';

import { refreshDirectWalletCheckout } from '@/lib/payments/direct-wallet';

export async function GET(request: NextRequest, context: { params: Promise<{ orderId: string }> }) {
  const userId = await getUserIdFromSession(request);
  if (!userId) return NextResponse.json({ error: 'Sign in to view this order.' }, { status: 401 });
  if (await getUserRoleFromSession(request) !== UserRole.CUSTOMER) return NextResponse.json({ error: 'Customer access is required.' }, { status: 403 });
  const { orderId } = await context.params;
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(orderId)) return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
  try {
    const result = await refreshDirectWalletCheckout(orderId, userId);
    return NextResponse.json(result);
  } catch (error) {
    const status = error instanceof CheckoutError && error.code === 'ORDER_NOT_FOUND' ? 404 : 503;
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Order status could not be checked.' }, { status });
  }
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ orderId: string }> }) {
  const userId = await getUserIdFromSession(request);
  if (!userId) return NextResponse.json({ error: 'Sign in to cancel this order.' }, { status: 401 });
  if (await getUserRoleFromSession(request) !== UserRole.CUSTOMER) return NextResponse.json({ error: 'Customer access is required.' }, { status: 403 });
  const { orderId } = await context.params;
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(orderId)) return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
  try {
    await cancelCheckoutOrder(orderId, userId);
    return NextResponse.json({ success: true });
  } catch (error) {
    const status = error instanceof CheckoutError ? 409 : 500;
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Order could not be cancelled.' }, { status });
  }
}
