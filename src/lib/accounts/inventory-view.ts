import { AccountSize, AccountSizeLabel, AccountSizeValue, AccountStatus, ProductCategory } from '@/types';

export type InventoryViewAccount = {
  id: string;
  accountId: string | null;
  broker: string;
  server: string;
  login: string;
  category: ProductCategory;
  size: AccountSize;
  currency: string;
  leverage: number | null;
  status: AccountStatus;
  lastHeartbeat: string | Date | null;
  createdAt: string | Date;
};

export type AssignableAccount = InventoryViewAccount & {
  accountMode: string;
  monitoringStatus: string;
};

export type AssignmentCompatibility = {
  category: ProductCategory;
  size: AccountSize;
  currency: string;
};

export type InventoryViewFilters = {
  search: string;
  status: AccountStatus | 'ALL';
  category: ProductCategory | 'ALL';
  size: AccountSize | 'ALL';
  currency: string | 'ALL';
  leverage: 'ALL' | 'WITH' | 'WITHOUT';
  assignment: 'ALL' | 'ASSIGNED' | 'UNASSIGNED';
  sortBy: 'size' | 'status' | 'lastSync' | 'created';
  sortDirection: 'asc' | 'desc';
};

const statusOrder: Record<AccountStatus, number> = {
  [AccountStatus.PENDING_VERIFICATION]: 0,
  [AccountStatus.AVAILABLE]: 1,
  [AccountStatus.RESERVED]: 2,
  [AccountStatus.ASSIGNED]: 3,
  [AccountStatus.UNHEALTHY]: 4,
  [AccountStatus.SUSPENDED]: 5,
  [AccountStatus.RETIRED]: 6,
};

function isAssigned(status: AccountStatus): boolean {
  return status === AccountStatus.ASSIGNED || status === AccountStatus.RESERVED;
}

function timestamp(value: string | Date | null): number | null {
  if (value === null) return null;
  const parsed = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function selectVisibleAccounts<T extends InventoryViewAccount>(
  accounts: readonly T[],
  filters: InventoryViewFilters,
): T[] {
  const query = filters.search.trim().toLocaleLowerCase();
  const filtered = accounts.filter((account) => {
    const searchable = [
      account.accountId ?? '',
      account.login,
      account.server,
      account.broker,
      AccountSizeLabel[account.size],
      account.currency,
    ].join(' ').toLocaleLowerCase();

    return (!query || searchable.includes(query)) &&
      (filters.status === 'ALL' || account.status === filters.status) &&
      (filters.category === 'ALL' || account.category === filters.category) &&
      (filters.size === 'ALL' || account.size === filters.size) &&
      (filters.currency === 'ALL' || account.currency === filters.currency) &&
      (filters.leverage === 'ALL' || (filters.leverage === 'WITH' ? account.leverage !== null : account.leverage === null)) &&
      (filters.assignment === 'ALL' || (filters.assignment === 'ASSIGNED'
        ? isAssigned(account.status)
        : !isAssigned(account.status)));
  });

  return filtered
    .map((account, index) => ({ account, index }))
    .sort(({ account: a, index: aIndex }, { account: b, index: bIndex }) => {
      if (filters.sortBy === 'lastSync') {
        const aSync = timestamp(a.lastHeartbeat);
        const bSync = timestamp(b.lastHeartbeat);
        if (aSync === null && bSync !== null) return 1;
        if (bSync === null && aSync !== null) return -1;
        if (aSync !== null && bSync !== null && aSync !== bSync) {
          return filters.sortDirection === 'asc' ? aSync - bSync : bSync - aSync;
        }
      } else {
        const comparison = filters.sortBy === 'size'
          ? AccountSizeValue[a.size] - AccountSizeValue[b.size]
          : filters.sortBy === 'status'
            ? statusOrder[a.status] - statusOrder[b.status]
            : (timestamp(a.createdAt) ?? 0) - (timestamp(b.createdAt) ?? 0);
        if (comparison !== 0) return filters.sortDirection === 'asc' ? comparison : -comparison;
      }
      return aIndex - bIndex;
    })
    .map(({ account }) => account);
}

export function selectAssignableAccounts(
  accounts: readonly AssignableAccount[],
  compatibility: AssignmentCompatibility,
): AssignableAccount[] {
  return accounts.filter((account) =>
    account.status === AccountStatus.AVAILABLE &&
    account.accountMode === 'DEMO' &&
    ['HEALTHY', 'DISABLED'].includes(account.monitoringStatus) &&
    account.category === compatibility.category &&
    account.size === compatibility.size &&
    account.currency === compatibility.currency,
  );
}
