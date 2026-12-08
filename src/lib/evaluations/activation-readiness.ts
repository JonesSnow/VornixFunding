import { hasMatchingStartingBalance } from '@/lib/accounts/sale-eligibility';
import { isMonitoringFresh } from '@/lib/monitoring/freshness';
import type { AccountSize } from '@/types';

export type ActivationBlockCode =
  | 'PURCHASE_NOT_CONFIRMED'
  | 'EVALUATION_NOT_READY'
  | 'ACCOUNT_NOT_VERIFIED'
  | 'ACCOUNT_BALANCE_MISMATCH'
  | 'ACCOUNT_EQUITY_MISMATCH';

type ActivationReadinessInput = {
  paidOrderConfirmed: boolean;
  size: AccountSize;
  account: {
    status: string;
    accountMode: string;
    monitoringStatus: string;
    assignedAt: Date | null;
  } | null;
  snapshot: {
    timestamp: Date;
    balance: unknown;
    equity: unknown;
    terminalConnected: boolean;
  } | null;
  hasOpenPosition?: boolean;
  hasTradingDeal?: boolean;
  now?: Date | number;
};

export function getActivationBlockCode(input: ActivationReadinessInput): ActivationBlockCode | null {
  if (!input.paidOrderConfirmed) return 'PURCHASE_NOT_CONFIRMED';
  if (!input.account) return 'EVALUATION_NOT_READY';
  if (input.account.status !== 'ASSIGNED' || input.account.accountMode !== 'DEMO' ||
      input.account.monitoringStatus !== 'HEALTHY' || !input.snapshot?.terminalConnected ||
      !isMonitoringFresh(input.snapshot.timestamp, input.now) || !input.account.assignedAt ||
      input.snapshot.timestamp <= input.account.assignedAt) {
    return 'ACCOUNT_NOT_VERIFIED';
  }
  if (!hasMatchingStartingBalance(input.snapshot.balance, input.size)) return 'ACCOUNT_BALANCE_MISMATCH';
  if (!hasMatchingStartingBalance(input.snapshot.equity, input.size)) return 'ACCOUNT_EQUITY_MISMATCH';
  return null;
}

export const activationBlockMessages: Record<ActivationBlockCode, string> = {
  PURCHASE_NOT_CONFIRMED: 'A confirmed purchase or complimentary order is required before allocation or activation.',
  EVALUATION_NOT_READY: 'A matching verified demo account is still needed.',
  ACCOUNT_NOT_VERIFIED: 'Waiting for a fresh connected MT5 report after assignment.',
  ACCOUNT_BALANCE_MISMATCH: 'The assigned demo balance does not match the programme size. Review the account.',
  ACCOUNT_EQUITY_MISMATCH: 'The assigned demo equity changed before activation. Review the account.',
};
