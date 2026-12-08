/**
 * VORNIX User Registration API
 * Phase 1: Auth Infrastructure
 */

import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { getPrisma, isMockModeEnabled } from '@/lib/prisma';
import { issueEmailOtp } from '@/lib/email/otp';
import { normalizeReferralCode } from '@/lib/referrals/code';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    const name = typeof body?.name === 'string' ? body.name.trim() : undefined;
    const referralInput = typeof body?.referralCode === 'string' ? body.referralCode : '';
    const referralCode = referralInput ? normalizeReferralCode(referralInput) : null;
    if (referralInput && !referralCode) return NextResponse.json({ error: 'This referral link is invalid.' }, { status: 400 });

    // Validation
    if (!email || !password) {
      return NextResponse.json(
        { error: 'Email and password are required' },
        { status: 400 }
      );
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (email.length > 254 || !emailRegex.test(email)) {
      return NextResponse.json(
        { error: 'Invalid email format' },
        { status: 400 }
      );
    }

    if (password.length < 8) {
      return NextResponse.json(
        { error: 'Password must be at least 8 characters' },
        { status: 400 }
      );
    }

    if (Buffer.byteLength(password, 'utf8') > 72 || isMockModeEnabled()) {
      return NextResponse.json(
        { error: isMockModeEnabled() ? 'Registration is unavailable until the database is configured' : 'Password is too long' },
        { status: isMockModeEnabled() ? 503 : 400 }
      );
    }

    const prisma = getPrisma();
    if (!prisma) {
      return NextResponse.json(
        { error: 'Registration is temporarily unavailable' },
        { status: 503 }
      );
    }

    // Check if user exists
    const existingUser = await prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      return NextResponse.json(
        { error: 'User already exists' },
        { status: 409 }
      );
    }

    const campaign = referralCode ? await prisma.referralCampaign.findUnique({ where: { id: 'default' } }) : null;
    const referrer = referralCode && (campaign?.signupEnabled ?? true)
      ? await prisma.user.findUnique({ where: { referralCode }, select: { id: true, email: true, emailVerified: true, role: true } })
      : null;
    if (referralCode && (!referrer?.emailVerified || referrer.email === email || referrer.role !== 'CUSTOMER')) {
      return NextResponse.json({ error: 'This referral link is unavailable.' }, { status: 400 });
    }

    // Keep the account pending until its email address has been verified.
    const hashedPassword = await bcrypt.hash(password, 12);
    const otp = await issueEmailOtp({
      email,
      purpose: 'SIGN_UP',
      name: name || null,
      passwordHash: hashedPassword,
      ...(referrer ? { resourceId: referrer.id } : {}),
    });
    if (otp.status === 'rate_limited') {
      return NextResponse.json({ error: 'Wait a minute before requesting another verification code.' }, { status: 429 });
    }
    if (otp.status !== 'sent') {
      return NextResponse.json({ error: 'Email verification is temporarily unavailable. No account was created.' }, { status: 503 });
    }

    return NextResponse.json(
      { message: 'A verification code has been sent to your email address.' },
      { status: 202 }
    );
  } catch (error) {
    const databaseCode = typeof error === 'object' && error !== null && 'code' in error
      ? String(error.code)
      : null;
    if (databaseCode === 'P2002') {
      return NextResponse.json(
        { error: 'User already exists' },
        { status: 409 }
      );
    }
    if (databaseCode === 'P1000' || databaseCode === 'P1001' || databaseCode === 'P1002' || databaseCode === 'P1017') {
      return NextResponse.json(
        { error: 'Registration is temporarily unavailable' },
        { status: 503 }
      );
    }
    console.error('Registration failed');
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
