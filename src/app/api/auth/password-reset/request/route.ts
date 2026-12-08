import { NextRequest, NextResponse } from 'next/server';
import { getPrisma, isMockModeEnabled } from '@/lib/prisma';
import { issueEmailOtp } from '@/lib/email/otp';
import { isEmailDeliveryConfigured } from '@/lib/email/mailer';

export async function POST(request: NextRequest) {
  let body: { email?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON' }, { status: 400 });
  }

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254) {
    return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 });
  }

  const prisma = getPrisma();
  if (!prisma || isMockModeEnabled() || !isEmailDeliveryConfigured()) {
    return NextResponse.json({ error: 'Password recovery is temporarily unavailable.' }, { status: 503 });
  }

  try {
    const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (user) await issueEmailOtp({ email, purpose: 'PASSWORD_RESET', userId: user.id });
    return NextResponse.json({ message: 'If the address belongs to an account, a password reset code has been sent.' }, { status: 202 });
  } catch {
    return NextResponse.json({ error: 'Password recovery is temporarily unavailable.' }, { status: 503 });
  }
}
