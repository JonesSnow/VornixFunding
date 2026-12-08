import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import type { EmailOtp, EmailOtpPurpose, Prisma } from '@prisma/client';
import { getPrisma, PRISMA_TRANSACTION_OPTIONS } from '@/lib/prisma';
import { consumeRateLimit } from '@/lib/auth/rate-limit';
import { isEmailDeliveryConfigured, sendEmailMessage } from './mailer';
import { buildOtpEmail } from './templates';

const OTP_LIFETIME_MS = 10 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;

type IssueEmailOtpInput = {
  email: string;
  purpose: EmailOtpPurpose;
  name?: string | null;
  passwordHash?: string | null;
  userId?: string | null;
  resourceId?: string | null;
};

type IssueEmailOtpResult = { status: 'sent' | 'rate_limited' | 'unavailable' };

function getOtpSecret(): string | null {
  const secret = process.env.EMAIL_OTP_SECRET || process.env.NEXTAUTH_SECRET;
  return secret && secret.length >= 32 ? secret : null;
}

export function createEmailOtpCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, '0');
}

export function hashEmailOtp(email: string, purpose: EmailOtpPurpose, code: string): string {
  const secret = getOtpSecret();
  if (!secret) throw new Error('Email OTP signing secret is unavailable.');
  return createHmac('sha256', secret)
    .update(`${email.trim().toLowerCase()}\u0000${purpose}\u0000${code}`)
    .digest('hex');
}

export async function issueEmailOtp(input: IssueEmailOtpInput): Promise<IssueEmailOtpResult> {
  const prisma = getPrisma();
  if (!prisma || !getOtpSecret() || !isEmailDeliveryConfigured()) return { status: 'unavailable' };

  const email = input.email.trim().toLowerCase();
  const recipientLimit = await consumeRateLimit({
    scope: `email-otp-${input.purpose.toLowerCase().replaceAll('_', '-')}`,
    identity: email,
    limit: 5,
    windowMs: 60 * 60 * 1000,
  });
  if (recipientLimit.status === 'limited') return { status: 'rate_limited' };
  if (recipientLimit.status === 'unavailable') return { status: 'unavailable' };

  const totalLimit = await consumeRateLimit({
    scope: 'email-otp-global',
    identity: 'vornix',
    limit: 300,
    windowMs: 24 * 60 * 60 * 1000,
  });
  if (totalLimit.status === 'limited') return { status: 'rate_limited' };
  if (totalLimit.status === 'unavailable') return { status: 'unavailable' };

  const now = new Date();
  let issued: { status: 'issued'; id: string; code: string; codeHash: string } | { status: 'rate_limited' };
  try {
    issued = await prisma.$transaction(async (tx) => {
      const current = await tx.emailOtp.findUnique({
        where: { email_purpose: { email, purpose: input.purpose } },
        select: { createdAt: true },
      });
      if (current && now.getTime() - current.createdAt.getTime() < OTP_RESEND_COOLDOWN_MS) {
        return { status: 'rate_limited' as const };
      }

      const code = createEmailOtpCode();
      const codeHash = hashEmailOtp(email, input.purpose, code);
      const challenge = await tx.emailOtp.upsert({
        where: { email_purpose: { email, purpose: input.purpose } },
        create: {
          email,
          purpose: input.purpose,
          codeHash,
          name: input.name ?? null,
          passwordHash: input.passwordHash ?? null,
          userId: input.userId ?? null,
          resourceId: input.resourceId ?? null,
          expiresAt: new Date(now.getTime() + OTP_LIFETIME_MS),
        },
        update: {
          codeHash,
          name: input.name ?? null,
          passwordHash: input.passwordHash ?? null,
          userId: input.userId ?? null,
          resourceId: input.resourceId ?? null,
          attempts: 0,
          expiresAt: new Date(now.getTime() + OTP_LIFETIME_MS),
          createdAt: now,
        },
        select: { id: true },
      });
      return { status: 'issued' as const, id: challenge.id, code, codeHash };
    }, { ...PRISMA_TRANSACTION_OPTIONS, isolationLevel: 'Serializable' });
    if (issued.status === 'rate_limited') return issued;
  } catch {
    return { status: 'unavailable' };
  }

  try {
    await sendEmailMessage({ to: email, ...buildOtpEmail(input.purpose, issued.code) });
    return { status: 'sent' };
  } catch {
    // A failed older send must not delete a newer code issued by a concurrent request.
    await prisma.emailOtp.deleteMany({ where: { id: issued.id, codeHash: issued.codeHash } }).catch(() => undefined);
    return { status: 'unavailable' };
  }
}

export async function consumeEmailOtp(
  tx: Prisma.TransactionClient,
  input: { email: string; purpose: EmailOtpPurpose; code: string; userId?: string; resourceId?: string },
): Promise<EmailOtp | null> {
  const email = input.email.trim().toLowerCase();
  const challenge = await tx.emailOtp.findUnique({
    where: { email_purpose: { email, purpose: input.purpose } },
  });
  if (!challenge) return null;

  const now = new Date();
  if (challenge.expiresAt.getTime() <= now.getTime() || challenge.attempts >= MAX_OTP_ATTEMPTS) {
    await tx.emailOtp.deleteMany({ where: { id: challenge.id, codeHash: challenge.codeHash } });
    return null;
  }
  if ((input.userId && challenge.userId !== input.userId) ||
      (input.resourceId && challenge.resourceId !== input.resourceId)) return null;

  let matches = false;
  try {
    const expected = Buffer.from(challenge.codeHash, 'hex');
    const supplied = Buffer.from(hashEmailOtp(email, input.purpose, input.code), 'hex');
    matches = expected.length === supplied.length && timingSafeEqual(expected, supplied);
  } catch {
    matches = false;
  }
  if (!matches) {
    const nextAttempts = challenge.attempts + 1;
    const updated = await tx.emailOtp.updateMany({
      where: { id: challenge.id, codeHash: challenge.codeHash, attempts: challenge.attempts, expiresAt: { gt: now } },
      data: { attempts: { increment: 1 } },
    });
    if (updated.count === 1 && nextAttempts >= MAX_OTP_ATTEMPTS) {
      await tx.emailOtp.deleteMany({ where: { id: challenge.id, codeHash: challenge.codeHash, attempts: nextAttempts } });
    }
    return null;
  }

  // Conditional deletion makes each code single-use even when two requests race.
  const consumed = await tx.emailOtp.deleteMany({
    where: { id: challenge.id, codeHash: challenge.codeHash, attempts: challenge.attempts, expiresAt: { gt: now } },
  });
  return consumed.count === 1 ? challenge : null;
}
