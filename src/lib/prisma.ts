import { PrismaClient } from '@prisma/client';
import type { NextRequest } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { UserRole } from '@/types';
import { matchesSessionCredential } from '@/lib/auth/session-credential';

type PrismaGlobal = typeof globalThis & { vornixPrisma?: PrismaClient };

const globalForPrisma = globalThis as PrismaGlobal;
const mockModeRequested = process.env.VORNIX_MOCK_DATA === 'true';
let prisma: PrismaClient | null = null;

export const PRISMA_TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 15_000 } as const;

if (process.env.DATABASE_URL && !mockModeRequested) {
  try {
    prisma = globalForPrisma.vornixPrisma ?? new PrismaClient({ transactionOptions: PRISMA_TRANSACTION_OPTIONS });
    if (process.env.NODE_ENV !== 'production') globalForPrisma.vornixPrisma = prisma;
  } catch {
    console.error('Prisma client could not be initialized. Check the generated client and database configuration.');
  }
}

export function getPrisma(): PrismaClient | null {
  return prisma;
}

export function isDbAvailable(): boolean {
  return prisma !== null;
}

export function isMockModeEnabled(): boolean {
  return mockModeRequested || prisma === null;
}

async function getSessionToken(request: NextRequest) {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) return null;

  try {
    const token = await getToken({ req: request, secret });
    if (typeof token?.sub !== 'string') return null;
    const currentUser = await getCurrentSessionUser(token.sub, token.credentialTag);
    return currentUser ? { ...token, role: currentUser.role } : null;
  } catch {
    return null;
  }
}

export async function getUserIdFromSession(request: NextRequest): Promise<string | null> {
  const token = await getSessionToken(request);
  return typeof token?.sub === 'string' && token.sub.length > 0 ? token.sub : null;
}

export async function getCurrentUserRole(userId: string): Promise<UserRole | null> {
  if (!userId) return null;
  const client = getPrisma();
  if (!client) return null;

  try {
    const user = await client.user.findUnique({ where: { id: userId }, select: { role: true } });
    return user && Object.values(UserRole).includes(user.role as UserRole)
      ? user.role as UserRole
      : null;
  } catch {
    return null;
  }
}

/** Undefined means the database could not be checked; null means the session is invalid. */
export async function getCurrentSessionUser(userId: string, credentialTag: unknown): Promise<{ role: UserRole } | null | undefined> {
  const client = getPrisma();
  if (!userId) return null;
  if (!client) return undefined;
  try {
    const user = await client.user.findUnique({ where: { id: userId }, select: { password: true, emailVerified: true, role: true } });
    if (!user?.password || !user.emailVerified || !Object.values(UserRole).includes(user.role as UserRole) ||
        !matchesSessionCredential(userId, user.password, credentialTag)) return null;
    return { role: user.role as UserRole };
  } catch {
    return undefined;
  }
}

export async function getUserRoleFromSession(request: NextRequest): Promise<string | null> {
  const token = await getSessionToken(request);
  return token?.role ?? null;
}

/**
 * Verifies that a customer-owned evaluation belongs to the signed-in user.
 * Returns the evaluation (with its product) or null when not found / not owned.
 */
export async function getCustomerOwnedEvaluation(
  request: NextRequest,
  evaluationId: string,
): Promise<{ id: string; customerId: string } | null> {
  const userId = await getUserIdFromSession(request);
  if (!userId || !evaluationId) return null;
  const client = getPrisma();
  if (!client) return null;
  try {
    const evaluation = await client.evaluation.findFirst({
      where: { id: evaluationId, customerId: userId },
      select: { id: true, customerId: true },
    });
    return evaluation ?? null;
  } catch {
    return null;
  }
}
