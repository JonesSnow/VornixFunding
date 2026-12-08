import { describe, expect, it } from 'vitest';
import { AccountSize, AccountStatus, ProductCategory } from '@/types';
import { selectAssignableAccounts, selectVisibleAccounts, type InventoryViewAccount } from '@/lib/accounts/inventory-view';

const accounts: InventoryViewAccount[] = [
  {
    id: 'a1', accountId: 'VNX-25-01', broker: 'North', server: 'North-Demo', login: '10001',
    category: ProductCategory.BEGINNER, size: AccountSize.K25, currency: 'USD', leverage: 100,
    status: AccountStatus.AVAILABLE, lastHeartbeat: '2026-11-12T10:00:00.000Z', createdAt: '2026-11-01T10:00:00.000Z',
  },
  {
    id: 'a2', accountId: 'VNX-10-02', broker: 'West', server: 'West-Demo', login: '20002',
    category: ProductCategory.PRO, size: AccountSize.K10, currency: 'EUR', leverage: null,
    status: AccountStatus.ASSIGNED, lastHeartbeat: null, createdAt: '2026-11-03T10:00:00.000Z',
  },
  {
    id: 'a3', accountId: 'VNX-50-03', broker: 'North', server: 'North-Demo-2', login: '30003',
    category: ProductCategory.EXPERT, size: AccountSize.K50, currency: 'USD', leverage: 50,
    status: AccountStatus.PENDING_VERIFICATION, lastHeartbeat: '2026-11-13T10:00:00.000Z', createdAt: '2026-11-02T10:00:00.000Z',
  },
  {
    id: 'a4', accountId: 'VNX-05-04', broker: 'West', server: 'West-Demo', login: '40004',
    category: ProductCategory.BEGINNER, size: AccountSize.K5, currency: 'USD', leverage: 50,
    status: AccountStatus.RESERVED, lastHeartbeat: null, createdAt: '2026-11-04T10:00:00.000Z',
  },
];

const defaults = {
  search: '', status: 'ALL', category: 'ALL', size: 'ALL', currency: 'ALL',
  leverage: 'ALL', assignment: 'ALL', sortBy: 'created', sortDirection: 'desc',
} as const;

describe('inventory table view', () => {
  it('combines search, account metadata, status, leverage, and assignment filters', () => {
    const visible = selectVisibleAccounts(accounts, {
      ...defaults,
      search: 'west-demo',
      status: AccountStatus.ASSIGNED,
      category: ProductCategory.PRO,
      currency: 'EUR',
      leverage: 'WITHOUT',
      assignment: 'ASSIGNED',
    });

    expect(visible.map((account) => account.id)).toEqual(['a2']);
  });

  it('treats reserved accounts as assigned for inventory filters', () => {
    const visible = selectVisibleAccounts(accounts, { ...defaults, assignment: 'ASSIGNED' });

    expect(visible.map((account) => account.id)).toEqual(['a4', 'a2']);
  });

  it('sorts account sizes numerically and places unsynced accounts last', () => {
    const bySize = selectVisibleAccounts(accounts, { ...defaults, sortBy: 'size', sortDirection: 'asc' });
    const bySync = selectVisibleAccounts(accounts, { ...defaults, sortBy: 'lastSync', sortDirection: 'desc' });

    expect(bySize.map((account) => account.id)).toEqual(['a4', 'a2', 'a1', 'a3']);
    expect(bySync.map((account) => account.id)).toEqual(['a3', 'a1', 'a2', 'a4']);
  });

  it('offers only fresh, compatible demo accounts for assignment', () => {
    const eligible = [
      { ...accounts[0], id: 'fresh-demo', category: ProductCategory.BEGINNER, size: AccountSize.K10, accountMode: 'DEMO', monitoringStatus: 'HEALTHY' },
      { ...accounts[0], id: 'verified-idle-demo', category: ProductCategory.BEGINNER, size: AccountSize.K10, accountMode: 'DEMO', monitoringStatus: 'DISABLED' },
      { ...accounts[0], id: 'stale-demo', category: ProductCategory.BEGINNER, size: AccountSize.K10, accountMode: 'DEMO', monitoringStatus: 'STALE' },
      { ...accounts[0], id: 'real-account', category: ProductCategory.BEGINNER, size: AccountSize.K10, accountMode: 'REAL', monitoringStatus: 'HEALTHY' },
      { ...accounts[0], id: 'wrong-currency', category: ProductCategory.BEGINNER, size: AccountSize.K10, currency: 'EUR', accountMode: 'DEMO', monitoringStatus: 'HEALTHY' },
    ];

    expect(selectAssignableAccounts(eligible, {
      category: ProductCategory.BEGINNER,
      size: AccountSize.K10,
      currency: 'USD',
    }).map((account) => account.id)).toEqual(['fresh-demo', 'verified-idle-demo']);
  });
});

