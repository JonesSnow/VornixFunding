import { NextResponse } from 'next/server';

// Kept as an explicit response for older clients. New purchases have no refund workflow.
export async function POST() {
  return NextResponse.json({ error: 'VORNIX does not offer a refund request through checkout. Contact Support for a payment error.' }, { status: 410 });
}
