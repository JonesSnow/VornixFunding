export type RiskRules = {
  dailyLoss: number;
  overallLoss: number;
  overallLossType: 'STATIC' | 'TRAILING';
  dailyLossCalculation?: 'START_BALANCE_PERCENT' | 'OPENING_EQUITY_FIXED_ALLOWANCE';
  maxInactivitySeconds?: number;
};

export type RiskViolation = {
  type: 'DAILY_LOSS' | 'OVERALL_TRAILING' | 'OVERALL_STATIC' | 'INACTIVITY';
  timestamp: Date;
  details: Record<string, unknown>;
};

export interface RiskCalculationResult {
  dailyFloor: number;
  trailingFloor: number;
  effectiveFloor: number;
  canContinue: boolean;
  violation: RiskViolation | null;
  violations: RiskViolation[];
  reason: string;
}

export interface RealizedRiskDeal {
  type: string;
  symbol: string;
  occurredAt: Date;
  profit: number;
  commission: number;
  swap: number;
}

export type OpenPositionRiskInput = { riskToStopLoss: number | null };
export type OpenPositionRiskBreach = 'MAX_RISK_PER_TRADE' | 'MAX_COMBINED_OPEN_RISK';
export type OpenPositionRiskAssessment = {
  complete: boolean;
  totalRiskPercent: number | null;
  highestSinglePositionPercent: number | null;
  breaches: OpenPositionRiskBreach[];
  reason: 'OPEN_POSITION_RISK_UNAVAILABLE' | null;
};

export function isExecutedTradingDeal(type: string, symbol: string): boolean {
  return ['0', '1', 'BUY', 'SELL'].includes(type.toUpperCase()) && Boolean(symbol.trim());
}

export function assessOpenPositionRisk(
  positions: OpenPositionRiskInput[],
  startingBalance: number,
  maximumRiskPerTradePercent: number,
  maximumCombinedOpenRiskPercent: number,
): OpenPositionRiskAssessment {
  validatePercent(maximumRiskPerTradePercent, 'maximumRiskPerTradePercent');
  validatePercent(maximumCombinedOpenRiskPercent, 'maximumCombinedOpenRiskPercent');
  if (!Number.isFinite(startingBalance) || startingBalance <= 0) {
    throw new RangeError('Starting balance must be finite and positive');
  }
  if (positions.some(({ riskToStopLoss }) => riskToStopLoss === null || !Number.isFinite(riskToStopLoss) || riskToStopLoss < 0)) {
    return {
      complete: false,
      totalRiskPercent: null,
      highestSinglePositionPercent: null,
      breaches: [],
      reason: 'OPEN_POSITION_RISK_UNAVAILABLE',
    };
  }

  const riskPercentages = positions.map(({ riskToStopLoss }) => (riskToStopLoss as number) / startingBalance * 100);
  const totalRiskPercent = riskPercentages.reduce((total, risk) => total + risk, 0);
  const highestSinglePositionPercent = Math.max(0, ...riskPercentages);
  const breaches: OpenPositionRiskBreach[] = [];
  const tolerance = 1e-9;
  if (highestSinglePositionPercent > maximumRiskPerTradePercent + tolerance) breaches.push('MAX_RISK_PER_TRADE');
  if (totalRiskPercent > maximumCombinedOpenRiskPercent + tolerance) breaches.push('MAX_COMBINED_OPEN_RISK');

  return { complete: true, totalRiskPercent, highestSinglePositionPercent, breaches, reason: null };
}

function validatePercent(value: number, name: string): void {
  if (!Number.isFinite(value) || value <= 0 || value > 100) {
    throw new RangeError(`${name} must be greater than 0 and no more than 100`);
  }
}

export function calculateDailyLossFloor(
  startOfDayBalance: number,
  dailyLossPercent: number,
): number {
  validatePercent(dailyLossPercent, 'dailyLossPercent');
  if (!Number.isFinite(startOfDayBalance) || startOfDayBalance <= 0) {
    throw new RangeError('Start-of-day balance must be finite and positive');
  }
  return startOfDayBalance * (1 - dailyLossPercent / 100);
}

export function calculateOpeningEquityDailyLossFloor(
  openingEquity: number,
  originalBalance: number,
  dailyLossPercent: number,
): number {
  validatePercent(dailyLossPercent, 'dailyLossPercent');
  if (!Number.isFinite(openingEquity) || openingEquity <= 0 || !Number.isFinite(originalBalance) || originalBalance <= 0) {
    throw new RangeError('Opening equity and original balance must be finite and positive');
  }
  return openingEquity - originalBalance * dailyLossPercent / 100;
}

