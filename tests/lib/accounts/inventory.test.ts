import { describe, expect, it } from 'vitest';
import {
  getAvailableAccounts,
  getAccountById,
  getAccounts,
  getInventoryCounts,
  updateAccountStatus,
  validateUpdateAccountStatusInput,
} from '@/lib/accounts/inventory';
import { AccountSize, AccountStatus, ProductCategory } from '@/types';

describe('MT5 inventory without a configured database', () => {
  it('does not fabricate available accounts', async () => {
    await expect(getAvailableAccounts(ProductCategory.PRO, AccountSize.K25)).resolves.toEqual([]);
    await expect(getAccounts()).resolves.toEqual([]);
    await expect(getAccountById('missing')).resolves.toBeNull();
  });

  it('does not report a successful status change without persistence', async () => {
    await expect(updateAccountStatus({ accountId: 'acc-1', status: AccountStatus.SUSPENDED }))
      .resolves.toMatchObject({ success: false, error: 'Database unavailable' });
  });

  it('returns empty inventory counts when no persisted records exist', async () => {
    await expect(getInventoryCounts()).resolves.toEqual({ total: 0, available: 0, byCategory: {}, bySize: {} });
  });

  it('validates account status update input', () => {
    expect(validateUpdateAccountStatusInput({ accountId: 'acc-1', status: AccountStatus.SUSPENDED })).toEqual({ valid: true });
    expect(validateUpdateAccountStatusInput({ accountId: '', status: AccountStatus.AVAILABLE }).valid).toBe(false);
    expect(validateUpdateAccountStatusInput({ accountId: 'acc-1', status: 'MADE_UP' }).valid).toBe(false);
  });
});
