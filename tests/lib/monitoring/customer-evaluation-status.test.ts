import { describe, expect, it } from 'vitest';
import { getCustomerEvaluationRiskStatus } from '@/lib/monitoring/customer-evaluation-status';

const now = new Date('2026-11-15T12:00:00.000Z');
const snapshot = {
  id: 'snapshot-current',
  timestamp: new Date(now.getTime() - 10_000),
  terminalConnected: true,
};

function derive(overrides: Record<string, unknown> = {}) {
  return getCustomerEvaluationRiskStatus({
    evaluationStatus: 'ACTIVE',
    hasAccount: true,
    snapshot,
    calculation: null,
    now,
    ...overrides,
  });
}

describe('customer evaluation risk status', () => {
  it('does not report a risk decision without a fresh connected snapshot', () => {
    expect(derive({ snapshot: { ...snapshot, timestamp: new Date(now.getTime() - 90_001) } }).key).toBe('MONITORING_DELAYED');
    expect(derive({ snapshot: { ...snapshot, timestamp: new Date(now.getTime() + 1) } }).key).toBe('MONITORING_DELAYED');
    expect(derive({ snapshot: { ...snapshot, terminalConnected: false } }).key).toBe('MONITORING_DELAYED');
  });

  it('keeps the customer-facing assessment pending until it matches the latest snapshot', () => {
    expect(derive().key).toBe('ASSESSMENT_PENDING');
    expect(derive({ calculation: {
      snapshotId: 'older-snapshot', status: 'WITHIN_LIMITS', rulebookVersion: '2026-11-14', calculatedAt: now,
    } }).key).toBe('ASSESSMENT_PENDING');
  });

  it('shows a recorded decision with its ruleset version and checked time', () => {
    expect(derive({ calculation: {
      snapshotId: 'snapshot-current', status: 'WITHIN_LIMITS', rulebookVersion: '2026-11-14', calculatedAt: now,
    } })).toMatchObject({
      key: 'WITHIN_LIMITS',
      label: 'Within configured limits',
      rulebookVersion: '2026-11-14',
      checkedAt: now,
    });
  });

  it('distinguishes warnings, recorded breaches, and incomplete monitoring inputs', () => {
    const currentCalculation = { snapshotId: 'snapshot-current', rulebookVersion: '2026-11-14', calculatedAt: now };
    expect(derive({ calculation: { ...currentCalculation, status: 'WARNING' } }).key).toBe('WARNING');
    expect(derive({ calculation: { ...currentCalculation, status: 'BREACHED' } }).key).toBe('RULE_REVIEW');
    expect(derive({ calculation: { ...currentCalculation, status: 'RISK_DATA_UNAVAILABLE' } }).key).toBe('ASSESSMENT_ISSUE');
  });

  it('does not display an active risk status for unassigned or inactive evaluations', () => {
    expect(derive({ hasAccount: false })).toMatchObject({
      key: 'WAITING_FOR_ACCOUNT',
      detail: 'Your purchase is recorded. A verified demo account matching this offer must be assigned before monitoring starts.',
    });
    expect(derive({ evaluationStatus: 'FAILED' }).key).toBe('EVALUATION_FAILED');
    expect(derive({ evaluationStatus: 'SUSPENDED' })).toMatchObject({ key: 'MONITORING_PAUSED', label: 'Evaluation paused' });
  });
});
