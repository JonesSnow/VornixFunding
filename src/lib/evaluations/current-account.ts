import type { Prisma } from '@prisma/client';

// Evaluation.accountId can remain populated after the trader's assignment ends.
export const currentAccountSelection = {
  allocations: {
    where: { releasedAt: null }, orderBy: { assignedAt: 'desc' }, take: 1,
    select: { accountId: true, assignedAt: true },
  },
  account: { select: {
    id: true, customerId: true, assignedAt: true, status: true, server: true,
    currency: true, monitoringStatus: true, lastHeartbeat: true,
    accountSnapshots: {
      orderBy: [{ timestamp: 'desc' }, { id: 'desc' }], take: 1,
      select: {
        id: true, timestamp: true, balance: true, equity: true, profit: true,
        freeMargin: true, currency: true, terminalConnected: true,
      },
    },
  } },
} satisfies Prisma.EvaluationInclude;

type AccountRecord = Prisma.EvaluationGetPayload<{ include: typeof currentAccountSelection }>;

export function currentEvaluationAccount(record: Pick<AccountRecord, 'account' | 'allocations'>, customerId: string) {
  const { account, allocations } = record;
  const allocation = allocations[0];
  if (!account?.assignedAt || account.customerId !== customerId || allocation?.accountId !== account.id) {
    return { account: null, snapshot: null };
  }
  const latest = account.accountSnapshots[0];
  const snapshot = latest && latest.timestamp >= allocation.assignedAt && latest.timestamp >= account.assignedAt
    ? latest : null;
  return { account, snapshot };
}
