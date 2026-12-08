import { describe, expect, it } from 'vitest';
import { AccountSize } from '@/types';
import { getActivationBlockCode } from '@/lib/evaluations/activation-readiness';

const now = new Date('2026-11-17T12:00:00.000Z');
const ready = {
  paidOrderConfirmed: true,
  size: AccountSize.K10,
  account: { status: 'ASSIGNED', accountMode: 'DEMO', monitoringStatus: 'HEALTHY', assignedAt: new Date(now.getTime() - 60_000) },
  snapshot: { timestamp: new Date(now.getTime() - 1_000), balance: '10000.00', equity: '10000.00', terminalConnected: true },
  hasOpenPosition: false,
  hasTradingDeal: false,
  now,
};

describe('paid MT5 evaluation activation readiness', () => {
  it('allows an existing paid customer to activate after a clean assigned report', () => {
    expect(getActivationBlockCode(ready)).toBeNull();
  });

  it.each([
    ['unpaid order', { paidOrderConfirmed: false }, 'PURCHASE_NOT_CONFIRMED'],
    ['no account', { account: null }, 'EVALUATION_NOT_READY'],
    ['old report', { snapshot: { ...ready.snapshot, timestamp: new Date(now.getTime() - 120_000) } }, 'ACCOUNT_NOT_VERIFIED'],
    ['wrong balance', { snapshot: { ...ready.snapshot, balance: '9900.00' } }, 'ACCOUNT_BALANCE_MISMATCH'],
    ['floating loss', { snapshot: { ...ready.snapshot, equity: '9900.00' } }, 'ACCOUNT_EQUITY_MISMATCH'],
  ])('shows why activation waits for %s', (_name, change, expected) => {
    expect(getActivationBlockCode({ ...ready, ...change })).toBe(expected);
  });

  it('does not reject a reset account because MT5 retains old history or positions', () => {
    expect(getActivationBlockCode({ ...ready, hasOpenPosition: true, hasTradingDeal: true })).toBeNull();
  });
});
