import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { NextRequest, NextResponse } from 'next/server';
import { AccountSize, AccountSizeLabel, AccountSizeValue, AccountStatus, MT5AccountMode, MonitoringStatus } from '@/types';
import { getPrisma } from '@/lib/prisma';
import { safeErrorDiagnostic } from '@/lib/errors/safe-diagnostic';
import { isAuthorizedMonitoringAgent, isMonitoringAgentKeyConfigured } from '@/lib/monitoring/agent-auth';
import { isMonitoringFresh } from '@/lib/monitoring/freshness';
import { allocateAnyCompatibleAccountForEvaluation, allocateOldestPendingEvaluationForAccount, autoActivateReadyEvaluationForAccount } from '@/lib/evaluations/activation';
import { processMonitoringRiskSnapshot } from '@/lib/evaluations/monitoring-risk-persistence';
import { deliverEmailOutboxMessage } from '@/lib/email/outbox';
import { queueAdminMt5VerificationAlert, type Mt5VerificationFailure } from '@/lib/monitoring/verification-alerts';
import { isNonTradingMt5DealType } from '@/lib/monitoring/deal-classification';
import { fulfillPaidCryptoOrdersForAccount } from '@/lib/payments/purchase';
import { hasMatchingStartingBalance } from '@/lib/accounts/sale-eligibility';

type PositionInput = {
  ticket: string; symbol: string; side: 'BUY' | 'SELL'; volume: number;
  openPrice: number; currentPrice: number; stopLoss: number | null; takeProfit: number | null;
  riskToStopLoss: number | null; profit: number; swap: number; commission: number | null; openedAt: Date;
};

type DealInput = {
  ticket: string; positionTicket: string | null; symbol: string; entry: string; type: string;
  volume: number; price: number; profit: number; commission: number; swap: number; occurredAt: Date;
};

function textField(value: unknown, max = 160): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max;
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function dateField(value: unknown): Date | null {
  if (typeof value !== 'string' || value.length > 40) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) || date.getTime() > Date.now() + 5 * 60 * 1000 ? null : date;
}

function parsePositions(value: unknown): PositionInput[] | null {
  if (!Array.isArray(value) || value.length > 1000) return null;
  const result: PositionInput[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') return null;
    const row = item as Record<string, unknown>;
    const side = typeof row.side === 'string' ? row.side.toUpperCase() : '';
    const openedAt = dateField(row.openedAt);
    const optionalPrice = (number: unknown) => number === null || number === undefined ? null : finite(number) ? number : NaN;
    const stopLoss = optionalPrice(row.stopLoss);
    const takeProfit = optionalPrice(row.takeProfit);
    const riskToStopLoss = optionalPrice(row.riskToStopLoss);
    const commission = row.commission === null || row.commission === undefined
      ? null
      : finite(row.commission) ? row.commission : NaN;
    if (!textField(row.ticket, 80) || !textField(row.symbol, 32) || !['BUY', 'SELL'].includes(side) ||
        !finite(row.volume) || row.volume <= 0 || !finite(row.openPrice) || !finite(row.currentPrice) ||
        !finite(row.profit) || !finite(row.swap) || !openedAt || Number.isNaN(commission) ||
        Number.isNaN(stopLoss) || Number.isNaN(takeProfit) || (riskToStopLoss !== null && riskToStopLoss < 0)) return null;
    result.push({
      ticket: row.ticket.trim(), symbol: row.symbol.trim(), side: side as PositionInput['side'],
      volume: row.volume, openPrice: row.openPrice, currentPrice: row.currentPrice,
      stopLoss, takeProfit, riskToStopLoss, profit: row.profit, swap: row.swap, commission, openedAt,
    });
  }
  return result;
}

