import { Prisma, type PrismaClient } from '@prisma/client';
import { NON_TRADING_MT5_DEAL_TYPES } from '@/lib/monitoring/deal-classification';

// Standalone MT5 commissions belong in the recorded trading result too.
const excludedDealTypes = NON_TRADING_MT5_DEAL_TYPES.filter((type) =>
  !['7', '8', '9', '10', '11'].includes(type) && !type.startsWith('COMMISSION'),
);

export function getCustomerEvaluationActivity(prisma: PrismaClient, customerId: string, evaluationId: string, allocationId?: string) {
  return prisma.$transaction(async (tx) => {
    const evaluation = await tx.evaluation.findFirst({
      where: { id: evaluationId, customerId },
      select: {
        id: true, status: true, phase: true, currentStage: true, accountId: true, startingBalance: true,
        qualifyingDays: true, createdAt: true, startDate: true, completionDate: true,
        product: { select: { id: true, name: true, currency: true, stages: { select: { stage: true, name: true, target: true, tradingDays: true } } } },
        allocations: { orderBy: [{ assignedAt: 'asc' }, { id: 'asc' }], select: {
          id: true, accountId: true, phase: true, stage: true, assignedAt: true, releasedAt: true,
          account: { select: { login: true, customerId: true, monitoringStatus: true } },
        } },
        violations: { orderBy: { detectedAt: 'desc' }, take: 25, select: { id: true, type: true, severity: true, detectedAt: true, resolved: true } },
      },
    });
    if (!evaluation) return null;
    const allocation = allocationId ? evaluation.allocations.find((record) => record.id === allocationId) : evaluation.allocations.at(-1);
    const current = Boolean(allocation && !allocation.releasedAt && allocation.accountId === evaluation.accountId && allocation.account.customerId === customerId);
    const empty = { evaluation, allocation, current, snapshot: null, positions: [], deals: [], realized: null, risk: null };
    if (!allocation || (!allocation.releasedAt && !current)) return empty;

    const snapshot = await tx.accountSnapshot.findFirst({
      where: { accountId: allocation.accountId, timestamp: { gte: allocation.assignedAt, ...(allocation.releasedAt ? { lte: allocation.releasedAt } : {}) } },
      orderBy: [{ timestamp: 'desc' }, { id: 'desc' }],
      select: { id: true, timestamp: true, balance: true, equity: true, profit: true, currency: true, terminalConnected: true },
    });
    if (!snapshot) return empty;

    const dealFilter: Prisma.MT5DealWhereInput = {
      accountId: allocation.accountId,
      occurredAt: { gte: allocation.assignedAt, lte: snapshot.timestamp },
      type: { notIn: excludedDealTypes },
    };
    const [positions, deals, totals, risk] = await Promise.all([
      current ? tx.mT5Position.findMany({
        where: { accountId: allocation.accountId, isOpen: true, openedAt: { gte: allocation.assignedAt, lte: snapshot.timestamp } },
        orderBy: [{ openedAt: 'desc' }, { id: 'desc' }], take: 25,
        select: { id: true, symbol: true, side: true, volume: true, openPrice: true, stopLoss: true, profit: true, swap: true },
      }) : [],
      tx.mT5Deal.findMany({
        where: dealFilter, orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }], take: 25,
        select: { id: true, symbol: true, entry: true, type: true, volume: true, profit: true, commission: true, swap: true, occurredAt: true },
      }),
      tx.mT5Deal.aggregate({ where: dealFilter, _sum: { profit: true, commission: true, swap: true } }),
      tx.riskCalculation.findUnique({ where: { evaluationId_snapshotId: { evaluationId, snapshotId: snapshot.id } }, select: { result: true, status: true, snapshotId: true, rulebookVersion: true, calculatedAt: true } }),
    ]);
    const { profit, commission, swap } = totals._sum;
    const realized = new Prisma.Decimal(profit ?? 0).plus(commission ?? 0).plus(swap ?? 0);
    return { evaluation, allocation, current, snapshot, positions, deals, realized, risk };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}
