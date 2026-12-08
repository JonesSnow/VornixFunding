import { createHmac, randomUUID } from 'node:crypto';
import { getPrisma } from '@/lib/prisma';

type ConsumeRateLimitInput = {
  scope: string;
  identity: string;
  limit: number;
  windowMs: number;
};

export type RateLimitDecision =
  | { status: 'allowed' }
  | { status: 'limited'; retryAfterSeconds: number }
  | { status: 'unavailable' };

const CLEANUP_AFTER_ATTEMPTS = 100;
const EXPIRED_RETENTION_MS = 24 * 60 * 60 * 1000;
let attemptsSinceCleanup = 0;

export async function consumeRateLimit(input: ConsumeRateLimitInput): Promise<RateLimitDecision> {
  const prisma = getPrisma();
  const identity = input.identity.trim().toLowerCase();
  const secret = process.env.EMAIL_OTP_SECRET || process.env.NEXTAUTH_SECRET;
  if (!prisma || !/^[a-z0-9-]{1,64}$/.test(input.scope) || !identity || identity.length > 512 ||
      !secret || secret.length < 32 ||
      !Number.isInteger(input.limit) || input.limit < 1 || input.limit > 1_000_000 ||
      !Number.isSafeInteger(input.windowMs) || input.windowMs < 1_000 || input.windowMs > 30 * 24 * 60 * 60 * 1000) {
    return { status: 'unavailable' };
  }

  const identityHash = createHmac('sha256', secret).update(identity).digest('hex');
  const key = `${input.scope}:${identityHash}`;
  const now = new Date();
  const nextReset = new Date(now.getTime() + input.windowMs);

  try {
    const rows = await prisma.$queryRaw<Array<{ count: number; resetAt: Date }>>`
      INSERT INTO "RateLimit" ("id", "key", "count", "resetAt")
      VALUES (${randomUUID()}, ${key}, 1, ${nextReset})
      ON CONFLICT ("key") DO UPDATE
      SET "count" = CASE
            WHEN "RateLimit"."resetAt" <= ${now} THEN 1
            ELSE LEAST("RateLimit"."count" + 1, ${input.limit + 1})
          END,
          "resetAt" = CASE
            WHEN "RateLimit"."resetAt" <= ${now} THEN ${nextReset}
            ELSE "RateLimit"."resetAt"
          END
      RETURNING "count", "resetAt"
    `;
    const bucket = rows[0];
    if (!bucket) return { status: 'unavailable' };

    attemptsSinceCleanup += 1;
    if (attemptsSinceCleanup >= CLEANUP_AFTER_ATTEMPTS) {
      attemptsSinceCleanup = 0;
      void prisma.rateLimit.deleteMany({ where: { resetAt: { lt: new Date(now.getTime() - EXPIRED_RETENTION_MS) } } }).catch(() => undefined);
    }

    if (bucket.count > input.limit) {
      return {
        status: 'limited',
        retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt.getTime() - now.getTime()) / 1000)),
      };
    }
    return { status: 'allowed' };
  } catch {
    return { status: 'unavailable' };
  }
}
