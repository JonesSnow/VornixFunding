import { NextRequest, NextResponse } from 'next/server';
import { getPrisma, getUserIdFromSession, getUserRoleFromSession } from '@/lib/prisma';
import { AccountStatus, MonitoringStatus, UserRole } from '@/types';
import { getEffectiveMonitoringStatus, sequentialMonitoringCapacity } from '@/lib/monitoring/freshness';
import { monitoringQueueWhere } from '@/lib/monitoring/agent-queue';
import { assessOpenPositionRisk } from '@/lib/services/risk';

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

const allowedRoles = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.RISK_ANALYST, UserRole.VIEWER];

export async function GET(request: NextRequest) {
  if (!await getUserIdFromSession(request)) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  const role = await getUserRoleFromSession(request);
  if (!role || !allowedRoles.includes(role as UserRole)) return NextResponse.json({ error: 'Monitoring access required' }, { status: 403 });
  const prisma = getPrisma();
  if (!prisma) return NextResponse.json({ error: 'Local database unavailable' }, { status: 503 });

  try {
    const now = Date.now();
    const currentDate = new Date(now);
    const todayUtc = new Date(Date.UTC(currentDate.getUTCFullYear(), currentDate.getUTCMonth(), currentDate.getUTCDate()));
    const [agents, accounts, queuedAccounts] = await Promise.all([
      prisma.monitoringAgent.findMany({ orderBy: { lastHeartbeat: 'desc' }, take: 20 }),
      prisma.mT5Account.findMany({
        select: {
          id: true, accountId: true, broker: true, server: true, login: true, size: true, category: true, currency: true,
          status: true, accountMode: true, monitoringStatus: true, lastHeartbeat: true, verificationNote: true,
          accountSnapshots: {
            orderBy: { timestamp: 'desc' }, take: 1,
            select: { id: true, timestamp: true, equity: true, balance: true, profit: true, currency: true, terminalConnected: true },
          },
          positions: { where: { isOpen: true }, select: { ticket: true, symbol: true, stopLoss: true, riskToStopLoss: true } },
          evaluations: {
            orderBy: { createdAt: 'desc' }, take: 5,
            select: {
              id: true, status: true, currentStage: true, startingBalance: true, currentBalance: true, createdAt: true,
              dailyLossFloor: true, overallLossFloor: true, startDate: true, lastTradeDate: true,
              dailyRiskBaselines: { where: { tradingDate: todayUtc }, take: 1, select: { id: true } },
              riskCalculations: {
                orderBy: { calculatedAt: 'desc' }, take: 1,
                select: { id: true, snapshotId: true, rulebookVersion: true, status: true, rules: true, inputs: true, result: true, calculatedAt: true },
              },
              customer: { select: { name: true, email: true } },
              product: { select: {
                name: true, category: true, size: true, currency: true, terms: true,
                stages: { select: { stage: true, name: true, target: true, dailyLoss: true, overallLoss: true, overallLossType: true, tradingDays: true } },
              } },
              violations: { orderBy: [{ detectedAt: 'desc' }, { id: 'desc' }], take: 10, select: {
                id: true, type: true, severity: true, detectedAt: true, resolved: true, reason: true, evidence: true,
              } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.mT5Account.count({ where: monitoringQueueWhere() }),
    ]);

    const displayedEvaluations = accounts.flatMap((account) => {
      const active = account.evaluations.find((evaluation) => evaluation.status === 'ACTIVE');
      const displayed = active ?? account.evaluations[0];
      return displayed ? [displayed] : [];
    });
    const displayedEvaluationIds = [...new Set(displayedEvaluations.map((evaluation) => evaluation.id))];
    const [riskEventCounts, violationCounts, latestRiskEvents] = displayedEvaluationIds.length
      ? await Promise.all([
          prisma.riskEvent.groupBy({
            by: ['evaluationId', 'type'],
            where: { evaluationId: { in: displayedEvaluationIds } },
            _count: { _all: true },
          }),
          prisma.violation.groupBy({
            by: ['evaluationId', 'type', 'resolved'],
            where: { evaluationId: { in: displayedEvaluationIds } },
            _count: { _all: true },
          }),
          // RiskEvent has no Prisma evaluation relation; bound each history here.
          Promise.all(displayedEvaluationIds.map(async (evaluationId) => ({
            evaluationId,
            events: await prisma.riskEvent.findMany({
              where: { evaluationId },
              orderBy: [{ timestamp: 'desc' }, { id: 'desc' }],
              take: 10,
              select: { id: true, ruleId: true, ruleName: true, type: true, message: true, currentValue: true, threshold: true, timestamp: true, metadata: true },
            }),
          }))),
        ])
      : [[], [], []];
    const eventsByEvaluation = new Map(latestRiskEvents.map(({ evaluationId, events }) => [evaluationId, events]));
    const countsByEvaluation = new Map(displayedEvaluationIds.map((id) => [id, {
      recordedBreachCount: 0, warningCount: 0, openItems: 0,
    }]));
    for (const group of riskEventCounts) {
      const counts = countsByEvaluation.get(group.evaluationId)!;
      counts.recordedBreachCount += group.type === 'BREACH' ? group._count._all : 0;
      counts.warningCount += group.type === 'WARNING' ? group._count._all : 0;
      counts.openItems += group._count._all;
    }
    for (const group of violationCounts) {
      const counts = countsByEvaluation.get(group.evaluationId)!;
      counts.recordedBreachCount += ['DAILY_LOSS', 'OVERALL_LOSS', 'POSITION_RISK', 'PROHIBITED_TRADE', 'TAMPERING'].includes(group.type) ? group._count._all : 0;
      counts.warningCount += group.type === 'INACTIVITY' ? group._count._all : 0;
      counts.openItems += group.resolved ? 0 : group._count._all;
    }

    const rows = accounts.map((account) => {
      const snapshot = account.accountSnapshots[0] ?? null;
      const evaluation = account.evaluations.find((item) => item.status === 'ACTIVE') ?? null;
      const latestEvaluation = evaluation ?? account.evaluations[0] ?? null;
      const monitoringStatus = account.status === AccountStatus.AVAILABLE
        ? MonitoringStatus.DISABLED
        : getEffectiveMonitoringStatus(account.monitoringStatus, snapshot?.timestamp, now);
      const evaluationRiskEvents = latestEvaluation ? (eventsByEvaluation.get(latestEvaluation.id) ?? []) : [];
      const latestCalculation = latestEvaluation?.riskCalculations?.[0] ?? null;
      const calculationMatchesSnapshot = Boolean(latestCalculation && snapshot && latestCalculation.snapshotId === snapshot.id);
      const reviewItems = latestEvaluation ? [
        ...latestEvaluation.violations.map((violation) => ({
          id: violation.id, source: 'VIOLATION' as const, type: violation.type, severity: violation.severity,
          detectedAt: violation.detectedAt, resolved: violation.resolved, reason: violation.reason, evidence: violation.evidence,
        })),
        ...evaluationRiskEvents.map((event) => ({
          id: event.id, source: 'RISK_EVENT' as const, type: event.type, severity: event.type,
          detectedAt: event.timestamp, resolved: false, reason: event.message,
          evidence: { ruleId: event.ruleId, ruleName: event.ruleName, currentValue: event.currentValue, threshold: event.threshold, metadata: event.metadata },
        })),
      ].sort((a, b) => b.detectedAt.getTime() - a.detectedAt.getTime() || b.id.localeCompare(a.id)) : [];
      const { recordedBreachCount, warningCount, openItems } = (latestEvaluation && countsByEvaluation.get(latestEvaluation.id)) || {
        recordedBreachCount: 0, warningCount: 0, openItems: 0,
      };
      const hasRecordedBreach = recordedBreachCount > 0;
      const hasWarning = warningCount > 0;
      const hasFreshConnectedSnapshot = Boolean(snapshot?.terminalConnected && ['HEALTHY', 'CONNECTED', 'SYNCHRONIZING'].includes(monitoringStatus));
      const calculationReady = Boolean(latestEvaluation?.status === 'ACTIVE' && hasFreshConnectedSnapshot && (
        (calculationMatchesSnapshot && ['WITHIN_LIMITS', 'WARNING', 'BREACHED'].includes(latestCalculation?.status ?? '')) ||
        (!latestCalculation && latestEvaluation.dailyRiskBaselines.length > 0)
      ));
      const calculationRiskStatus = calculationMatchesSnapshot ? latestCalculation.status : null;
      const riskReviewStatus = !latestEvaluation ? 'NO_ACTIVE_EVALUATION'
        : hasRecordedBreach ? 'BREACH_RECORDED'
          : hasWarning ? 'WARNING_RECORDED'
            : latestEvaluation.status === 'FAILED' ? 'EVALUATION_FAILED'
              : latestEvaluation.status === 'ACTIVE' && hasFreshConnectedSnapshot && calculationRiskStatus === 'WITHIN_LIMITS' ? 'WITHIN_LIMITS'
                : latestEvaluation.status === 'ACTIVE' && hasFreshConnectedSnapshot && calculationRiskStatus === 'WARNING' ? 'WARNING_RECORDED'
                  : latestEvaluation.status === 'ACTIVE' && hasFreshConnectedSnapshot && calculationRiskStatus === 'BREACHED' ? 'BREACH_RECORDED'
                    : latestEvaluation.status === 'ACTIVE' && hasFreshConnectedSnapshot && ['RULES_UNAVAILABLE', 'RISK_DATA_UNAVAILABLE'].includes(calculationRiskStatus ?? '') ? 'MONITORING_ISSUE'
                      : latestEvaluation.status === 'ACTIVE' && hasFreshConnectedSnapshot && !latestCalculation && latestEvaluation.dailyRiskBaselines.length > 0 ? 'WITHIN_LIMITS'
                        : latestEvaluation.status === 'ACTIVE' && hasFreshConnectedSnapshot && Boolean(latestCalculation) ? 'MONITORING_ISSUE'
                : latestEvaluation.status === 'ACTIVE' ? 'UNASSESSED' : 'NO_ACTIVE_EVALUATION';
      const stage = latestEvaluation?.product.stages.find((item) => item.stage === latestEvaluation.currentStage) ?? null;
      const activeStage = evaluation?.product.stages.find((item) => item.stage === evaluation.currentStage) ?? null;
      const riskTerms = record(evaluation?.product.terms);
      const riskPolicy = record(riskTerms?.risk);
      const maxRiskPerTrade = Number(riskPolicy?.maximumRiskPerTradePercent ?? riskTerms?.maxRiskPerTradePercent);
      const maxCombinedOpenRisk = Number(riskPolicy?.maximumCombinedOpenRiskPercent ?? riskTerms?.maxCombinedOpenRiskPercent);
      let positionRisk = null;
      if (evaluation && Number.isFinite(maxRiskPerTrade) && Number.isFinite(maxCombinedOpenRisk)) {
        try {
          const assessment = assessOpenPositionRisk(
            account.positions.map((position) => ({ riskToStopLoss: position.riskToStopLoss === null ? null : Number(position.riskToStopLoss) })),
            Number(evaluation.startingBalance),
            maxRiskPerTrade,
            maxCombinedOpenRisk,
          );
          positionRisk = {
            status: assessment.complete ? 'MEASURED' : 'UNAVAILABLE',
            openPositions: account.positions.length,
            totalRiskPercent: assessment.totalRiskPercent,
            highestSinglePositionPercent: assessment.highestSinglePositionPercent,
            maximumRiskPerTradePercent: maxRiskPerTrade,
            maximumCombinedOpenRiskPercent: maxCombinedOpenRisk,
            breaches: assessment.breaches,
          };
        } catch {
          positionRisk = { status: 'UNAVAILABLE', openPositions: account.positions.length, totalRiskPercent: null, highestSinglePositionPercent: null, maximumRiskPerTradePercent: maxRiskPerTrade, maximumCombinedOpenRiskPercent: maxCombinedOpenRisk, breaches: [] };
        }
      }

      return {
        id: account.id,
        accountId: account.accountId,
        broker: account.broker,
        server: account.server,
        login: account.login,
        size: account.size,
        category: account.category,
        currency: account.currency,
        accountStatus: account.status,
        accountMode: account.accountMode,
        monitoringStatus,
        lastHeartbeat: snapshot?.timestamp ?? account.lastHeartbeat,
        verificationNote: account.verificationNote,
        latestSnapshot: snapshot ? {
          timestamp: snapshot.timestamp,
          equity: Number(snapshot.equity),
          balance: Number(snapshot.balance),
          profit: Number(snapshot.profit),
          currency: snapshot.currency,
          terminalConnected: snapshot.terminalConnected,
        } : null,
        activeEvaluation: evaluation ? {
          id: evaluation.id,
          status: evaluation.status,
          stage: evaluation.currentStage,
          trader: evaluation.customer.name || evaluation.customer.email,
          traderEmail: evaluation.customer.email,
          startingBalance: Number(evaluation.startingBalance),
          product: evaluation.product.name,
          category: evaluation.product.category,
          size: evaluation.product.size,
          currency: evaluation.product.currency,
          startedAt: evaluation.startDate,
          lastTradeAt: evaluation.lastTradeDate,
          rules: activeStage ? {
            stageName: activeStage.name,
            targetPercent: Number(activeStage.target),
            dailyLossPercent: Number(activeStage.dailyLoss),
            overallLossPercent: Number(activeStage.overallLoss),
            overallLossType: activeStage.overallLossType,
            minimumTradingDays: activeStage.tradingDays,
          } : null,
          positionRisk,
        } : null,
        latestEvaluation: latestEvaluation ? {
          id: latestEvaluation.id,
          status: latestEvaluation.status,
          trader: latestEvaluation.customer.name || latestEvaluation.customer.email,
          product: latestEvaluation.product.name,
          stage: latestEvaluation.currentStage,
          createdAt: latestEvaluation.createdAt,
          startedAt: latestEvaluation.startDate,
          lastTradeAt: latestEvaluation.lastTradeDate,
          rules: stage ? {
            stageName: stage.name,
            targetPercent: Number(stage.target),
            dailyLossPercent: Number(stage.dailyLoss),
            overallLossPercent: Number(stage.overallLoss),
            overallLossType: stage.overallLossType,
            minimumTradingDays: stage.tradingDays,
          } : null,
        } : null,
        riskReview: {
          status: riskReviewStatus,
          openItems,
          recordedBreachCount,
          warningCount,
          latestCalculation: latestCalculation ? {
            id: latestCalculation.id,
            snapshotId: latestCalculation.snapshotId,
            rulebookVersion: latestCalculation.rulebookVersion,
            status: latestCalculation.status,
            calculatedAt: latestCalculation.calculatedAt,
            rules: latestCalculation.rules,
            inputs: latestCalculation.inputs,
            result: latestCalculation.result,
          } : null,
          calculationReady,
          items: reviewItems.slice(0, 10),
        },
      };
    });
    const activeRows = rows.filter((account) => account.activeEvaluation);
    const summary = {
      totalAccounts: rows.length,
      assignedAccounts: rows.filter((account) => account.accountStatus === 'ASSIGNED').length,
      activeEvaluations: activeRows.length,
      recordedBreaches: activeRows.reduce((count, account) => count + account.riskReview.recordedBreachCount, 0),
      warnings: activeRows.reduce((count, account) => count + account.riskReview.warningCount, 0),
      unassessedEvaluations: activeRows.filter((account) => ['UNASSESSED', 'MONITORING_ISSUE'].includes(account.riskReview.status)).length,
      riskCalculationIssues: activeRows.filter((account) => !account.riskReview.calculationReady).length,
      monitoringAttention: activeRows.filter((account) => !['HEALTHY', 'CONNECTED', 'SYNCHRONIZING'].includes(account.monitoringStatus)).length,
    };
    const riskCalculationAvailable = activeRows.length > 0 && summary.riskCalculationIssues === 0;
    const riskCalculationNote = activeRows.length === 0
      ? 'No active evaluation currently needs a risk calculation. Checks begin when a verified account is assigned to an active evaluation and fresh connected snapshots arrive.'
      : riskCalculationAvailable
        ? 'Every active evaluation has a fresh connected MT5 snapshot and a current risk assessment. Missing or stale monitoring data is never treated as a breach.'
        : `${summary.riskCalculationIssues} of ${activeRows.length} active evaluation${activeRows.length === 1 ? '' : 's'} currently lack a fresh, usable risk assessment. Review the account feed and latest calculation details. Missing or stale monitoring data is never treated as a breach.`;

    return NextResponse.json({
      checkedAt: new Date(now).toISOString(),
      riskCalculationAvailable,
      riskCalculationNote,
      capacity: sequentialMonitoringCapacity(queuedAccounts),
      summary,
      agents: agents.map((agent) => ({
        id: agent.agentId,
        version: agent.version,
        status: getEffectiveMonitoringStatus(agent.status, agent.lastHeartbeat, now),
        lastHeartbeat: agent.lastHeartbeat,
        accountsMonitored: agent.accountsMonitored,
        errorCount: agent.errorCount,
      })),
      accounts: rows,
    });
  } catch {
    return NextResponse.json({ error: 'Could not load monitoring records' }, { status: 503 });
  }
}
