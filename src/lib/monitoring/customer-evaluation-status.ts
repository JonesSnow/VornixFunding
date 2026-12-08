import { isMonitoringFresh } from '@/lib/monitoring/freshness';

export type CustomerEvaluationRiskStatusKey =
  | 'WAITING_FOR_ACCOUNT'
  | 'MONITORING_PAUSED'
  | 'EVALUATION_FAILED'
  | 'MONITORING_DELAYED'
  | 'ASSESSMENT_PENDING'
  | 'WITHIN_LIMITS'
  | 'WARNING'
  | 'RULE_REVIEW'
  | 'PROGRESSION_REVIEW'
  | 'ASSESSMENT_ISSUE';

export type CustomerEvaluationRiskStatus = {
  key: CustomerEvaluationRiskStatusKey;
  label: string;
  detail: string;
  tone: 'neutral' | 'success' | 'warning' | 'danger';
  rulebookVersion: string | null;
  checkedAt: Date | null;
};

type CustomerRiskCalculation = {
  snapshotId: string;
  status: string;
  rulebookVersion: string;
  calculatedAt: Date | string;
};

type CustomerSnapshot = {
  id: string;
  timestamp: Date | string;
  terminalConnected: boolean;
} | null;

type CustomerEvaluationRiskStatusInput = {
  evaluationStatus: string;
  hasAccount: boolean;
  snapshot: CustomerSnapshot;
  calculation: CustomerRiskCalculation | null;
  now?: Date;
};

const statusCopy: Record<Exclude<CustomerEvaluationRiskStatusKey, 'WITHIN_LIMITS' | 'WARNING' | 'RULE_REVIEW' | 'PROGRESSION_REVIEW'>, Omit<CustomerEvaluationRiskStatus, 'key' | 'rulebookVersion' | 'checkedAt'>> = {
  WAITING_FOR_ACCOUNT: {
    label: 'Waiting for demo account',
    detail: 'Your purchase is recorded. A verified demo account matching this offer must be assigned before monitoring starts.',
    tone: 'neutral',
  },
  MONITORING_PAUSED: {
    label: 'Monitoring paused',
    detail: 'Monitoring is not active for this evaluation.',
    tone: 'neutral',
  },
  EVALUATION_FAILED: {
    label: 'Evaluation failed',
    detail: 'This evaluation has failed and monitoring has been stopped.',
    tone: 'danger',
  },
  MONITORING_DELAYED: {
    label: 'Waiting for a fresh MT5 update',
    detail: 'Current connected account data is not available. Missing or stale data does not count as a rule breach.',
    tone: 'warning',
  },
  ASSESSMENT_PENDING: {
    label: 'Risk assessment pending',
    detail: 'A fresh MT5 update is available; its rules check has not yet been recorded.',
    tone: 'neutral',
  },
  ASSESSMENT_ISSUE: {
    label: 'Risk assessment needs review',
    detail: 'Required rules or MT5 risk data were incomplete. Missing information alone is not a breach.',
    tone: 'warning',
  },
};

function status(
  key: CustomerEvaluationRiskStatusKey,
  details: Partial<Pick<CustomerEvaluationRiskStatus, 'label' | 'detail' | 'tone' | 'rulebookVersion' | 'checkedAt'>> = {},
): CustomerEvaluationRiskStatus {
  const copy = key in statusCopy
    ? statusCopy[key as keyof typeof statusCopy]
    : { label: '', detail: '', tone: 'neutral' as const };
  return {
    key,
    label: details.label ?? copy.label,
    detail: details.detail ?? copy.detail,
    tone: details.tone ?? copy.tone,
    rulebookVersion: details.rulebookVersion ?? null,
    checkedAt: details.checkedAt ?? null,
  };
}

export function getCustomerEvaluationRiskStatus(input: CustomerEvaluationRiskStatusInput): CustomerEvaluationRiskStatus {
  if (input.evaluationStatus === 'FAILED') return status('EVALUATION_FAILED');
  if (input.evaluationStatus === 'SUSPENDED') return status('MONITORING_PAUSED', {
    label: 'Evaluation paused', detail: 'Trading is paused while VORNIX reviews this account. No rule breach has been recorded.', tone: 'warning',
  });
  if (['COMPLETED', 'PASSED'].includes(input.evaluationStatus)) return status('MONITORING_PAUSED');
  if (!input.hasAccount) return status('WAITING_FOR_ACCOUNT');
  if (input.evaluationStatus === 'PENDING') return status('ASSESSMENT_PENDING', {
    label: 'Awaiting activation', detail: 'Your demo account is assigned. Activation follows its first verified MT5 check.',
  });
  if (input.evaluationStatus !== 'ACTIVE') return status('MONITORING_PAUSED');

  const now = input.now ?? new Date();
  const snapshot = input.snapshot;
  if (!snapshot || !snapshot.terminalConnected || !isMonitoringFresh(snapshot.timestamp, now)) {
    return status('MONITORING_DELAYED');
  }

  const calculation = input.calculation;
  if (!calculation || calculation.snapshotId !== snapshot.id) return status('ASSESSMENT_PENDING');

  const details = {
    rulebookVersion: calculation.rulebookVersion,
    checkedAt: new Date(calculation.calculatedAt),
  };
  switch (calculation.status) {
    case 'WITHIN_LIMITS':
      return status('WITHIN_LIMITS', { ...details, label: 'Within configured limits', detail: 'The latest verified MT5 update was checked against this programme’s current rules.', tone: 'success' });
    case 'WARNING':
      return status('WARNING', { ...details, label: 'Risk warning', detail: 'The latest verified MT5 update records a warning. Review your programme rules.', tone: 'warning' });
    case 'BREACHED':
      return status('RULE_REVIEW', { ...details, label: 'Rule limit reached', detail: 'A verified snapshot recorded a rule limit event. Your evaluation status reflects the recorded review.', tone: 'danger' });
    case 'STAGE_PASSED':
    case 'FUNDED_PHASE_READY':
      return status('PROGRESSION_REVIEW', { ...details, label: 'Progression review', detail: 'Your latest snapshot meets the stage criteria. The next step is being processed.', tone: 'success' });
    case 'RULES_UNAVAILABLE':
    case 'RISK_DATA_UNAVAILABLE':
      return status('ASSESSMENT_ISSUE', details);
    default:
      return status('ASSESSMENT_PENDING');
  }
}