function parseDeals(value: unknown): DealInput[] | null {
  if (!Array.isArray(value) || value.length > 5000) return null;
  const result: DealInput[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') return null;
    const row = item as Record<string, unknown>;
    const occurredAt = dateField(row.occurredAt);
    const type = textField(row.type, 32) ? row.type.trim() : '';
    const symbol = typeof row.symbol === 'string' ? row.symbol.trim() : '';
    const symbolValid = symbol.length > 0 && symbol.length <= 32 || symbol.length === 0 && isNonTradingMt5DealType(type);
    if (!textField(row.ticket, 80) || !symbolValid || !textField(row.entry, 24) || !type || type.length > 32 ||
        (row.positionTicket !== null && row.positionTicket !== undefined && !textField(row.positionTicket, 80)) ||
        !finite(row.volume) || row.volume < 0 || !finite(row.price) || !finite(row.profit) ||
        !finite(row.commission) || !finite(row.swap) || !occurredAt) return null;
    result.push({
      ticket: row.ticket.trim(), positionTicket: typeof row.positionTicket === 'string' ? row.positionTicket : null,
      symbol, entry: row.entry.trim(), type, volume: row.volume,
      price: row.price, profit: row.profit, commission: row.commission, swap: row.swap, occurredAt,
    });
  }
  return result;
}

async function upsertDeals(tx: Prisma.TransactionClient, accountId: string, deals: DealInput[]): Promise<void> {
  if (deals.length === 0) return;
  // Preserve the last occurrence, matching the previous row-by-row upsert behavior.
  const byTicket = new Map(deals.map((deal) => [deal.ticket, deal]));
  const rows = Array.from(byTicket.values(), (deal) => ({ id: randomUUID(), ...deal }));
  await tx.$executeRaw`
    INSERT INTO "MT5Deal" ("id", "accountId", "ticket", "positionTicket", "symbol", "entry", "type",
                           "volume", "price", "profit", "commission", "swap", "occurredAt")
    SELECT history.id, ${accountId}, history.ticket, history."positionTicket", history.symbol, history.entry,
           history.type, history.volume, history.price, history.profit, history.commission, history.swap,
           history."occurredAt" AT TIME ZONE 'UTC'
    FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS history(
      id text, ticket text, "positionTicket" text, symbol text, entry text, type text, volume numeric,
      price numeric, profit numeric, commission numeric, swap numeric, "occurredAt" timestamptz)
    ON CONFLICT ("accountId", "ticket") DO UPDATE SET
      "positionTicket" = EXCLUDED."positionTicket", "symbol" = EXCLUDED."symbol", "entry" = EXCLUDED."entry",
      "type" = EXCLUDED."type", "volume" = EXCLUDED."volume", "price" = EXCLUDED."price",
      "profit" = EXCLUDED."profit", "commission" = EXCLUDED."commission", "swap" = EXCLUDED."swap",
      "occurredAt" = EXCLUDED."occurredAt"
    WHERE ("MT5Deal"."positionTicket", "MT5Deal"."symbol", "MT5Deal"."entry", "MT5Deal"."type",
           "MT5Deal"."volume", "MT5Deal"."price", "MT5Deal"."profit", "MT5Deal"."commission",
           "MT5Deal"."swap", "MT5Deal"."occurredAt") IS DISTINCT FROM
          (EXCLUDED."positionTicket", EXCLUDED."symbol", EXCLUDED."entry", EXCLUDED."type",
           EXCLUDED."volume", EXCLUDED."price", EXCLUDED."profit", EXCLUDED."commission",
           EXCLUDED."swap", EXCLUDED."occurredAt")
  `;
}

function isPreAllocationAccount(status: string): boolean {
  return [AccountStatus.PENDING_VERIFICATION, AccountStatus.AVAILABLE, AccountStatus.RESERVED].includes(status as AccountStatus);
}

