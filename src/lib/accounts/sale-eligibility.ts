import { Prisma } from '@prisma/client';
import type { AccountSize as PrismaAccountSize, Prisma as PrismaTypes, ProductCategory as PrismaProductCategory } from '@prisma/client';
import { NON_TRADING_MT5_DEAL_TYPES } from '@/lib/monitoring/deal-classification';
import { IDLE_STOCK_RECHECK_MS } from '@/lib/monitoring/agent-queue';
import { AccountSize, AccountSizeValue, AccountStatus, MT5AccountMode } from '@/types';

export type CheckoutInventoryFilter = {
  category?: string;
  size?: string;
  currency?: string;
};

type InventoryClient = Pick<PrismaTypes.TransactionClient, 'mT5Account'>;

export function inventoryTradingDeals(resetConfirmedAt?: Date | null): PrismaTypes.MT5DealWhereInput {
  return {
    type: { notIn: [...NON_TRADING_MT5_DEAL_TYPES] },
    ...(resetConfirmedAt ? { occurredAt: { gte: resetConfirmedAt } } : {}),
  };
}

export function hasTradingSinceReset(deals: { occurredAt: Date }[], resetConfirmedAt?: Date | null): boolean {
  return deals.some((deal) => !resetConfirmedAt || deal.occurredAt >= resetConfirmedAt);
}

export function hasMatchingStartingBalance(balance: unknown, size: AccountSize): boolean {
  if (typeof balance !== 'number' && typeof balance !== 'string' && !(balance instanceof Prisma.Decimal)) return false;
  try {
    const actualBalance = new Prisma.Decimal(balance);
    const expectedBalance = new Prisma.Decimal(AccountSizeValue[size]);
    return actualBalance.isFinite() && actualBalance.minus(expectedBalance).abs().lessThan('0.01');
  } catch {
    return false;
  }
}

export async function findCheckoutEligibleAccounts(
  client: InventoryClient,
  filter: CheckoutInventoryFilter = {},
  now = new Date(),
): Promise<Array<{ id: string; category: string; size: string }>> {
  const candidates = await client.mT5Account.findMany({
    where: {
      status: AccountStatus.AVAILABLE,
      customerId: null,
      evaluations: { none: { status: { notIn: ['FAILED', 'COMPLETED', 'CANCELLED'] } } },
      accountMode: MT5AccountMode.DEMO,
      lastVerifiedAt: { gte: new Date(now.getTime() - IDLE_STOCK_RECHECK_MS), lte: now },
      currency: filter.currency?.toUpperCase() ?? 'USD',
      ...(filter.category ? { category: filter.category as PrismaProductCategory } : {}),
      ...(filter.size ? { size: filter.size as PrismaAccountSize } : {}),
      positions: { none: { isOpen: true } },
      OR: [{ resetConfirmedAt: { not: null } }, { deals: { none: inventoryTradingDeals() } }],
      accountSnapshots: { some: {} },
    },
    select: {
      id: true,
      category: true,
      size: true,
      lastVerifiedAt: true,
      resetConfirmedAt: true,
      deals: { where: inventoryTradingDeals(), orderBy: { occurredAt: 'desc' }, take: 1, select: { occurredAt: true } },
      accountSnapshots: {
        orderBy: { timestamp: 'desc' },
        take: 1,
        select: { timestamp: true, balance: true },
      },
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });

  return candidates.filter((candidate) => {
    const latestSnapshot = candidate.accountSnapshots[0];
    if (!candidate.lastVerifiedAt || candidate.lastVerifiedAt > now ||
        candidate.lastVerifiedAt.getTime() < now.getTime() - IDLE_STOCK_RECHECK_MS || !latestSnapshot) return false;
    if (candidate.resetConfirmedAt && (latestSnapshot.timestamp < candidate.resetConfirmedAt ||
        candidate.lastVerifiedAt < candidate.resetConfirmedAt || hasTradingSinceReset(candidate.deals, candidate.resetConfirmedAt))) return false;
    return hasMatchingStartingBalance(latestSnapshot?.balance, candidate.size as AccountSize);
  }).map(({ id, category, size }) => ({ id, category, size }));
}