export function calculateStartOfDayBalance(
  currentBalance: number,
  deals: RealizedRiskDeal[],
  dayStart: Date,
): number {
  if (!Number.isFinite(currentBalance) || Number.isNaN(dayStart.getTime())) {
    throw new RangeError('Current balance and UTC day start must be valid');
  }

  const realizedToday = deals.reduce((total, deal) => {
    if (deal.occurredAt.getTime() < dayStart.getTime()) return total;
    if (![deal.profit, deal.commission, deal.swap].every(Number.isFinite)) {
      throw new RangeError('MT5 deal values must be finite');
    }
    return total + deal.profit + deal.commission + deal.swap;
  }, 0);

  const startOfDayBalance = currentBalance - realizedToday;
  if (!Number.isFinite(startOfDayBalance) || startOfDayBalance <= 0) {
    throw new RangeError('Reconstructed start-of-day balance must be finite and positive');
  }
  return startOfDayBalance;
}

export function calculateTrailingOverallLoss(
  equityHistory: number[],
  startingEquity: number,
  overallLossPercent: number,
): number {
  validatePercent(overallLossPercent, 'overallLossPercent');
  if (!Number.isFinite(startingEquity) || startingEquity <= 0 || equityHistory.some((value) => !Number.isFinite(value))) {
    throw new RangeError('Equity history and starting equity must be finite, with positive starting equity');
  }
  const peak = equityHistory.reduce((highest, value) => Math.max(highest, value), startingEquity);
  return peak - startingEquity * (overallLossPercent / 100);
}

export function getEffectiveFloor(dailyFloor: number, overallFloor: number): number {
  if (!Number.isFinite(dailyFloor) || !Number.isFinite(overallFloor)) throw new RangeError('Risk floors must be finite');
  return Math.max(dailyFloor, overallFloor);
}

export function checkRiskViolation(
  currentEquity: number,
  startOfDayBalance: number,
  startingBalance: number,
  equityHistory: number[],
  rules: RiskRules,
  inactiveSeconds = 0,
): RiskCalculationResult {
  validatePercent(rules.dailyLoss, 'dailyLoss');
  validatePercent(rules.overallLoss, 'overallLoss');
  if (!['STATIC', 'TRAILING'].includes(rules.overallLossType)) throw new RangeError('overallLossType must be STATIC or TRAILING');
  if (!Number.isFinite(currentEquity)) throw new RangeError('currentEquity must be finite');

  const dailyFloor = rules.dailyLossCalculation === 'OPENING_EQUITY_FIXED_ALLOWANCE'
    ? calculateOpeningEquityDailyLossFloor(startOfDayBalance, startingBalance, rules.dailyLoss)
    : calculateDailyLossFloor(startOfDayBalance, rules.dailyLoss);
  const trailingFloor = calculateTrailingOverallLoss(
    rules.overallLossType === 'STATIC' ? [startingBalance] : equityHistory,
    startingBalance,
    rules.overallLoss,
  );
  const effectiveFloor = getEffectiveFloor(dailyFloor, trailingFloor);
  const violations: RiskViolation[] = [];

  if (currentEquity <= dailyFloor) {
    violations.push({
      type: 'DAILY_LOSS',
      timestamp: new Date(),
      details: { currentEquity, dailyFloor, startOfDayBalance, startingBalance },
    });
  }
  if (currentEquity <= trailingFloor) {
    violations.push({
      type: rules.overallLossType === 'TRAILING' ? 'OVERALL_TRAILING' : 'OVERALL_STATIC',
      timestamp: new Date(),
      details: { currentEquity, overallFloor: trailingFloor, overallLossType: rules.overallLossType },
    });
  }
  if (!Number.isFinite(inactiveSeconds) || inactiveSeconds < 0) {
    throw new RangeError('inactiveSeconds must be finite and non-negative');
  }
  if (rules.maxInactivitySeconds !== undefined) {
    if (!Number.isFinite(rules.maxInactivitySeconds) || rules.maxInactivitySeconds <= 0) {
      throw new RangeError('maxInactivitySeconds must be finite and positive');
    }
    if (inactiveSeconds > rules.maxInactivitySeconds) {
      violations.push({
        type: 'INACTIVITY',
        timestamp: new Date(),
        details: { inactiveSeconds, maxInactivitySeconds: rules.maxInactivitySeconds },
      });
    }
  }

  const violation = violations[0] ?? null;
  return {
    dailyFloor,
    trailingFloor,
    effectiveFloor,
    canContinue: violations.length === 0,
    violation,
    violations,
    reason: violation
      ? `${violations.length} configured risk rule${violations.length === 1 ? '' : 's'} breached`
      : 'Equity is above all configured risk floors',
  };
}

export function calculateProfitTarget(accountSize: number, profitTargetPercent: number): number {
  validatePercent(profitTargetPercent, 'profitTargetPercent');
  if (!Number.isFinite(accountSize) || accountSize <= 0) throw new RangeError('accountSize must be positive');
  return accountSize * profitTargetPercent / 100;
}
