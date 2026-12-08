import { checkRiskViolation } from '@/lib/services/risk';

export type MonitoringRiskStage = {
  stage: string;
  name: string;
  target: number;
  dailyLoss: number;
  overallLoss: number;
  overallLossType: 'STATIC' | 'TRAILING';
  tradingDays: number;
};

export type MonitoringRiskInput = {
  phase: 'EVALUATION' | 'FUNDED';
  currentStage: string;
  startingBalance: number;
  highestEquity: number;
  balance: number;
  equity: number;
  startOfDayBalance: number;
  qualifyingDays: number;
  dailyLoss: number;
  overallLoss: number;
  overallLossType: 'STATIC' | 'TRAILING';
  dailyLossCalculation?: 'START_BALANCE_PERCENT' | 'OPENING_EQUITY_FIXED_ALLOWANCE';
  bestDayPercent?: number | null;
  bestDayConsistencyLimitPercent?: number;
  stage: MonitoringRiskStage | null;
  stages: MonitoringRiskStage[];
};

export type MonitoringRiskDecision =
  | { kind: 'BREACH'; dailyFloor: number; overallFloor: number; violations: ReturnType<typeof checkRiskViolation>['violations'] }
  | { kind: 'STAGE_PASSED'; dailyFloor: number; overallFloor: number; nextStage: string }
  | { kind: 'FUNDED_PHASE_READY'; dailyFloor: number; overallFloor: number }
  | { kind: 'ACTIVE'; dailyFloor: number; overallFloor: number }
  | { kind: 'RULES_UNAVAILABLE' };

export function decideMonitoringRisk(input: MonitoringRiskInput): MonitoringRiskDecision {
  const stage = input.phase === 'EVALUATION' ? input.stage : null;
  const currentIndex = input.stages.findIndex((item) => item.stage === input.currentStage);
  if (input.phase === 'EVALUATION' && (!stage || stage.stage !== input.currentStage || currentIndex < 0 ||
      !Number.isFinite(stage.target) || stage.target < 0.01 || stage.target > 100 ||
      !Number.isInteger(stage.tradingDays) || stage.tradingDays < 1 || stage.tradingDays > 365)) {
    return { kind: 'RULES_UNAVAILABLE' };
  }
  const dailyLoss = stage?.dailyLoss ?? input.dailyLoss;
  const overallLoss = stage?.overallLoss ?? input.overallLoss;
  if (![input.startingBalance, input.highestEquity, input.balance, input.equity, input.startOfDayBalance, dailyLoss, overallLoss]
    .every(Number.isFinite) || input.startingBalance <= 0 || input.highestEquity <= 0 || input.startOfDayBalance <= 0 ||
    dailyLoss < 0.01 || dailyLoss > 100 || overallLoss < 0.01 || overallLoss > 100) {
    return { kind: 'RULES_UNAVAILABLE' };
  }

  const overallLossType = stage?.overallLossType ?? input.overallLossType;
  if (overallLossType !== 'STATIC' && overallLossType !== 'TRAILING') {
    return { kind: 'RULES_UNAVAILABLE' };
  }

  const risk = checkRiskViolation(
    input.equity,
    input.startOfDayBalance,
    input.startingBalance,
    [Math.max(input.highestEquity, input.equity)],
    { dailyLoss, overallLoss, overallLossType, dailyLossCalculation: input.dailyLossCalculation },
  );
  if (risk.violations.length > 0) {
    return {
      kind: 'BREACH',
      dailyFloor: risk.dailyFloor,
      overallFloor: risk.trailingFloor,
      violations: risk.violations,
    };
  }

  if (input.phase === 'FUNDED') {
    return { kind: 'ACTIVE', dailyFloor: risk.dailyFloor, overallFloor: risk.trailingFloor };
  }

  if (!stage || !Number.isInteger(input.qualifyingDays) || input.qualifyingDays < 0) {
    return { kind: 'RULES_UNAVAILABLE' };
  }

  const targetBalance = input.startingBalance * (1 + stage.target / 100);
  if (input.balance < targetBalance || input.qualifyingDays < stage.tradingDays) {
    return { kind: 'ACTIVE', dailyFloor: risk.dailyFloor, overallFloor: risk.trailingFloor };
  }

  if (input.bestDayConsistencyLimitPercent !== undefined) {
    const limit = input.bestDayConsistencyLimitPercent;
    if (!Number.isFinite(limit) || limit <= 0 || limit > 100 || input.bestDayPercent === null ||
      input.bestDayPercent === undefined || !Number.isFinite(input.bestDayPercent) || input.bestDayPercent < 0) {
      return { kind: 'RULES_UNAVAILABLE' };
    }
    if (input.bestDayPercent > limit + 1e-9) {
      return { kind: 'ACTIVE', dailyFloor: risk.dailyFloor, overallFloor: risk.trailingFloor };
    }
  }

  const nextStage = input.stages[currentIndex + 1];
  return nextStage
    ? { kind: 'STAGE_PASSED', dailyFloor: risk.dailyFloor, overallFloor: risk.trailingFloor, nextStage: nextStage.stage }
    : { kind: 'FUNDED_PHASE_READY', dailyFloor: risk.dailyFloor, overallFloor: risk.trailingFloor };
}
