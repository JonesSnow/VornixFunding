import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { getPrisma, isMockModeEnabled, PRISMA_TRANSACTION_OPTIONS } from '@/lib/prisma';
import { consumeEmailOtp } from '@/lib/email/otp';
import { queueCustomerEmail, deliverEmailOutboxMessage } from '@/lib/email/outbox';
import { safeErrorDiagnostic } from '@/lib/errors/safe-diagnostic';

export async function POST(request: NextRequest) {
  let body: { email?: unknown; code?: unknown; password?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON' }, { status: 400 });
  }

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const code = typeof body.code === 'string' ? body.code.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254 || !/^\d{6}$/.test(code) || password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
    return NextResponse.json({ error: 'Enter the email, six-digit code and a password between 8 and 72 bytes.' }, { status: 400 });
  }

  const prisma = getPrisma();
  if (!prisma || isMockModeEnabled()) return NextResponse.json({ error: 'Password recovery is temporarily unavailable.' }, { status: 503 });
  const passwordHash = await bcrypt.hash(password, 10);

  try {
    const result = await prisma.$transaction(async (tx) => {
      const challenge = await consumeEmailOtp(tx, { email, purpose: 'PASSWORD_RESET', code });
      if (!challenge?.userId) throw new Error('EMAIL_OTP_INVALID');
      const user = await tx.user.update({
        where: { id: challenge.userId, email },
        data: { password: passwordHash },
        select: { id: true, email: true, name: true },
      });
      const emailId = await queueCustomerEmail(tx, {
        to: user.email,
        name: user.name,
        eventKey: `user:${user.id}:password-reset:${Date.now()}`,
        subject: 'Your VORNIX password was changed',
        title: 'Your password has been changed',
        paragraphs: ['The password for your VORNIX account was reset successfully.', 'If you did not make this change, contact the VORNIX operations team and secure your email account.'],
      });
      return emailId;
    }, PRISMA_TRANSACTION_OPTIONS);
    await deliverEmailOutboxMessage(result);
    return NextResponse.json({ message: 'Your password has been reset. Sign in with your new password.' });
  } catch (error) {
    if (error instanceof Error && error.message === 'EMAIL_OTP_INVALID') {
      return NextResponse.json({ error: 'That code is invalid or expired. Request a new one and try again.' }, { status: 400 });
    }
    const diagnostic = safeErrorDiagnostic(error);
    console.error('Password reset confirmation failed', diagnostic);
    return NextResponse.json({
      error: 'Password recovery is temporarily unavailable.',
      ...(process.env.NODE_ENV !== 'production' ? { diagnostic } : {}),
    }, { status: 503 });
  }
}
