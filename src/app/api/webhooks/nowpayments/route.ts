import { NextRequest, NextResponse } from 'next/server';
import { verifyNowPaymentsSignature } from '@/lib/payments/nowpayments';
import { CheckoutError, processNowPaymentsWebhook } from '@/lib/payments/purchase';

export async function POST(request: NextRequest) {
  const secret = process.env.NOWPAYMENTS_WEBHOOK_SECRET?.trim();
  if (!secret) return NextResponse.json({ error: 'Webhook is not configured.' }, { status: 503 });
  const bodyText = await request.text();
  if (!bodyText || bodyText.length > 32_000) return NextResponse.json({ error: 'Invalid webhook payload.' }, { status: 400 });
  let payload: unknown;
  try { payload = JSON.parse(bodyText); } catch { return NextResponse.json({ error: 'Invalid webhook payload.' }, { status: 400 }); }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return NextResponse.json({ error: 'Invalid webhook payload.' }, { status: 400 });
  const data = payload as Record<string, unknown>;
  if (!verifyNowPaymentsSignature(data, request.headers.get('x-nowpayments-sig'), secret)) {
    return NextResponse.json({ error: 'Invalid webhook signature.' }, { status: 401 });
  }
  try {
    const result = await processNowPaymentsWebhook(data);
    return NextResponse.json({ received: true, status: result.status, fulfilled: result.fulfilled });
  } catch (error) {
    const status = error instanceof CheckoutError && error.code === 'ORDER_NOT_FOUND' ? 404 : 503;
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Webhook could not be processed.' }, { status });
  }
}
