import { describe, expect, it } from 'vitest';
import { decideMonitoringRisk, type MonitoringRiskInput } from '@/lib/evaluations/monitoring-risk';

const stageOne = { stage: 'ONE', name: 'Foundation', target: 5, dailyLoss: 5, overallLoss: 10, overallLossType: 'STATIC' as const, tradingDays: 3 };
const stageTwo = { stage: 'TWO', name: 'Consistency', target: 4, dailyLoss: 5, overallLoss: 10, overallLossType: 'STATIC' as const, tradingDays: 3 };

function input(overrides: Partial<MonitoringRiskInput> = {}): MonitoringRiskInput {
  return {
    phase: 'EVALUATION',
    currentStage: 'ONE',
    startingBalance: 10_000,
    highestEquity: 10_000,
    balance: 10_100,
    equity: 10_100,
    startOfDayBalance: 10_000,
    qualifyingDays: 2,
    dailyLoss: 5,
    overallLoss: 10,
    overallLossType: 'STATIC',
    stage: stageOne,
    stages: [stageOne, stageTwo],
    ...overrides,
  };
}

describe('MT5 snapshot risk and progression decisions', () => {
  it('does not progress before both the target and minimum trading days are met', () => {
    expect(decideMonitoringRisk(input({ balance: 10_600, qualifyingDays: 2 })).kind).toBe('ACTIVE');
    expect(decideMonitoringRisk(input({ balance: 10_400, qualifyingDays: 3 })).kind).toBe('ACTIVE');
  });

  it('moves to the next stage only after target and qualifying days are met', () => {
    expect(decideMonitoringRisk(input({ balance: 10_500, qualifyingDays: 3 }))).toMatchObject({
      kind: 'STAGE_PASSED',
      nextStage: 'TWO',
    });
  });

  it('holds a new-rulebook stage at the 30% best-day threshold until profit is distributed', () => {
    expect(decideMonitoringRisk(input({
      balance: 10_500, qualifyingDays: 3, bestDayPercent: 40, bestDayConsistencyLimitPercent: 30,
    })).kind).toBe('ACTIVE');
    expect(decideMonitoringRisk(input({
      balance: 10_500, qualifyingDays: 3, bestDayPercent: 30, bestDayConsistencyLimitPercent: 30,
    })).kind).toBe('STAGE_PASSED');
  });

  it('applies new opening-equity daily loss only when the product opts in', () => {
    expect(decideMonitoringRisk(input({
      balance: 11_600, equity: 11_500, startOfDayBalance: 12_000,
      dailyLossCalculation: 'OPENING_EQUITY_FIXED_ALLOWANCE',
    }))).toMatchObject({ kind: 'BREACH', dailyFloor: 11_500 });
  });

  it('moves the final evaluation stage into the funded phase', () => {
    expect(decideMonitoringRisk(input({ currentStage: 'TWO', stage: stageTwo, stages: [stageOne, stageTwo], balance: 10_400, qualifyingDays: 3 })))
      .toMatchObject({ kind: 'FUNDED_PHASE_READY' });
  });

  it('keeps direct-funded accounts in the funded phase without a profit target', () => {
    expect(decideMonitoringRisk(input({ phase: 'FUNDED', stage: null, stages: [], dailyLoss: 4, overallLoss: 6, balance: 20_000, qualifyingDays: 1 })))
      .toMatchObject({ kind: 'ACTIVE' });
  });

  it('records a hard breach when equity reaches the configured floor', () => {
    expect(decideMonitoringRisk(input({ equity: 9_500 }))).toMatchObject({
      kind: 'BREACH',
      violations: expect.arrayContaining([expect.objectContaining({ type: 'DAILY_LOSS' })]),
    });
  });

  it('uses the stage trailing floor derived from the verified equity high water', () => {
    const result = decideMonitoringRisk(input({
      highestEquity: 15_000,
      balance: 13_900,
      equity: 13_900,
      startOfDayBalance: 14_500,
      stage: { ...stageOne, overallLossType: 'TRAILING' },
    }));

    expect(result).toMatchObject({
      kind: 'BREACH',
      dailyFloor: 13_775,
      overallFloor: 14_000,
      violations: expect.arrayContaining([expect.objectContaining({ type: 'OVERALL_TRAILING' })]),
    });
  });

  it('keeps static loss anchored to starting balance despite a higher equity peak', () => {
    const result = decideMonitoringRisk(input({
      highestEquity: 15_000,
      balance: 9_400,
      equity: 9_400,
      startOfDayBalance: 9_800,
      stage: stageOne,
    }));

    expect(result).toMatchObject({ kind: 'ACTIVE', overallFloor: 9_000 });
  });

  it('does not invent a breach when stage rules are missing', () => {
    expect(decideMonitoringRisk(input({ stage: null, stages: [] }))).toMatchObject({ kind: 'RULES_UNAVAILABLE' });
    expect(decideMonitoringRisk(input({ stage: null, stages: [], equity: 9_000 }))).toMatchObject({ kind: 'RULES_UNAVAILABLE' });
  });

  it.each([
    ['negative daily loss', { dailyLoss: -5 }],
    ['missing profit target', { target: Number.NaN }],
    ['invalid minimum days', { tradingDays: Number.NaN }],
  ])('does not fail or advance a trader using %s', (_name, invalid) => {
    expect(decideMonitoringRisk(input({
      stage: { ...stageOne, ...invalid }, balance: 10_600, equity: 10_600, qualifyingDays: 3,
    }))).toMatchObject({ kind: 'RULES_UNAVAILABLE' });
  });

  it('does not advance using a stage that differs from the recorded current stage', () => {
    expect(decideMonitoringRisk(input({
      currentStage: 'TWO', stage: stageOne, balance: 10_600, equity: 10_600, qualifyingDays: 3,
    }))).toMatchObject({ kind: 'RULES_UNAVAILABLE' });
  });
});
