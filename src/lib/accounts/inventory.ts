import { getPrisma, isMockModeEnabled } from '@/lib/prisma';
import { AccountStatus, ProductCategory, AccountSize, MT5Account as MT5AccountType, MT5AccountMode, MonitoringStatus } from '@/types';

type SafeAccountRecord = {
  id: string;
  accountId: string | null;
  broker: string;
  server: string;
  login: string;
  size: AccountSize;
  category: ProductCategory;
  currency: string;
  leverage: number | null;
  accountMode: MT5AccountMode;
  lastVerifiedAt: Date | null;
  verificationNote: string | null;
  monitoringStatus: MonitoringStatus;
  status: AccountStatus;
  customerId: string | null;
  assignedAt: Date | null;
  lastHeartbeat: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

const safeAccountSelect = {
  id: true,
  accountId: true,
  broker: true,
  server: true,
  login: true,
  size: true,
  category: true,
  currency: true,
  leverage: true,
  accountMode: true,
  lastVerifiedAt: true,
  verificationNote: true,
  monitoringStatus: true,
  status: true,
  customerId: true,
  assignedAt: true,
  lastHeartbeat: true,
  createdAt: true,
  updatedAt: true,
} as const;

function mapAccount(account: SafeAccountRecord): MT5AccountType {
  return {
    id: account.id,
    accountId: account.accountId ?? undefined,
    broker: account.broker,
    server: account.server,
    login: account.login,
    size: account.size,
    category: account.category,
    currency: account.currency,
    leverage: account.leverage,
    accountMode: account.accountMode,
    lastVerifiedAt: account.lastVerifiedAt,
    verificationNote: account.verificationNote,
    monitoringStatus: account.monitoringStatus,
    status: account.status,
    customerId: account.customerId ?? undefined,
    assignedAt: account.assignedAt ?? undefined,
    lastHeartbeat: account.lastHeartbeat ?? undefined,
    createdAt: account.createdAt,
    updatedAt: account.updatedAt,
  };
}

export function validateUpdateAccountStatusInput(data: unknown): { valid: boolean; error?: string } {
  if (!data || typeof data !== 'object') return { valid: false, error: 'Account details are required' };
  const value = data as { accountId?: unknown; status?: unknown };
  if (typeof value.accountId !== 'string' || value.accountId.trim().length < 1) {
    return { valid: false, error: 'Invalid accountId' };
  }
  if (typeof value.status !== 'string' || !Object.values(AccountStatus).includes(value.status as AccountStatus)) {
    return { valid: false, error: 'Invalid status' };
  }
  return { valid: true };
}

export async function getAvailableAccounts(category: ProductCategory, size: AccountSize): Promise<MT5AccountType[]> {
  const prisma = getPrisma();
  if (!prisma || isMockModeEnabled()) return [];

  const accounts = await prisma.mT5Account.findMany({
    where: { status: AccountStatus.AVAILABLE, category, size, accountMode: MT5AccountMode.DEMO },
    select: safeAccountSelect,
    orderBy: { createdAt: 'asc' },
  });
  return accounts.map((account) => mapAccount(account as SafeAccountRecord));
}

const adminTransitions: Record<AccountStatus, AccountStatus[]> = {
  [AccountStatus.PENDING_VERIFICATION]: [AccountStatus.SUSPENDED, AccountStatus.RETIRED],
  [AccountStatus.AVAILABLE]: [AccountStatus.PENDING_VERIFICATION, AccountStatus.SUSPENDED, AccountStatus.RETIRED],
  [AccountStatus.RESERVED]: [AccountStatus.PENDING_VERIFICATION, AccountStatus.SUSPENDED],
  [AccountStatus.ASSIGNED]: [AccountStatus.SUSPENDED],
  [AccountStatus.UNHEALTHY]: [AccountStatus.PENDING_VERIFICATION, AccountStatus.SUSPENDED, AccountStatus.RETIRED],
  [AccountStatus.SUSPENDED]: [AccountStatus.PENDING_VERIFICATION, AccountStatus.RETIRED],
  [AccountStatus.RETIRED]: [],
};

export async function updateAccountStatus(input: {
  accountId: string;
  status: AccountStatus;
  adminId?: string;
  notes?: string;
}): Promise<{ success: boolean; account?: MT5AccountType; error?: string }> {
  const prisma = getPrisma();
  if (!prisma || isMockModeEnabled()) return { success: false, error: 'Database unavailable' };

  try {
    const current = await prisma.mT5Account.findUnique({ where: { id: input.accountId }, select: { status: true } });
    if (!current) return { success: false, error: 'Account not found' };
    if (!adminTransitions[current.status].includes(input.status)) {
      return { success: false, error: 'This status change must be completed by verified MT5 monitoring or allocation.' };
    }

    const account = await prisma.mT5Account.update({
      where: { id: input.accountId },
      data: {
        status: input.status,
        ...(input.status === AccountStatus.PENDING_VERIFICATION ? {
          accountMode: MT5AccountMode.UNVERIFIED,
          lastVerifiedAt: null,
          monitoringStatus: MonitoringStatus.DISCONNECTED,
          verificationNote: input.notes?.slice(0, 300) ?? null,
        } : {}),
      },
      select: safeAccountSelect,
    });
    return { success: true, account: mapAccount(account as SafeAccountRecord) };
  } catch {
    return { success: false, error: 'Failed to update account status' };
  }
}

export async function getAccountById(id: string): Promise<MT5AccountType | null> {
  const prisma = getPrisma();
  if (!prisma || isMockModeEnabled()) return null;
  try {
    const account = await prisma.mT5Account.findUnique({ where: { id }, select: safeAccountSelect });
    return account ? mapAccount(account as SafeAccountRecord) : null;
  } catch {
    return null;
  }
}

export async function getAccounts(params?: {
  status?: AccountStatus;
  category?: ProductCategory;
  size?: AccountSize;
  available?: boolean;
}): Promise<MT5AccountType[]> {
  const prisma = getPrisma();
  if (!prisma || isMockModeEnabled()) return [];
  try {
    const accounts = await prisma.mT5Account.findMany({
      where: {
        ...(params?.status ? { status: params.status } : {}),
        ...(params?.category ? { category: params.category } : {}),
        ...(params?.size ? { size: params.size } : {}),
        ...(params?.available !== undefined ? { status: params.available ? AccountStatus.AVAILABLE : { not: AccountStatus.AVAILABLE } } : {}),
      },
      select: safeAccountSelect,
      orderBy: { createdAt: 'desc' },
    });
    return accounts.map((account) => mapAccount(account as SafeAccountRecord));
  } catch {
    return [];
  }
}

export async function getInventoryCounts(): Promise<{
  total: number;
  available: number;
  byCategory: Record<string, { total: number; available: number }>;
  bySize: Record<string, { total: number; available: number }>;
}> {
  const accounts = await getAccounts();
  const counts = {
    total: accounts.length,
    available: accounts.filter((account) => account.status === AccountStatus.AVAILABLE).length,
    byCategory: {} as Record<string, { total: number; available: number }>,
    bySize: {} as Record<string, { total: number; available: number }>,
  };

  for (const account of accounts) {
    const category = counts.byCategory[account.category] ??= { total: 0, available: 0 };
    const size = counts.bySize[account.size] ??= { total: 0, available: 0 };
    category.total++;
    size.total++;
    if (account.status === AccountStatus.AVAILABLE) {
      category.available++;
      size.available++;
    }
  }
  return counts;
}