function getAccountVerificationFailure(input: {
  account: { login: string; server: string; currency: string; leverage: number | null; size: string; status: string; resetConfirmedAt?: Date | null };
  login: string;
  server: string;
  currency: string;
  leverage: number | null;
  balance: number;
  accountMode: MT5AccountMode;
  terminalConnected: boolean;
}): { note: string; failure: Mt5VerificationFailure } | null {
  const { account } = input;
  const inventoryAccount = isPreAllocationAccount(account.status);
  const identityMatches = account.login === input.login && account.server === input.server;
  const configurationMatches = account.currency === input.currency;

  if (!identityMatches) return { note: 'MT5 login or server did not match the registered inventory record.', failure: 'IDENTITY_MISMATCH' };
  if (!configurationMatches) return { note: 'MT5 account currency did not match the registered inventory record.', failure: 'CONFIGURATION_MISMATCH' };
  if (inventoryAccount && !hasMatchingStartingBalance(input.balance, account.size as AccountSize)) {
    const expectedBalance = AccountSizeValue[account.size as AccountSize];
    const formatAmount = (amount: number) => new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
    return {
      note: `The demo account balance does not match its registered account size. Detected ${input.currency} ${formatAmount(input.balance)}; expected ${account.currency} ${formatAmount(expectedBalance)} for ${AccountSizeLabel[account.size as AccountSize]}.`,
      failure: 'BALANCE_MISMATCH',
    };
  }
  if (input.accountMode !== MT5AccountMode.DEMO) return { note: 'The connected terminal is not an active demo session.', failure: 'NOT_DEMO' };
  if (!input.terminalConnected) return { note: 'The MT5 terminal is disconnected.', failure: 'TERMINAL_DISCONNECTED' };
  return null;
}

