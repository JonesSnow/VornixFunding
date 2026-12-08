import { describe, expect, it } from 'vitest';
import {
  calculateStartOfDayBalance,
  assessOpenPositionRisk,
  calculateDailyLossFloor,
  calculateOpeningEquityDailyLossFloor,
  calculateTrailingOverallLoss,
  checkRiskViolation,
  getEffectiveFloor,
} from '@/lib/services/risk';
import { calculateTrailingOverallLoss as calculateSharedTrailingFloor } from '@/lib/utils';

describe('Configured risk calculations', () => {
  it('checks each open position and combined stop-loss exposure against rulebook caps', () => {
    expect(assessOpenPositionRisk([
      { riskToStopLoss: 150 },
      { riskToStopLoss: 100 },
    ], 10_000, 2, 2)).toMatchObject({ complete: true, totalRiskPercent: 2.5, breaches: ['MAX_COMBINED_OPEN_RISK'] });

    expect(assessOpenPositionRisk([{ riskToStopLoss: 250 }], 10_000, 2, 4).breaches).toContain('MAX_RISK_PER_TRADE');
  });

  it('does not treat the exact maximum exposure as a breach', () => {
    expect(assessOpenPositionRisk([{ riskToStopLoss: 200 }], 10_000, 2, 4).breaches).toEqual([]);
  });

  it('marks missing stop risk as unmeasurable instead of inventing a breach', () => {
    expect(assessOpenPositionRisk([{ riskToStopLoss: null }], 10_000, 2, 4)).toMatchObject({
      complete: false,
      breaches: [],
      reason: 'OPEN_POSITION_RISK_UNAVAILABLE',
    });
  });

  it('calculates the daily floor as a percentage of the start-of-day balance', () => {
    expect(calculateDailyLossFloor(5500, 5)).toBe(5225);
  });

  it('uses a fixed original-balance allowance against opening equity for new terms', () => {
    expect(calculateOpeningEquityDailyLossFloor(12_000, 10_000, 5)).toBe(11_500);
    const atFloor = checkRiskViolation(11_500, 12_000, 10_000, [12_000], {
      dailyLoss: 5, overallLoss: 10, overallLossType: 'STATIC', dailyLossCalculation: 'OPENING_EQUITY_FIXED_ALLOWANCE',
    });
    expect(atFloor.dailyFloor).toBe(11_500);
    expect(atFloor.violation?.type).toBe('DAILY_LOSS');
    expect(checkRiskViolation(11_501, 12_000, 10_000, [12_000], {
      dailyLoss: 5, overallLoss: 10, overallLossType: 'STATIC', dailyLossCalculation: 'OPENING_EQUITY_FIXED_ALLOWANCE',
    }).canContinue).toBe(true);
  });

  it('reconstructs the start-of-day balance from all realized MT5 balance changes', () => {
    const dayStart = new Date('2026-11-14T00:00:00.000Z');
    expect(calculateStartOfDayBalance(10_350, [
      { type: '0', symbol: 'EURUSD', occurredAt: new Date('2026-11-14T01:00:00.000Z'), profit: 400, commission: -20, swap: -30 },
      { type: '1', symbol: 'EURUSD', occurredAt: new Date('2026-11-14T02:00:00.000Z'), profit: 0, commission: -5, swap: 0 },
      { type: '2', symbol: 'BALANCE', occurredAt: new Date('2026-11-14T03:00:00.000Z'), profit: 50, commission: 0, swap: 0 },
      { type: '0', symbol: 'GBPUSD', occurredAt: new Date('2026-11-13T23:59:00.000Z'), profit: 999, commission: 0, swap: 0 },
    ], dayStart)).toBe(9_955);
  });

  it('includes standalone commissions in the start-of-day balance reconstruction', () => {
    const dayStart = new Date('2026-11-14T00:00:00.000Z');
    expect(calculateStartOfDayBalance(9_975, [
      { type: '7', symbol: '', occurredAt: new Date('2026-11-14T01:00:00.000Z'), profit: 0, commission: -25, swap: 0 },
    ], dayStart)).toBe(10_000);
  });

  it('still reconstructs the baseline when realized losses reduce the account balance to zero', () => {
    const dayStart = new Date('2026-11-14T00:00:00.000Z');
    expect(calculateStartOfDayBalance(0, [
      { type: '1', symbol: 'EURUSD', occurredAt: new Date('2026-11-14T10:00:00.000Z'), profit: -10_000, commission: 0, swap: 0 },
    ], dayStart)).toBe(10_000);
  });

  it('uses the highest observed equity for a trailing limit', () => {
    expect(calculateTrailingOverallLoss([5000, 12000, 8000], 10000, 8)).toBe(11200);
  });

  it('keeps the shared utility aligned with the configured trailing formula', () => {
    expect(calculateSharedTrailingFloor([5000, 12000, 8000], 10000, 8)).toBe(11200);
  });

  it('uses the more restrictive of the daily and overall floors', () => {
    expect(getEffectiveFloor(9500, 13500)).toBe(13500);
    expect(getEffectiveFloor(14500, 13000)).toBe(14500);
  });

  it('reports a configured daily loss breach', () => {
    const result = checkRiskViolation(9400, 10000, 10000, [10000], {
      dailyLoss: 5, overallLoss: 10, overallLossType: 'STATIC',
    });
    expect(result.canContinue).toBe(false);
    expect(result.violation?.type).toBe('DAILY_LOSS');
  });

  it('fails an account when equity reaches a loss floor exactly', () => {
    const result = checkRiskViolation(9500, 10_000, 10_000, [10_000], {
      dailyLoss: 5, overallLoss: 10, overallLossType: 'STATIC',
    });
    expect(result.canContinue).toBe(false);
    expect(result.violations.map((item) => item.type)).toContain('DAILY_LOSS');
  });

  it('detects an overall trailing breach even when daily loss is still within its limit', () => {
    const result = checkRiskViolation(12000, 12000, 10000, [10000, 15000], {
      dailyLoss: 10, overallLoss: 8, overallLossType: 'TRAILING',
    });
    expect(result.canContinue).toBe(false);
    expect(result.dailyFloor).toBe(10800);
    expect(result.trailingFloor).toBe(14200);
    expect(result.violation?.type).toBe('OVERALL_TRAILING');
  });

  it('keeps daily and overall breaches as separate events when both trigger', () => {
    const result = checkRiskViolation(8000, 10000, 10000, [10000], {
      dailyLoss: 5, overallLoss: 10, overallLossType: 'STATIC',
    });
    expect(result.violations.map((item) => item.type)).toEqual(['DAILY_LOSS', 'OVERALL_STATIC']);
  });
  it('rejects invalid inactivity limits even when the comparison would be false', () => {
    expect(() => checkRiskViolation(10000, 10000, 10000, [10000], {
      dailyLoss: 5, overallLoss: 10, overallLossType: 'STATIC', maxInactivitySeconds: Number.NaN,
    })).toThrow('maxInactivitySeconds');
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, -1])('rejects invalid inactivity elapsed time: %s', (inactiveSeconds) => {
    expect(() => checkRiskViolation(10000, 10000, 10000, [10000], {
      dailyLoss: 5, overallLoss: 10, overallLossType: 'STATIC', maxInactivitySeconds: 3600,
    }, inactiveSeconds)).toThrow('inactiveSeconds');
  });
});
