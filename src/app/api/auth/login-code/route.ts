import { NextResponse } from 'next/server';

// Retain a clear response for old clients while ensuring password sign-in no longer
// sends or consumes a second one-time code.
export async function POST() {
  return NextResponse.json(
    { error: 'Email codes are not used for sign-in. Continue with your email and password.' },
    { status: 410 },
  );
}
