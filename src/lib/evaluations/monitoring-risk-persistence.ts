import { NotificationType, type Prisma } from '@prisma/client';
import { assessOpenPositionRisk, calculateStartOfDayBalance, isExecutedTradingDeal } from '@/lib/services/risk';
import { decideMonitoringRisk } from '@/lib/evaluations/monitoring-risk';
import { queueCustomerEmail } from '@/lib/email/outbox';
import { queueCustomerNotification } from '@/lib/notifications/queue';
import { closeDemoAssignment } from '@/lib/monitoring/assignment-release';
import { issueFailureReturnOffer } from '@/lib/evaluations/return-offer';
import { selectOpeningEquityBaseline } from '@/lib/evaluations/daily-opening-equity';
import { calculateBestDayConsistency, getQualifyingTradeDays } from '@/lib/evaluations/trading-activity';

type MonitoringRiskSnapshot = {
  id: string;
  timestamp: Date;
  balance: number | string | Prisma.Decimal;
  equity: number | string | Prisma.Decimal;
  terminalConnected: boolean;
};

type RiskCalculationStatus = 'RULES_UNAVAILABLE' | 'RISK_DATA_UNAVAILABLE' | 'WITHIN_LIMITS' | 'WARNING' | 'BREACHED' | 'STAGE_PASSED' | 'FUNDED_PHASE_READY';

export type MonitoringRiskResult = {
  status: 'NO_ACTIVE_EVALUATION' | 'RULES_UNAVAILABLE' | 'RISK_DATA_UNAVAILABLE' | 'ACTIVE' | 'FAILED' | 'ADVANCED' | 'FUNDED_PHASE_PENDING';
  evaluationId?: string;
  emailIds: string[];
  allocateNextAccount?: boolean;
};

function utcDayStart(timestamp: Date): Date {
  return new Date(Date.UTC(timestamp.getUTCFullYear(), timestamp.getUTCMonth(), timestamp.getUTCDate()));
}

function utcDayKey(timestamp: Date): string {
  return timestamp.toISOString().slice(0, 10);
}

function asMoney(value: number): string {
  return value.toFixed(2);
}

const displayUsd = (value: number): string => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function rulebookVersion(terms: Record<string, unknown> | null): string {
  return typeof terms?.version === 'string' && terms.version.trim() ? terms.version.trim() : 'unversioned';
}

function isOverallLossType(value: unknown): value is 'STATIC' | 'TRAILING' {
  return value === 'STATIC' || value === 'TRAILING';
}

function overallLossFormula(type: unknown): string {
  if (type === 'TRAILING') return 'highestEquity - (initialBalance * maximumOverallLossPercent / 100)';
  if (type === 'STATIC') return 'initialBalance - (initialBalance * maximumOverallLossPercent / 100)';
  return 'unavailable: overall loss type is not configured';
}

async function saveRiskCalculation(
  tx: Prisma.TransactionClient,
  input: {
    evaluationId: string;
    snapshotId: string;
    rulebookVersion: string;
    status: RiskCalculationStatus;
    rules: Record<string, unknown>;
    inputs: Record<string, unknown>;
    result: Record<string, unknown>;
  },
): Promise<void> {
  await tx.riskCalculation.upsert({
    where: { evaluationId_snapshotId: { evaluationId: input.evaluationId, snapshotId: input.snapshotId } },
    create: {
      evaluationId: input.evaluationId,
      snapshotId: input.snapshotId,
      rulebookVersion: input.rulebookVersion,
      status: input.status,
      rules: input.rules as Prisma.InputJsonValue,
      inputs: input.inputs as Prisma.InputJsonValue,
      result: input.result as Prisma.InputJsonValue,
    },
    update: {},
  });
}

function utcCalendarDaysBetween(from: Date, to: Date): number {
  return Math.floor((utcDayStart(to).getTime() - utcDayStart(from).getTime()) / 86_400_000);
}

function addUtcCalendarDays(date: Date, days: number): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + days));
}