export async function POST(request: NextRequest) {
  if (!isMonitoringAgentKeyConfigured()) return NextResponse.json({ error: 'Local monitoring authentication is not configured' }, { status: 503 });
  if (!isAuthorizedMonitoringAgent(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const prisma = getPrisma();
  if (!prisma) return NextResponse.json({ error: 'Local database unavailable' }, { status: 503 });

  let body: Record<string, unknown>;
  try {
    const value = await request.json();
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('Expected a report object');
    body = value;
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON' }, { status: 400 });
  }

  const timestamp = dateField(body.timestamp);
  const leverage = body.leverage === null || body.leverage === undefined ? null : body.leverage;
  const historyOnly = body.historyOnly === true;
  const positions = historyOnly && body.positions === undefined ? [] : parsePositions(body.positions);
  const deals = parseDeals(body.deals);
  const accountMode = body.accountMode as MT5AccountMode;

  if (!textField(body.agentId, 128) || !textField(body.accountId, 80) || !textField(body.login, 64) ||
      !textField(body.server, 160) || !/^[A-Z]{3}$/.test(String(body.currency ?? '')) ||
      !timestamp || ![MT5AccountMode.DEMO, MT5AccountMode.CONTEST, MT5AccountMode.REAL].includes(accountMode) ||
      typeof body.terminalConnected !== 'boolean' || !finite(body.balance) || !finite(body.equity) ||
      !finite(body.profit) || !finite(body.margin) || !finite(body.freeMargin) ||
      (body.marginLevel !== null && body.marginLevel !== undefined && !finite(body.marginLevel)) ||
      (leverage !== null && (!Number.isInteger(leverage) || Number(leverage) < 1 || Number(leverage) > 10000)) ||
      positions === null || deals === null || (historyOnly && (body.positions !== undefined || !deals.length))) {
    return NextResponse.json({ error: 'Monitoring payload is incomplete or contains invalid values' }, { status: 400 });
  }
  if (!isMonitoringFresh(timestamp)) {
    return NextResponse.json({ error: 'MT5 snapshot is stale or its timestamp is ahead of the local server clock' }, { status: 409 });
  }

  const account = await prisma.mT5Account.findUnique({
    where: { id: body.accountId as string },
    select: { id: true, login: true, server: true, currency: true, leverage: true, size: true, category: true, status: true, resetConfirmedAt: true, password: true },
  });
  if (!account) return NextResponse.json({ error: 'Account not found' }, { status: 404 });
  if (![AccountStatus.ASSIGNED, AccountStatus.AVAILABLE, AccountStatus.RESERVED, AccountStatus.PENDING_VERIFICATION].includes(account.status as AccountStatus)) {
    return NextResponse.json({ error: 'Account is not authorized for monitoring' }, { status: 409 });
  }
  if (historyOnly && ![AccountStatus.ASSIGNED, AccountStatus.AVAILABLE, AccountStatus.PENDING_VERIFICATION].includes(account.status as AccountStatus)) {
    return NextResponse.json({ error: 'Account is not queued for history recovery' }, { status: 409 });
  }
  if (account.resetConfirmedAt && (!account.password || timestamp < account.resetConfirmedAt)) {
    return NextResponse.json({ error: 'A new MT5 credential and report recorded after reset are required' }, { status: 409 });
  }

  const verificationFailure = getAccountVerificationFailure({
    account,
    login: String(body.login),
    server: String(body.server),
    currency: String(body.currency),
    leverage: leverage == null ? null : Number(leverage),
    balance: Number(body.balance),
    accountMode,
    terminalConnected: body.terminalConnected === true,
  });
  if (verificationFailure) {
    const outcome = await prisma.$transaction(async (tx) => {
      const current = await tx.mT5Account.findUnique({
        where: { id: account.id },
        select: { id: true, login: true, server: true, currency: true, leverage: true, size: true, category: true, status: true, monitoringStatus: true, verificationNote: true, updatedAt: true, resetConfirmedAt: true, password: true },
      });
      if (!current || ![AccountStatus.ASSIGNED, AccountStatus.AVAILABLE, AccountStatus.RESERVED, AccountStatus.PENDING_VERIFICATION].includes(current.status as AccountStatus)) {
        return { marked: false as const };
      }
      if (current.resetConfirmedAt && (!current.password || timestamp < current.resetConfirmedAt)) return { marked: false as const };
      const currentFailure = getAccountVerificationFailure({
        account: current,
        login: String(body.login),
        server: String(body.server),
        currency: String(body.currency),
        leverage: leverage == null ? null : Number(leverage),
        balance: Number(body.balance),
        accountMode,
        terminalConnected: body.terminalConnected === true,
      });
      if (!currentFailure) {
        return { marked: false as const };
      }
       const assigned = current.status === AccountStatus.ASSIGNED;
       if (assigned && current.monitoringStatus === MonitoringStatus.ERROR && current.verificationNote === currentFailure.note) {
         return { marked: true as const, note: currentFailure.note, emailIds: [] as string[] };
       }
       await tx.mT5Account.update({
         where: { id: current.id },
         data: assigned ? {
           monitoringStatus: MonitoringStatus.ERROR,
           verificationNote: currentFailure.note,
         } : {
           status: AccountStatus.UNHEALTHY,
           accountMode,
           monitoringStatus: MonitoringStatus.DISABLED,
           verificationNote: currentFailure.note,
         },
       });
       await tx.auditLog.create({
         data: {
           actorType: 'SERVICE',
           action: assigned ? 'RECORD_MT5_ACCOUNT_MONITORING_ERROR' : 'MARK_MT5_ACCOUNT_UNHEALTHY',
           resource: 'MT5Account',
           resourceId: current.id,
           details: { reason: currentFailure.note, reportedAgentId: String(body.agentId), previousStatus: current.status },
         },
       });
       const attemptKey = current.updatedAt instanceof Date ? current.updatedAt.toISOString() : String(current.updatedAt);
       const emailIds = await queueAdminMt5VerificationAlert(tx, {
         eventKey: `mt5-verification:${current.id}:${attemptKey}:${currentFailure.failure}`,
         login: current.login,
         size: current.size,
         category: current.category,
         failure: currentFailure.failure,
         assigned,
       });
      return { marked: true as const, note: currentFailure.note, emailIds };
    }, { isolationLevel: 'Serializable' });
    if (!outcome.marked) return NextResponse.json({ error: 'MT5 account state changed during verification; reload inventory and retry' }, { status: 409 });
    for (const emailId of outcome.emailIds) {
      try { await deliverEmailOutboxMessage(emailId); } catch { /* The outbox retries failed delivery. */ }
    }
    return NextResponse.json({ error: outcome.note, accountId: account.id }, { status: 409 });
  }

  if (account.status === AccountStatus.PENDING_VERIFICATION && body.verificationComplete !== true) {
    return NextResponse.json({ error: 'A complete MT5 desktop verification result is required' }, { status: 409 });
  }

  try {
    const ingestedAt = new Date();
    const result = await prisma.$transaction(async (tx) => {
      const current = await tx.mT5Account.findUnique({
        where: { id: account.id },
        select: { id: true, login: true, server: true, currency: true, leverage: true, size: true, status: true, monitoringStatus: true, resetConfirmedAt: true, password: true },
      });
      if (!current || ![AccountStatus.ASSIGNED, AccountStatus.AVAILABLE, AccountStatus.RESERVED, AccountStatus.PENDING_VERIFICATION].includes(current.status as AccountStatus)) {
        return { conflict: true as const };
      }
      const currentIdentityMatches = current.login === body.login && current.server === body.server;
      const currentConfigurationMatches = current.currency === body.currency;
      const currentInventoryStatus = isPreAllocationAccount(current.status);
      if (current.resetConfirmedAt && (!current.password || timestamp < current.resetConfirmedAt)) return { conflict: true as const };
      if (historyOnly && ![AccountStatus.ASSIGNED, AccountStatus.AVAILABLE, AccountStatus.PENDING_VERIFICATION].includes(current.status as AccountStatus)) {
        return { conflict: true as const };
      }
      const currentDeals = deals.filter((deal) => !current.resetConfirmedAt || deal.occurredAt >= current.resetConfirmedAt);
      const currentInitialBalanceMatches = !currentInventoryStatus || hasMatchingStartingBalance(body.balance, current.size as AccountSize);
      if (!currentIdentityMatches || !currentConfigurationMatches || !currentInitialBalanceMatches ||
          body.accountMode !== MT5AccountMode.DEMO || body.terminalConnected !== true ||
          (current.status === AccountStatus.PENDING_VERIFICATION && body.verificationComplete !== true)) {
        return { conflict: true as const };
      }

      const latestSnapshot = await tx.accountSnapshot.findFirst({
        where: { accountId: account.id },
        orderBy: { timestamp: 'desc' },
        select: { timestamp: true },
      });
      if (latestSnapshot && timestamp.getTime() < latestSnapshot.timestamp.getTime()) return { stale: true as const };

      if (historyOnly) {
        await upsertDeals(tx, account.id, currentDeals);
        return { historyOnly: true as const };
      }

      const snapshot = await tx.accountSnapshot.upsert({
        where: {
          accountId_agentId_timestamp: {
            accountId: account.id,
            agentId: String(body.agentId),
            timestamp,
          },
        },
        create: {
          timestamp,
          agentId: String(body.agentId),
          equity: String(body.equity),
          balance: String(body.balance),
          profit: String(body.profit),
          margin: String(body.margin),
          freeMargin: String(body.freeMargin),
          marginLevel: body.marginLevel == null ? null : String(body.marginLevel),
          currency: String(body.currency),
          leverage: leverage == null ? null : Number(leverage),
          terminalConnected: true,
          accountId: account.id,
        },
        update: {
          equity: String(body.equity),
          balance: String(body.balance),
          profit: String(body.profit),
          margin: String(body.margin),
          freeMargin: String(body.freeMargin),
          marginLevel: body.marginLevel == null ? null : String(body.marginLevel),
          currency: String(body.currency),
          leverage: leverage == null ? null : Number(leverage),
          terminalConnected: true,
        },
      });

      for (const position of positions) {
        await tx.mT5Position.upsert({
          where: { accountId_ticket: { accountId: account.id, ticket: position.ticket } },
          create: { accountId: account.id, ...position },
          update: { ...position, isOpen: true, closedAt: null, syncedAt: ingestedAt },
        });
      }
      const openTickets = positions.map((position) => position.ticket);
      await tx.mT5Position.updateMany({
        where: { accountId: account.id, isOpen: true, ...(openTickets.length ? { ticket: { notIn: openTickets } } : {}) },
        data: { isOpen: false, closedAt: timestamp, syncedAt: ingestedAt },
      });

      await upsertDeals(tx, account.id, currentDeals);

      const verified = current.status === AccountStatus.PENDING_VERIFICATION;
      const reverified = current.status === AccountStatus.AVAILABLE;
      await tx.mT5Account.update({
        where: { id: account.id },
        data: {
          lastHeartbeat: ingestedAt,
          monitoringStatus: currentInventoryStatus ? MonitoringStatus.DISABLED : MonitoringStatus.HEALTHY,
          accountMode: MT5AccountMode.DEMO,
          leverage: current.leverage ?? (leverage == null ? null : Number(leverage)),
          ...(verified ? {
            status: AccountStatus.AVAILABLE,
            lastVerifiedAt: ingestedAt,
            verificationNote: 'Verified by the local MT5 desktop agent.',
          } : reverified ? {
            lastVerifiedAt: ingestedAt,
            verificationNote: 'Idle stock health check passed in the local MT5 desktop agent.',
          } : current.monitoringStatus === MonitoringStatus.ERROR ? { verificationNote: null } : {}),
        },
      });
      if (verified || reverified) {
        await tx.auditLog.create({
          data: {
            actorType: 'SERVICE',
            action: verified ? 'VERIFY_MT5_DEMO_ACCOUNT' : 'REVERIFY_IDLE_MT5_STOCK',
            resource: 'MT5Account',
            resourceId: account.id,
            details: { agentId: String(body.agentId), result: 'VERIFIED', accountMode: MT5AccountMode.DEMO },
          },
        });
      }
      // A report must not advance the history cursor until its risk decision can commit.
      const riskResult = await processMonitoringRiskSnapshot(tx, account.id, {
        id: snapshot.id,
        timestamp: snapshot.timestamp,
        balance: Number(snapshot.balance),
        equity: Number(snapshot.equity),
        terminalConnected: snapshot.terminalConnected,
      });
      return { stale: false as const, snapshot, verified, riskResult, dealsProcessed: currentDeals.length };
    }, { isolationLevel: 'Serializable', maxWait: 10_000, timeout: 45_000 });

    if ('conflict' in result) return NextResponse.json({ error: 'MT5 account state changed during ingestion; reload inventory and retry' }, { status: 409 });
    if ('stale' in result && result.stale) return NextResponse.json({ error: 'Out-of-order MT5 snapshot rejected' }, { status: 409 });
    if ('historyOnly' in result) {
      return NextResponse.json({ historyOnly: true, dealsReceived: deals.length }, { status: 201 });
    }

    const { riskResult } = result;
    // Independent keepalives update this same row during long breach decisions.
    // Keep that shared row outside the transaction that commits the trader's evidence.
    const acknowledgedAt = new Date();
    try {
      await prisma.monitoringAgent.upsert({
        where: { agentId: String(body.agentId) },
        create: { agentId: String(body.agentId), version: 'local-agent', status: MonitoringStatus.HEALTHY,
          lastHeartbeat: acknowledgedAt, accountsMonitored: 1 },
        update: { lastHeartbeat: acknowledgedAt },
      });
    } catch {
      console.warn('[VORNIX] MT5 report saved. The next agent heartbeat will update service status.');
    }
    // The outbox worker delivers committed risk notices independently of the MT5 request.

    const cryptoOrdersFulfilled = result.verified ? await fulfillPaidCryptoOrdersForAccount(account.id) : 0;
    const allocation = result.verified && cryptoOrdersFulfilled === 0
      ? await allocateOldestPendingEvaluationForAccount(account.id)
      : null;
    const nextStageAllocation = riskResult.allocateNextAccount && riskResult.evaluationId
      ? await allocateAnyCompatibleAccountForEvaluation(riskResult.evaluationId)
      : null;
    const needsActivationCheck = riskResult.status === 'NO_ACTIVE_EVALUATION';
    const recoveredCryptoOrdersFulfilled = !result.verified && needsActivationCheck ? await fulfillPaidCryptoOrdersForAccount(account.id) : 0;
    const autoActivated = needsActivationCheck && await autoActivateReadyEvaluationForAccount(account.id);

    return NextResponse.json({
      accepted: true,
      verificationStatus: result.verified ? 'VERIFIED' : undefined,
      allocationStatus: allocation?.assigned || nextStageAllocation?.assigned ? 'ASSIGNED' : undefined,
      cryptoOrdersFulfilled: cryptoOrdersFulfilled + recoveredCryptoOrdersFulfilled,
      autoActivated,
      riskStatus: riskResult.status,
      snapshotId: result.snapshot.id,
      receivedAt: result.snapshot.receivedAt,
      openPositions: positions.length,
      dealsProcessed: result.dealsProcessed,
    }, { status: 201 });
  } catch (error) {
    const { prismaCode, errorName } = safeErrorDiagnostic(error);
    console.error('[VORNIX] MT5 report could not be saved', prismaCode ?? errorName);
    return NextResponse.json({ error: 'Could not persist this monitoring snapshot', code: prismaCode ?? 'REPORT_SAVE_FAILED' }, { status: 503 });
  }
}
