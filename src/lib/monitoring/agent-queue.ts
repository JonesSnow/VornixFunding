import { AccountStatus, type Prisma } from '@prisma/client';

export function monitoringQueueWhere(): Prisma.MT5AccountWhereInput {
  return {
    OR: [
      { status: AccountStatus.PENDING_VERIFICATION },
      { status: AccountStatus.ASSIGNED, customerId: { not: null }, evaluations: { some: { status: { in: ['PENDING', 'ACTIVE'] } } } },
    ],
    password: { not: null },
  };
}

export const IDLE_STOCK_RECHECK_MS = 48 * 60 * 60 * 1000;

export function idleStockRecheckWhere(now = new Date()): Prisma.MT5AccountWhereInput {
  return {
    status: AccountStatus.AVAILABLE,
    customerId: null,
    password: { not: null },
    OR: [
      { lastVerifiedAt: null },
      { lastVerifiedAt: { lte: new Date(now.getTime() - IDLE_STOCK_RECHECK_MS) } },
    ],
  };
}
