import { NextResponse } from 'next/server';

// Historical route is closed; the current programme has no refund settlement workflow.
export async function POST() {
  return NextResponse.json({ error: 'Refund settlement is not available for this programme.' }, { status: 410 });
}