export async function processMonitoringRiskSnapshot(
  tx: Prisma.TransactionClient,
  accountId: string,
  snapshot: MonitoringRiskSnapshot,
): Promise<MonitoringRiskResult> {
  const evaluation = await tx.evaluation.findFirst({
    where: { accountId, status: 'ACTIVE' },
    include: {
      product: { include: { stages: { orderBy: { stage: 'asc' } } } },
      customer: { select: { id: true, name: true, email: true } },
      account: { select: { resetConfirmedAt: true } },
    },
  });
  if (!evaluation) return { status: 'NO_ACTIVE_EVALUATION', emailIds: [] };
  const terms = record(evaluation.product.terms);
  const version = rulebookVersion(terms);
  const newDailyLossMethod = record(terms?.dailyLossCalculation)?.method === 'OPENING_EQUITY_FIXED_ALLOWANCE';
  const phase = evaluation.product.category === 'DIRECT_FUNDED' ? 'FUNDED' : evaluation.phase;
  const stage = phase === 'EVALUATION'
    ? evaluation.product.stages.find((item) => item.stage === evaluation.currentStage) ?? null
    : null;
  const configuredOverallLossType: unknown = phase === 'EVALUATION' ? stage?.overallLossType : terms?.overallLossType;
  const calculationRules: Record<string, unknown> = {
    version,
    phase,
    currentStage: evaluation.currentStage,
    inactivityWarningAfterCalendarDays: terms?.inactivityWarningAfterCalendarDays ?? null,
    dailyLossFormula: newDailyLossMethod
      ? 'openingEquity - originalStartingBalance * dailyLossPercent / 100'
      : '(startOfDayBalance - currentEquity) / startOfDayBalance * 100',
    dailyLossIncludesFloatingLosses: true,
    dailyLossIncludesClosedLosses: true,
    dailyLossIncludesCommissions: true,
    dailyLossIncludesSwaps: true,
    startOfDayBalanceReversesAllSameDayMt5Deals: !newDailyLossMethod,
    dailyLossResetTime: '00:00',
    dailyLossResetTimezone: 'UTC',
    overallLossType: isOverallLossType(configuredOverallLossType) ? configuredOverallLossType : null,
    overallLossFormula: overallLossFormula(configuredOverallLossType),
    overallLossAction: 'FAIL_EVALUATION',
    inactivityWarningAction: terms?.inactivityFailureAfterCalendarDays ? 'FAIL_AT_LIMIT' : 'WARN_ONLY',
  };
  if (!snapshot.terminalConnected || Number.isNaN(snapshot.timestamp.getTime())) {
    await saveRiskCalculation(tx, {
      evaluationId: evaluation.id,
      snapshotId: snapshot.id,
      rulebookVersion: version,
      status: 'RULES_UNAVAILABLE',
      rules: calculationRules,
      inputs: { snapshotAt: Number.isNaN(snapshot.timestamp.getTime()) ? null : snapshot.timestamp.toISOString(), terminalConnected: snapshot.terminalConnected },
      result: { kind: 'RULES_UNAVAILABLE', reason: 'SNAPSHOT_NOT_VERIFIED' },
    });
    return { status: 'RULES_UNAVAILABLE', evaluationId: evaluation.id, emailIds: [] };
  }

  if (phase === 'EVALUATION' && !stage) {
    await saveRiskCalculation(tx, {
      evaluationId: evaluation.id,
      snapshotId: snapshot.id,
      rulebookVersion: version,
      status: 'RULES_UNAVAILABLE',
      rules: calculationRules,
      inputs: { snapshotAt: snapshot.timestamp.toISOString(), phase, currentStage: evaluation.currentStage },
      result: { kind: 'RULES_UNAVAILABLE', reason: 'CURRENT_STAGE_NOT_CONFIGURED' },
    });
    return { status: 'RULES_UNAVAILABLE', evaluationId: evaluation.id, emailIds: [] };
  }
  if (!isOverallLossType(configuredOverallLossType)) {
    await saveRiskCalculation(tx, {
      evaluationId: evaluation.id,
      snapshotId: snapshot.id,
      rulebookVersion: version,
      status: 'RULES_UNAVAILABLE',
      rules: calculationRules,
      inputs: { snapshotAt: snapshot.timestamp.toISOString(), phase, currentStage: evaluation.currentStage },
      result: { kind: 'RULES_UNAVAILABLE', reason: 'OVERALL_LOSS_TYPE_MISSING_OR_INVALID' },
    });
    return { status: 'RULES_UNAVAILABLE', evaluationId: evaluation.id, emailIds: [] };
  }

  const startingBalance = Number(evaluation.startingBalance);
  if (!Number.isFinite(startingBalance) || startingBalance <= 0) {
    await saveRiskCalculation(tx, {
      evaluationId: evaluation.id,
      snapshotId: snapshot.id,
      rulebookVersion: version,
      status: 'RULES_UNAVAILABLE',
      rules: calculationRules,
      inputs: { snapshotAt: snapshot.timestamp.toISOString(), phase, currentStage: evaluation.currentStage,
        startingBalance: Number.isFinite(startingBalance) ? startingBalance : null },
      result: { kind: 'RULES_UNAVAILABLE', reason: 'STARTING_BALANCE_INVALID' },
    });
    return { status: 'RULES_UNAVAILABLE', evaluationId: evaluation.id, emailIds: [] };
  }

  const dayStart = utcDayStart(snapshot.timestamp);
  const activityStart = evaluation.startDate ?? snapshot.timestamp;
  const historyStart = evaluation.account?.resetConfirmedAt ? activityStart : dayStart < activityStart ? dayStart : activityStart;
  // Keep this history in the ingestion transaction: late/corrected deal upserts
  // affect today's net balance (including fees), entry/exit hold-time pairing,
  // stage trade/day counts and best-day consistency. A cutoff or an external
  // read is unsafe without correction-aware daily/stage aggregates and retained
  // opening-deal state. Trailing floors also retain evaluation.highestEquity.
  const deals = await tx.mT5Deal.findMany({
    where: { accountId, occurredAt: { gte: historyStart, lte: snapshot.timestamp } },
    select: { ticket: true, positionTicket: true, symbol: true, entry: true, type: true, occurredAt: true, profit: true, commission: true, swap: true },
    orderBy: { occurredAt: 'asc' },
  });
  const tradingDeals = deals.filter((deal) =>
    isExecutedTradingDeal(deal.type, deal.symbol) && deal.occurredAt.getTime() >= activityStart.getTime(),
  );
  const minimumHoldSeconds = Number(terms?.qualifyingTradeMinimumHoldSeconds ?? 0);
  const activityDeals = deals.filter((deal) => deal.occurredAt.getTime() >= activityStart.getTime()).map((deal) => ({
    ...deal,
    profit: Number(deal.profit), commission: Number(deal.commission), swap: Number(deal.swap),
  }));
  const qualifiedUtcDays = minimumHoldSeconds > 0
    ? getQualifyingTradeDays(activityDeals, minimumHoldSeconds)
    : [...new Set(tradingDeals.map((deal) => utcDayKey(deal.occurredAt)))];
  const qualifyingDays = qualifiedUtcDays.length;
  const lastTradeDate = tradingDeals.at(-1)?.occurredAt ?? null;
  const lastActivityDate = minimumHoldSeconds > 0
    ? (qualifiedUtcDays.at(-1) ? new Date(`${qualifiedUtcDays.at(-1)}T00:00:00.000Z`) : evaluation.startDate)
    : (lastTradeDate ?? evaluation.lastTradeDate ?? evaluation.startDate);
  const inactiveCalendarDays = lastActivityDate ? utcCalendarDaysBetween(lastActivityDate, snapshot.timestamp) : 0;
  const inactivityFailureThreshold = Number(terms?.inactivityFailureAfterCalendarDays);
  if (lastActivityDate && Number.isInteger(inactivityFailureThreshold) && inactivityFailureThreshold > 0 &&
      inactiveCalendarDays >= inactivityFailureThreshold) {
    const ruleId = 'INACTIVITY_LIMIT';
    const evidence = {
      rulebookVersion: version, sourceSnapshotId: snapshot.id,
      snapshotAt: snapshot.timestamp.toISOString(), baselineAt: lastActivityDate.toISOString(),
      inactiveCalendarDays, failureAfterCalendarDays: inactivityFailureThreshold,
      qualifyingTradeMinimumHoldSeconds: minimumHoldSeconds, qualifyingDays,
      verifiedDealsExamined: deals.length,
    };
    await saveRiskCalculation(tx, {
      evaluationId: evaluation.id, snapshotId: snapshot.id, rulebookVersion: version,
      status: 'BREACHED', rules: { ...calculationRules, inactivityFailureAfterCalendarDays: inactivityFailureThreshold },
      inputs: evidence, result: { kind: 'BREACH', ruleId, inactiveCalendarDays, threshold: inactivityFailureThreshold },
    });
    const priorEvent = await tx.riskEvent.findFirst({
      where: { evaluationId: evaluation.id, ruleId, timestamp: snapshot.timestamp }, select: { id: true },
    });
    if (!priorEvent) {
      await tx.riskEvent.create({ data: {
        evaluationId: evaluation.id, ruleId, ruleName: '30-day inactivity limit', type: 'BREACH',
        message: `No qualifying trade was recorded for ${inactiveCalendarDays} UTC calendar days.`,
        currentValue: inactiveCalendarDays, threshold: inactivityFailureThreshold,
        timestamp: snapshot.timestamp, metadata: evidence,
      } });
      await tx.violation.create({ data: {
        evaluationId: evaluation.id, type: 'INACTIVITY', severity: 'CRITICAL',
        detectedAt: snapshot.timestamp,
        reason: `No qualifying trade was recorded for ${inactiveCalendarDays} UTC calendar days.`,
        evidence,
      } });
    }
    await tx.evaluation.update({
      where: { id: evaluation.id }, data: { status: 'FAILED', completionDate: snapshot.timestamp, qualifyingDays },
    });
    const emailIds = await closeDemoAssignment(tx, {
      evaluationId: evaluation.id, accountId, timestamp: snapshot.timestamp, reason: 'BREACH',
    });
    await tx.auditLog.create({ data: {
      actorType: 'SERVICE', action: 'AUTO_FAIL_EVALUATION_INACTIVITY',
      resource: 'Evaluation', resourceId: evaluation.id, details: evidence,
    } });
    const eventKey = `evaluation:${evaluation.id}:failed:inactivity:${utcDayKey(snapshot.timestamp)}`;
    const emailId = await queueCustomerEmail(tx, {
      to: evaluation.customer.email, name: evaluation.customer.name, eventKey,
      subject: 'Your VORNIX evaluation result',
      title: 'Your evaluation did not pass',
      paragraphs: [
        `Reason: No qualifying trade was recorded for ${inactiveCalendarDays} days, reaching the ${inactivityFailureThreshold}-day inactivity limit.`,
        'Trading access for this evaluation has ended. Review the result in your dashboard or contact Support if you believe it is incorrect.',
      ],
    });
    await queueCustomerNotification(tx, {
      userId: evaluation.customerId, eventKey, type: NotificationType.EVALUATION_FAILED,
      title: 'Account marked failed for inactivity',
      content: `No qualifying trade was recorded for ${inactiveCalendarDays} UTC calendar days. Review the saved evidence or contact Support.`,
    });
    if (emailId) emailIds.push(emailId);
    emailIds.push(...await issueFailureReturnOffer(tx, evaluation.id));
    return { status: 'FAILED', evaluationId: evaluation.id, emailIds };
  }
  const currentBalance = Number(snapshot.balance);
  const currentEquity = Number(snapshot.equity);
  const riskRules = record(terms?.risk);
  const maxRiskPerTrade = Number(riskRules?.maximumRiskPerTradePercent ?? terms?.maxRiskPerTradePercent);
  const maxCombinedOpenRisk = Number(riskRules?.maximumCombinedOpenRiskPercent ?? terms?.maxCombinedOpenRiskPercent);
  if (![maxRiskPerTrade, maxCombinedOpenRisk].every((value) => Number.isFinite(value) && value > 0 && value <= 100)) {
    await saveRiskCalculation(tx, {
      evaluationId: evaluation.id,
      snapshotId: snapshot.id,
      rulebookVersion: version,
      status: 'RULES_UNAVAILABLE',
      rules: calculationRules,
      inputs: {
        snapshotAt: snapshot.timestamp.toISOString(), phase, currentStage: evaluation.currentStage,
        startingBalance: Number(evaluation.startingBalance), balance: Number(snapshot.balance), equity: Number(snapshot.equity),
      },
      result: { kind: 'RULES_UNAVAILABLE', reason: 'OPEN_POSITION_RISK_CAPS_MISSING' },
    });
    return { status: 'RULES_UNAVAILABLE', evaluationId: evaluation.id, emailIds: [] };
  }
  const openPositions = await tx.mT5Position.findMany({
    where: { accountId, isOpen: true },
    select: { ticket: true, symbol: true, stopLoss: true, riskToStopLoss: true },
  });
  const positionRisk = assessOpenPositionRisk(
    openPositions.map((position) => ({ riskToStopLoss: position.riskToStopLoss === null ? null : Number(position.riskToStopLoss) })),
    startingBalance,
    maxRiskPerTrade,
    maxCombinedOpenRisk,
  );
  let startOfDayBalance: number;
  let startOfDayBalanceEstimated = false;
  try {
    startOfDayBalance = calculateStartOfDayBalance(currentBalance, deals.map((deal) => ({
      type: deal.type,
      symbol: deal.symbol,
      occurredAt: deal.occurredAt,
      profit: Number(deal.profit),
      commission: Number(deal.commission),
      swap: Number(deal.swap),
    })), dayStart);
  } catch {
    if (newDailyLossMethod && Number.isFinite(currentBalance) && currentBalance > 0) {
      // The new decision uses verified opening equity, not reconstructed balance.
      // Keep the legacy non-null analytics column populated, but mark its estimate.
      startOfDayBalance = currentBalance;
      startOfDayBalanceEstimated = true;
    } else {
    await saveRiskCalculation(tx, {
      evaluationId: evaluation.id,
      snapshotId: snapshot.id,
      rulebookVersion: version,
      status: 'RULES_UNAVAILABLE',
      rules: calculationRules,
      inputs: {
        snapshotAt: snapshot.timestamp.toISOString(), phase, currentStage: evaluation.currentStage,
        startingBalance: Number(evaluation.startingBalance), balance: currentBalance, equity: currentEquity,
      },
      result: { kind: 'RULES_UNAVAILABLE', reason: 'START_OF_DAY_BALANCE_UNAVAILABLE' },
    });
    return { status: 'RULES_UNAVAILABLE', evaluationId: evaluation.id, emailIds: [] };
    }
  }

  let openingEquity: ReturnType<typeof selectOpeningEquityBaseline> | null = null;
  let recoveredOpeningSnapshotId: string | null = null;
  if (newDailyLossMethod) {
    const storedBaseline = await tx.dailyRiskBaseline.findUnique({
      where: { evaluationId_tradingDate: { evaluationId: evaluation.id, tradingDate: dayStart } },
      select: { accountId: true, startOfDayEquity: true, openingCapturedAt: true },
    });
    openingEquity = selectOpeningEquityBaseline({
      snapshotAt: snapshot.timestamp,
      snapshotEquity: currentEquity,
      evaluationStartedAt: activityStart,
      existing: storedBaseline?.accountId === accountId
        ? { openingEquity: storedBaseline.startOfDayEquity === null ? null : Number(storedBaseline.startOfDayEquity),
          capturedAt: storedBaseline.openingCapturedAt }
        : null,
    });
    if (openingEquity.openingEquity === null) {
      // A missed UTC opening can be recovered only when the same allocation was
      // flat and unchanged across the whole gap. Never guess through trading.
      const previous = await tx.accountSnapshot.findFirst({
        where: {
          accountId, terminalConnected: true,
          timestamp: { gte: activityStart, lt: dayStart },
        },
        orderBy: { timestamp: 'desc' },
        select: { id: true, timestamp: true, equity: true, balance: true },
      });
      const firstAfter = previous ? await tx.accountSnapshot.findFirst({
        where: {
          accountId, terminalConnected: true,
          timestamp: { gte: dayStart, lte: snapshot.timestamp },
        },
        orderBy: { timestamp: 'asc' },
        select: { id: true, timestamp: true, equity: true, balance: true },
      }) : null;
      if (previous && firstAfter && Number(previous.equity) === Number(firstAfter.equity)
          && Number(previous.balance) === Number(firstAfter.balance)) {
        const [gapDeals, gapPositions] = await Promise.all([
          tx.mT5Deal.count({ where: { accountId, occurredAt: { gt: previous.timestamp, lte: firstAfter.timestamp } } }),
          tx.mT5Position.count({ where: {
            accountId, openedAt: { lte: firstAfter.timestamp },
            OR: [{ closedAt: null }, { closedAt: { gte: previous.timestamp } }],
          } }),
        ]);
        if (gapDeals === 0 && gapPositions === 0) {
          openingEquity = { openingEquity: Number(firstAfter.equity), capturedAt: firstAfter.timestamp, capturedNow: true };
          recoveredOpeningSnapshotId = firstAfter.id;
        }
      }
    }
  }
  const openingEquityUnavailable = newDailyLossMethod && openingEquity?.openingEquity === null;

  const consistencyLimit = Number(terms?.evaluationStageBestDayConsistencyPercent);
  const bestDayPercent = Number.isFinite(consistencyLimit) && consistencyLimit > 0
    ? calculateBestDayConsistency(activityDeals).bestDayPercent
    : null;
  const inactivityThreshold = Number(terms?.inactivityWarningAfterCalendarDays);
  const inactivityWarning = Boolean(
    lastActivityDate && Number.isInteger(inactivityThreshold) && inactivityThreshold > 0 && inactiveCalendarDays >= inactivityThreshold,
  );
  const currentStage = stage ? {
    stage: stage.stage,
    name: stage.name,
    target: Number(stage.target),
    dailyLoss: Number(stage.dailyLoss),
    overallLoss: Number(stage.overallLoss),
    overallLossType: stage.overallLossType,
    tradingDays: stage.tradingDays,
  } : null;
  const calculationRulesWithStage: Record<string, unknown> = {
    ...calculationRules,
    stage: currentStage ? {
      name: currentStage.name,
      targetPercent: currentStage.target,
      dailyLossPercent: currentStage.dailyLoss,
      overallLossPercent: currentStage.overallLoss,
      overallLossType: currentStage.overallLossType,
      minimumTradingDays: currentStage.tradingDays,
    } : null,
    maximumRiskPerTradePercent: maxRiskPerTrade,
    maximumCombinedOpenRiskPercent: maxCombinedOpenRisk,
  };
  const dailyLoss = Number(stage?.dailyLoss ?? evaluation.product.dailyDrawdown);
  const overallLoss = Number(stage?.overallLoss ?? evaluation.product.maxLoss);
  const highestEquity = Math.max(Number(evaluation.highestEquity), currentEquity);
  const decision = decideMonitoringRisk({
    phase,
    currentStage: evaluation.currentStage,
    startingBalance: Number(evaluation.startingBalance),
    highestEquity,
    balance: currentBalance,
    equity: currentEquity,
    startOfDayBalance: openingEquity?.openingEquity ?? (openingEquityUnavailable ? currentEquity : startOfDayBalance),
    dailyLossCalculation: newDailyLossMethod ? 'OPENING_EQUITY_FIXED_ALLOWANCE' : 'START_BALANCE_PERCENT',
    ...(phase === 'EVALUATION' && !openingEquityUnavailable && Number.isFinite(consistencyLimit) && consistencyLimit > 0
      ? { bestDayPercent, bestDayConsistencyLimitPercent: consistencyLimit } : {}),
    qualifyingDays,
    dailyLoss,
    overallLoss,
    overallLossType: configuredOverallLossType,
    stage: currentStage,
    stages: evaluation.product.stages.map((item) => ({
      stage: item.stage,
      name: item.name,
      target: Number(item.target),
      dailyLoss: Number(item.dailyLoss),
      overallLoss: Number(item.overallLoss),
      overallLossType: item.overallLossType,
      tradingDays: item.tradingDays,
    })),
  });
  if (decision.kind === 'RULES_UNAVAILABLE') {
    await saveRiskCalculation(tx, {
      evaluationId: evaluation.id,
      snapshotId: snapshot.id,
      rulebookVersion: version,
      status: 'RULES_UNAVAILABLE',
      rules: calculationRulesWithStage,
      inputs: {
        snapshotAt: snapshot.timestamp.toISOString(), phase, currentStage: evaluation.currentStage,
        startingBalance: Number(evaluation.startingBalance), balance: currentBalance, equity: currentEquity,
        startOfDayBalance: startOfDayBalanceEstimated ? null : startOfDayBalance,
        startOfDayBalanceEstimated, openingEquity: openingEquity?.openingEquity ?? null,
        openingCapturedAt: openingEquity?.capturedAt?.toISOString() ?? null,
        qualifyingDays, bestDayPercent, lastTradeAt: lastTradeDate?.toISOString() ?? null,
        openPositions: openPositions.map((position) => ({
          ticket: position.ticket,
          symbol: position.symbol,
          stopLoss: position.stopLoss === null ? null : Number(position.stopLoss),
          riskToStopLoss: position.riskToStopLoss === null ? null : Number(position.riskToStopLoss),
        })),
      },
      result: { kind: decision.kind, reason: 'RULES_DO_NOT_PRODUCE_A_DECISION' },
    });
    return { status: 'RULES_UNAVAILABLE', evaluationId: evaluation.id, emailIds: [] };
  }

  const emailIds: string[] = [];
  if (inactivityWarning && lastActivityDate) {
    const warningStartsAt = addUtcCalendarDays(lastActivityDate, inactivityThreshold);
    const priorWarning = await tx.riskEvent.findFirst({
      where: {
        evaluationId: evaluation.id,
        ruleId: 'INACTIVITY_WARNING',
        type: 'WARNING',
        timestamp: { gte: warningStartsAt },
      },
      select: { id: true },
    });
    if (!priorWarning) {
      await tx.riskEvent.create({
        data: {
          evaluationId: evaluation.id,
          ruleId: 'INACTIVITY_WARNING',
          ruleName: 'No-trade inactivity reminder',
          type: 'WARNING',
          message: `No qualifying trade was recorded for ${inactivityThreshold} UTC calendar days. This warning does not fail the evaluation.`,
          currentValue: inactiveCalendarDays,
          threshold: inactivityThreshold,
          timestamp: snapshot.timestamp,
          metadata: {
            rulebookVersion: version,
            sourceSnapshotId: snapshot.id,
            baselineAt: lastActivityDate.toISOString(),
            warningAfterCalendarDays: inactivityThreshold,
          },
        },
      });
      const emailId = await queueCustomerEmail(tx, {
        to: evaluation.customer.email,
        name: evaluation.customer.name,
        eventKey: `evaluation:${evaluation.id}:inactivity-warning:${utcDayKey(lastActivityDate)}`,
        subject: 'A VORNIX inactivity reminder',
        title: 'Your simulated evaluation has been inactive',
        paragraphs: [
          `No qualifying trade has been recorded for ${inactivityThreshold} UTC calendar days. This is a warning only; your evaluation has not been failed.`,
          'Your current account status and trading activity remain available in your VORNIX dashboard.',
        ],
      });
      if (emailId) emailIds.push(emailId);
    }
  }

  const calculationStatus: RiskCalculationStatus = decision.kind === 'BREACH' || positionRisk.breaches.length > 0
    ? 'BREACHED'
    : openingEquityUnavailable
      ? 'RULES_UNAVAILABLE'
      : !positionRisk.complete
        ? 'RISK_DATA_UNAVAILABLE'
        : decision.kind === 'STAGE_PASSED'
          ? 'STAGE_PASSED'
          : decision.kind === 'FUNDED_PHASE_READY'
            ? 'FUNDED_PHASE_READY'
            : inactivityWarning
              ? 'WARNING'
              : 'WITHIN_LIMITS';
  const calculationWarnings = [
    ...(openingEquityUnavailable ? ['UTC_OPENING_EQUITY_NOT_CAPTURED_WITHIN_30_MINUTES'] : []),
    ...(inactivityWarning ? ['INACTIVITY_WARNING'] : []),
    ...(!positionRisk.complete ? ['OPEN_POSITION_RISK_UNAVAILABLE'] : []),
  ];
  await saveRiskCalculation(tx, {
    evaluationId: evaluation.id,
    snapshotId: snapshot.id,
    rulebookVersion: version,
    status: calculationStatus,
    rules: calculationRulesWithStage,
    inputs: {
      snapshotAt: snapshot.timestamp.toISOString(),
      phase,
      currentStage: evaluation.currentStage,
      startingBalance: Number(evaluation.startingBalance),
      highestEquity,
      balance: currentBalance,
      equity: currentEquity,
      startOfDayBalance: startOfDayBalanceEstimated ? null : startOfDayBalance,
      startOfDayBalanceEstimated,
      openingEquity: openingEquity?.openingEquity ?? null,
      openingCapturedAt: openingEquity?.capturedAt?.toISOString() ?? null,
      openingRecovery: recoveredOpeningSnapshotId ? { method: 'UNCHANGED_FLAT_ACCOUNT', previousSnapshotId: recoveredOpeningSnapshotId } : null,
      qualifyingDays,
      bestDayPercent,
      lastTradeAt: lastTradeDate?.toISOString() ?? null,
      inactivityBaselineAt: lastActivityDate?.toISOString() ?? null,
      inactiveCalendarDays,
      openPositions: openPositions.map((position) => ({
        ticket: position.ticket,
        symbol: position.symbol,
        stopLoss: position.stopLoss === null ? null : Number(position.stopLoss),
        riskToStopLoss: position.riskToStopLoss === null ? null : Number(position.riskToStopLoss),
      })),
      positionRisk: {
        complete: positionRisk.complete,
        totalRiskPercent: positionRisk.totalRiskPercent,
        highestSinglePositionPercent: positionRisk.highestSinglePositionPercent,
      },
      dealEvidence: {
        source: 'stored MT5 deals through this snapshot timestamp',
        count: deals.length,
        realizedToday: startOfDayBalanceEstimated ? null : currentBalance - startOfDayBalance,
      },
    },
    result: {
      kind: calculationStatus === 'BREACHED' ? 'BREACH' : openingEquityUnavailable ? 'RULES_UNAVAILABLE' : decision.kind,
      ...(openingEquityUnavailable ? { reason: 'UTC_OPENING_EQUITY_NOT_CAPTURED_WITHIN_30_MINUTES' } : {}),
      status: calculationStatus,
      ...(decision.kind === 'STAGE_PASSED' && !openingEquityUnavailable ? { nextStage: decision.nextStage } : {}),
      dailyFloor: openingEquityUnavailable ? null : decision.dailyFloor,
      overallFloor: decision.overallFloor,
      effectiveFloor: openingEquityUnavailable ? decision.overallFloor : Math.max(decision.dailyFloor, decision.overallFloor),
      positionRiskBreaches: positionRisk.breaches,
      violations: decision.kind === 'BREACH' ? decision.violations.map((violation) => ({
        type: violation.type,
        timestamp: violation.timestamp.toISOString(),
        details: violation.details,
      })) : [],
      warnings: calculationWarnings,
    },
  });

  if (!openingEquityUnavailable) await tx.dailyRiskBaseline.upsert({
    where: { evaluationId_tradingDate: { evaluationId: evaluation.id, tradingDate: dayStart } },
    create: {
      evaluationId: evaluation.id,
      tradingDate: dayStart,
      accountId,
      startOfDayBalance: asMoney(startOfDayBalance),
      ...(openingEquity?.openingEquity !== null && openingEquity?.openingEquity !== undefined ? {
        startOfDayEquity: asMoney(openingEquity.openingEquity as number),
        openingCapturedAt: openingEquity.capturedAt,
      } : {}),
      dailyLossFloor: asMoney(decision.dailyFloor),
      sourceSnapshotId: recoveredOpeningSnapshotId ?? snapshot.id,
      reconciledAt: new Date(),
    },
    update: {
      accountId,
      startOfDayBalance: asMoney(startOfDayBalance),
      ...(openingEquity?.openingEquity !== null && openingEquity?.openingEquity !== undefined ? {
        startOfDayEquity: asMoney(openingEquity.openingEquity as number),
        openingCapturedAt: openingEquity.capturedAt,
      } : {}),
      dailyLossFloor: asMoney(decision.dailyFloor),
      ...(!openingEquity || openingEquity.capturedNow ? { sourceSnapshotId: recoveredOpeningSnapshotId ?? snapshot.id } : {}),
      reconciledAt: new Date(),
    },
  });

  const overallFloor = decision.overallFloor;
  await tx.evaluation.update({
    where: { id: evaluation.id },
    data: {
      currentBalance: asMoney(currentBalance),
      highestEquity: asMoney(highestEquity),
      ...(!openingEquityUnavailable ? { dailyLossFloor: asMoney(decision.dailyFloor) } : {}),
      overallLossFloor: asMoney(overallFloor),
      tradeCount: new Set(tradingDeals.map((deal) => deal.positionTicket ?? deal.ticket)).size,
      qualifyingDays,
      ...(lastTradeDate ? { lastTradeDate } : {}),
    },
  });

  if (decision.kind === 'BREACH' || positionRisk.breaches.length > 0) {
    for (const breach of decision.kind === 'BREACH' ? decision.violations : []) {
      const type = breach.type === 'DAILY_LOSS' ? 'DAILY_LOSS' : 'OVERALL_LOSS';
      const threshold = breach.type === 'DAILY_LOSS' ? decision.dailyFloor : decision.overallFloor;
      const ruleId = breach.type === 'DAILY_LOSS' ? 'DAILY_LOSS_LIMIT' : `${configuredOverallLossType}_OVERALL_LOSS_LIMIT`;
      const overallLossName = configuredOverallLossType === 'TRAILING' ? 'Trailing overall loss limit' : 'Static overall loss limit';
      const evidence = {
        rulebookVersion: typeof evaluation.product.terms === 'object' && evaluation.product.terms && !Array.isArray(evaluation.product.terms)
          ? (evaluation.product.terms as Record<string, unknown>).version ?? null
          : null,
        sourceSnapshotId: snapshot.id,
        snapshotAt: snapshot.timestamp.toISOString(),
        utcTradingDate: utcDayKey(dayStart),
        currentEquity,
        currentBalance,
        startOfDayBalance,
        openingEquity: openingEquity?.openingEquity ?? null,
        dailyLossFloor: decision.dailyFloor,
        overallLossFloor: decision.overallFloor,
        overallLossType: configuredOverallLossType,
        highestEquity,
        allowedEquity: threshold,
        formula: breach.type === 'DAILY_LOSS'
          ? (newDailyLossMethod
            ? 'openingEquity - originalStartingBalance * dailyLossPercent / 100'
            : '(startOfDayBalance - currentEquity) / startOfDayBalance * 100')
          : overallLossFormula(configuredOverallLossType),
      };

      const priorRiskEvent = await tx.riskEvent.findFirst({
        where: { evaluationId: evaluation.id, ruleId, timestamp: snapshot.timestamp },
        select: { id: true },
      });
      if (!priorRiskEvent) {
        await tx.riskEvent.create({
          data: {
            evaluationId: evaluation.id,
            ruleId,
            ruleName: breach.type === 'DAILY_LOSS' ? 'Daily loss limit' : overallLossName,
            type: 'BREACH',
            message: `${breach.type === 'DAILY_LOSS' ? 'Daily' : 'Overall'} loss limit reached in a verified MT5 snapshot.`,
            currentValue: currentEquity,
            threshold,
            timestamp: snapshot.timestamp,
            metadata: evidence,
          },
        });
        await tx.violation.create({
          data: {
            evaluationId: evaluation.id,
            type,
            severity: 'CRITICAL',
            detectedAt: snapshot.timestamp,
            reason: `${breach.type === 'DAILY_LOSS' ? 'Daily' : configuredOverallLossType === 'TRAILING' ? 'Trailing overall' : 'Static overall'} loss floor reached in a verified MT5 snapshot.`,
            evidence,
          },
        });
      }
    }

    const positionRiskBreaches = positionRisk.breaches.map((ruleId) => ({
      ruleId,
      ruleName: ruleId === 'MAX_RISK_PER_TRADE' ? 'Maximum risk per trade' : 'Maximum combined open risk',
      currentValue: ruleId === 'MAX_RISK_PER_TRADE' ? positionRisk.highestSinglePositionPercent ?? 0 : positionRisk.totalRiskPercent ?? 0,
      threshold: ruleId === 'MAX_RISK_PER_TRADE' ? maxRiskPerTrade : maxCombinedOpenRisk,
    }));
    for (const breach of positionRiskBreaches) {
      const evidence = {
        rulebookVersion: terms?.version ?? null,
        sourceSnapshotId: snapshot.id,
        snapshotAt: snapshot.timestamp.toISOString(),
        ruleId: breach.ruleId,
        currentRiskPercent: breach.currentValue,
        maximumRiskPercent: breach.threshold,
        totalOpenRiskPercent: positionRisk.totalRiskPercent,
        highestSinglePositionPercent: positionRisk.highestSinglePositionPercent,
        positions: openPositions.map((position) => ({ ticket: position.ticket, symbol: position.symbol, stopLoss: position.stopLoss === null ? null : Number(position.stopLoss), riskToStopLoss: position.riskToStopLoss === null ? null : Number(position.riskToStopLoss) })),
      };
      const priorRiskEvent = await tx.riskEvent.findFirst({
        where: { evaluationId: evaluation.id, ruleId: breach.ruleId, timestamp: snapshot.timestamp },
        select: { id: true },
      });
      if (!priorRiskEvent) {
        await tx.riskEvent.create({
          data: {
            evaluationId: evaluation.id,
            ruleId: breach.ruleId,
            ruleName: breach.ruleName,
            type: 'BREACH',
            message: `${breach.ruleName} exceeded in a verified MT5 snapshot.`,
            currentValue: breach.currentValue,
            threshold: breach.threshold,
            timestamp: snapshot.timestamp,
            metadata: evidence,
          },
        });
        await tx.violation.create({
          data: {
            evaluationId: evaluation.id,
            type: 'POSITION_RISK',
            severity: 'CRITICAL',
            detectedAt: snapshot.timestamp,
            reason: `${breach.ruleName} exceeded in verified MT5 position data.`,
            evidence,
          },
        });
      }
    }

    await tx.evaluation.update({
      where: { id: evaluation.id },
      data: { status: 'FAILED', completionDate: snapshot.timestamp },
    });
    emailIds.push(...await closeDemoAssignment(tx, {
      evaluationId: evaluation.id, accountId, timestamp: snapshot.timestamp, reason: 'BREACH',
    }));
    await tx.auditLog.create({
      data: {
        actorType: 'SERVICE',
        action: 'AUTO_FAIL_EVALUATION_RISK_BREACH',
        resource: 'Evaluation',
        resourceId: evaluation.id,
        details: { accountId, snapshotId: snapshot.id, dailyFloor: decision.dailyFloor, overallFloor: decision.overallFloor, positionRiskBreaches: positionRisk.breaches },
      },
    });
    const failureReasons = [
      ...(decision.kind === 'BREACH' ? decision.violations.map((breach) => {
        const label = breach.type === 'DAILY_LOSS' ? 'Daily loss limit' : configuredOverallLossType === 'TRAILING' ? 'Trailing overall loss limit' : 'Overall loss limit';
        const floor = breach.type === 'DAILY_LOSS' ? decision.dailyFloor : decision.overallFloor;
        return `Reason: ${label} reached. Equity was ${displayUsd(currentEquity)}; the minimum was ${displayUsd(floor)}.`;
      }) : []),
      ...positionRiskBreaches.map((breach) => `Reason: ${breach.ruleName} exceeded. Risk was ${breach.currentValue.toFixed(2)}%; the limit was ${breach.threshold.toFixed(2)}%.`),
    ];
    const emailId = await queueCustomerEmail(tx, {
      to: evaluation.customer.email,
      name: evaluation.customer.name,
      eventKey: `evaluation:${evaluation.id}:failed:${snapshot.id}`,
      subject: 'Your VORNIX evaluation result',
      title: 'Your evaluation did not pass',
      paragraphs: [
        ...failureReasons,
        'Trading access for this evaluation has ended. Review the result in your dashboard or contact Support if you believe it is incorrect.',
      ],
    });
    await queueCustomerNotification(tx, {
      userId: evaluation.customerId,
      eventKey: `evaluation:${evaluation.id}:failed:${snapshot.id}`,
      type: NotificationType.EVALUATION_FAILED,
      title: 'Evaluation marked failed',
      content: failureReasons.join(' '),
    });
    if (emailId) emailIds.push(emailId);
    emailIds.push(...await issueFailureReturnOffer(tx, evaluation.id));
    return { status: 'FAILED', evaluationId: evaluation.id, emailIds };
  }

  // An unknown UTC opening prevents a daily-loss decision or stage pass, but
  // the independently verified overall and open-position limits above still run.
  if (openingEquityUnavailable) {
    const ruleId = 'UTC_OPENING_EQUITY_UNAVAILABLE';
    const alreadyAlerted = await tx.riskEvent.findFirst({
      where: { evaluationId: evaluation.id, ruleId, type: 'WARNING', timestamp: { gte: dayStart, lt: addUtcCalendarDays(dayStart, 1) } },
      select: { id: true },
    });
    if (!alreadyAlerted) {
      await tx.riskEvent.create({ data: {
        evaluationId: evaluation.id, ruleId, ruleName: 'Daily opening level needs review', type: 'WARNING',
        message: 'The MT5 monitor missed the UTC opening window and a flat, unchanged account could not be verified. Daily loss and stage completion are paused for review.',
        currentValue: currentEquity, threshold: 0, timestamp: snapshot.timestamp,
        metadata: { sourceSnapshotId: snapshot.id, utcTradingDate: utcDayKey(dayStart) },
      } });
      const administrators = await tx.user.findMany({
        where: { role: { in: ['ADMIN', 'SUPER_ADMIN'] }, emailVerified: { not: null } },
        select: { id: true, email: true, name: true },
      });
      for (const administrator of administrators) {
        const key = `evaluation:${evaluation.id}:opening-gap:${utcDayKey(dayStart)}:${administrator.id}`;
        await queueCustomerNotification(tx, {
          userId: administrator.id, eventKey: `${key}:notification`, type: NotificationType.SYSTEM_ANNOUNCEMENT,
          title: 'Daily trading limit needs review',
          content: `Evaluation ${evaluation.id} missed its verified UTC opening level. Daily loss and stage completion are paused; review the MT5 monitoring gap.`,
        });
        emailIds.push(await queueCustomerEmail(tx, {
          to: administrator.email, name: administrator.name, eventKey: key,
          subject: 'VORNIX daily trading limit needs review', title: 'Review a monitoring gap',
          paragraphs: [
            `Evaluation ${evaluation.id} has no verified daily opening level for ${utcDayKey(dayStart)}.`,
            'The account was not flat and unchanged across the gap, so VORNIX has not guessed a daily loss floor. Stage completion is paused; the independently verified overall loss limit still applies.',
            'Open Admin → Monitoring and Admin → Evaluations to review the saved reports and trading activity.',
          ],
        }));
      }
    }
    return { status: 'RULES_UNAVAILABLE', evaluationId: evaluation.id, emailIds };
  }

  if (!positionRisk.complete) {
    const ruleId = 'OPEN_POSITION_RISK_UNAVAILABLE';
    // One daily reminder; every snapshot still saves its own risk calculation.
    // Ingestion serializes the lookup and create with the account snapshot.
    const priorRiskEvent = await tx.riskEvent.findFirst({
      where: {
        evaluationId: evaluation.id, ruleId, type: 'WARNING',
        timestamp: { gte: dayStart, lt: addUtcCalendarDays(dayStart, 1) },
      },
      select: { id: true },
    });
    if (!priorRiskEvent) {
      await tx.riskEvent.create({
        data: {
          evaluationId: evaluation.id,
          ruleId,
          ruleName: 'Open position risk could not be calculated',
          type: 'WARNING',
          message: 'At least one open MT5 position has no verifiable risk-to-stop calculation. The account is not failed; stage progression waits until exposure can be measured.',
          currentValue: 0,
          threshold: maxCombinedOpenRisk,
          timestamp: snapshot.timestamp,
          metadata: {
            sourceSnapshotId: snapshot.id,
            positions: openPositions.map((position) => ({ ticket: position.ticket, symbol: position.symbol, hasStopLoss: position.stopLoss !== null, riskCalculated: position.riskToStopLoss !== null })),
          },
        },
      });
    }
    return { status: 'RISK_DATA_UNAVAILABLE', evaluationId: evaluation.id, emailIds };
  }

  if (decision.kind === 'STAGE_PASSED' || decision.kind === 'FUNDED_PHASE_READY') {
    const nextPhase = decision.kind === 'FUNDED_PHASE_READY' ? 'FUNDED' : phase;
    const nextStage = decision.kind === 'STAGE_PASSED'
      ? evaluation.product.stages.find((item) => item.stage === decision.nextStage) ?? null
      : null;
    if (decision.kind === 'STAGE_PASSED' && !nextStage) {
      return { status: 'RULES_UNAVAILABLE', evaluationId: evaluation.id, emailIds };
    }
    emailIds.push(...await closeDemoAssignment(tx, {
      evaluationId: evaluation.id, accountId, timestamp: snapshot.timestamp, reason: 'STAGE_COMPLETE',
    }));
    const nextDailyLoss = Number(nextStage?.dailyLoss ?? evaluation.product.dailyDrawdown);
    const nextOverallLoss = Number(nextStage?.overallLoss ?? evaluation.product.maxLoss);
    const startingBalance = Number(evaluation.startingBalance);
    const fundedPhaseReady = decision.kind === 'FUNDED_PHASE_READY';
    await tx.evaluation.update({
      where: { id: evaluation.id },
      data: {
        phase: nextPhase,
        currentStage: nextStage?.stage ?? evaluation.currentStage,
        status: 'PENDING',
        accountId: null,
        startDate: null,
        completionDate: null,
        currentBalance: asMoney(startingBalance),
        highestEquity: asMoney(startingBalance),
        dailyLossFloor: asMoney(startingBalance * (1 - nextDailyLoss / 100)),
        overallLossFloor: asMoney(startingBalance * (1 - nextOverallLoss / 100)),
        tradeCount: 0,
        qualifyingDays: 0,
        lastTradeDate: null,
      },
    });
    await tx.auditLog.create({
      data: {
        actorType: 'SERVICE',
        action: fundedPhaseReady ? 'EVALUATION_PASSED_FUNDING_ALLOCATION_PENDING' : 'ADVANCE_EVALUATION_STAGE',
        resource: 'Evaluation',
        resourceId: evaluation.id,
        details: {
          previousStage: evaluation.currentStage,
          nextStage: nextStage?.stage ?? null,
          nextPhase,
          previousAccountId: accountId,
          snapshotId: snapshot.id,
          qualifyingDays,
        },
      },
    });
    const emailId = await queueCustomerEmail(tx, {
      to: evaluation.customer.email,
      name: evaluation.customer.name,
      eventKey: fundedPhaseReady
        ? `evaluation:${evaluation.id}:funded-phase-ready`
        : `evaluation:${evaluation.id}:stage:${nextStage?.stage}:ready`,
      subject: fundedPhaseReady ? 'Your VORNIX evaluation is complete' : 'Your VORNIX next evaluation stage is ready',
      title: fundedPhaseReady ? 'Your evaluation targets are complete' : 'You passed an evaluation stage',
      paragraphs: [
        fundedPhaseReady
          ? 'Your verified trading data met the final stage target and minimum trading-day requirement. A fresh simulated funded demo account is now required.'
          : `Your verified trading data met the ${nextStage?.name ?? 'next'} stage requirements. A fresh demo account is required for the next stage.`,
        'The completed stage has ended. Stop using its trading account. You will receive fresh account details after a new account is assigned.',
        'The next evaluation stage remains in the operations queue until a compatible, healthy trading account is assigned and activated.',
      ],
    });
    await queueCustomerNotification(tx, {
      userId: evaluation.customerId,
      eventKey: fundedPhaseReady
        ? `evaluation:${evaluation.id}:funded-phase-ready`
        : `evaluation:${evaluation.id}:stage:${nextStage?.stage}:ready`,
      type: NotificationType.EVALUATION_PASSED,
      title: fundedPhaseReady ? 'Evaluation targets complete' : 'Evaluation stage passed',
      content: fundedPhaseReady
        ? 'Your verified MT5 results met the final stage target. A fresh simulated funded demo account is being prepared.'
        : `You passed this stage. A fresh ${evaluation.product.size} trading account is being prepared for ${nextStage?.name ?? 'the next stage'}.`,
    });
    return {
      status: fundedPhaseReady ? 'FUNDED_PHASE_PENDING' : 'ADVANCED',
      evaluationId: evaluation.id,
      emailIds: emailId ? [...emailIds, emailId] : emailIds,
      allocateNextAccount: true,
    };
  }

  return { status: 'ACTIVE', evaluationId: evaluation.id, emailIds };
}
