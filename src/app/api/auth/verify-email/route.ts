import { NextRequest, NextResponse } from 'next/server';
import { getPrisma, isMockModeEnabled, PRISMA_TRANSACTION_OPTIONS } from '@/lib/prisma';
import { consumeEmailOtp } from '@/lib/email/otp';
import { queueCustomerEmail, deliverEmailOutboxMessage } from '@/lib/email/outbox';
import { safeErrorDiagnostic } from '@/lib/errors/safe-diagnostic';
import { createReferralCode } from '@/lib/referrals/code';
import { checkWebsiteReferralMilestones } from '@/lib/referrals/milestones';

export async function POST(request: NextRequest) {
  let body: { email?: unknown; code?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON' }, { status: 400 });
  }

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const code = typeof body.code === 'string' ? body.code.trim() : '';
  if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254 || !/^\d{6}$/.test(code)) {
    return NextResponse.json({ error: 'Enter the email address and six-digit code.' }, { status: 400 });
  }

  const prisma = getPrisma();
  if (!prisma || isMockModeEnabled()) return NextResponse.json({ error: 'Email verification is temporarily unavailable.' }, { status: 503 });

  try {
    const result = await prisma.$transaction(async (tx) => {
      const challenge = await consumeEmailOtp(tx, { email, purpose: 'SIGN_UP', code });
      if (!challenge?.passwordHash) throw new Error('EMAIL_OTP_INVALID');
      const referrer = challenge.resourceId ? await tx.user.findFirst({
        where: { id: challenge.resourceId, emailVerified: { not: null }, role: 'CUSTOMER', email: { not: email } },
        select: { id: true },
      }) : null;
      const user = await tx.user.create({
        data: {
          email,
          name: challenge.name,
          password: challenge.passwordHash,
          emailVerified: new Date(),
          role: 'CUSTOMER',
          referralCode: createReferralCode(),
          referredById: referrer?.id ?? null,
        },
        select: { id: true, email: true, name: true, role: true, createdAt: true },
      });
      if (referrer?.id) {
        await checkWebsiteReferralMilestones(referrer.id, tx);
      }
      const emailId = await queueCustomerEmail(tx, {
        to: user.email,
        name: user.name,
        eventKey: `user:${user.id}:welcome`,
        subject: 'Your VORNIX account is ready',
        title: 'Your email is verified',
        paragraphs: [
          `Welcome to VORNIX${user.name ? `, ${user.name}` : ''}. Your customer account is ready.`,
          'We verified your email during account creation. For future sign-ins, use your email and password.',
          'Trading accounts use simulated funds, not live capital. Registering does not create an account or evaluation.',
        ],
      });
      return { user, emailId };
    }, PRISMA_TRANSACTION_OPTIONS);
    await deliverEmailOutboxMessage(result.emailId);
    return NextResponse.json({ user: result.user, message: 'Your email is verified. You can now sign in.' }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === 'EMAIL_OTP_INVALID') {
      return NextResponse.json({ error: 'That code is invalid or expired. Request a new one and try again.' }, { status: 400 });
    }
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
      return NextResponse.json({ error: 'An account with this email already exists.' }, { status: 409 });
    }
    const diagnostic = safeErrorDiagnostic(error);
    console.error('Signup email verification failed', diagnostic);
    return NextResponse.json({
      error: 'Email verification is temporarily unavailable.',
      ...(process.env.NODE_ENV !== 'production' ? { diagnostic } : {}),
    }, { status: 503 });
  }
}
