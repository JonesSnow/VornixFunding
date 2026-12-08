import type { Prisma } from '@prisma/client';

const cancellableStatuses = ['PENDING', 'ACTIVE', 'SUSPENDED'] as const;

export async function cancelDeletedCustomerEvaluations(
  tx: Prisma.TransactionClient,
  customerId: string,
  timestamp: Date,
  accountId?: string,
): Promise<{ evaluationIds: string[]; accountIds: string[] }> {
  const evaluations = await tx.evaluation.findMany({
    where: { customerId, status: { in: [...cancellableStatuses] }, ...(accountId ? { accountId } : {}) },
    select: { id: true, accountId: true },
  });
  const evaluationIds = evaluations.map((evaluation) => evaluation.id);
  const accountIds = [...new Set(evaluations.map((evaluation) => evaluation.accountId).filter((id): id is string => Boolean(id)))];
  if (!evaluationIds.length) return { evaluationIds, accountIds };

  const cancelled = await tx.evaluation.updateMany({
    where: { id: { in: evaluationIds }, status: { in: [...cancellableStatuses] } },
    data: { status: 'CANCELLED', completionDate: timestamp },
  });
  if (cancelled.count !== evaluationIds.length) throw new Error('EVALUATION_CHANGED');

  await tx.evaluationAllocation.updateMany({
    where: { evaluationId: { in: evaluationIds }, releasedAt: null },
    data: { releasedAt: timestamp },
  });
  if (accountIds.length) {
    await tx.mT5Account.updateMany({
      where: { id: { in: accountIds }, customerId, status: { not: 'RETIRED' } },
      data: {
        status: 'UNHEALTHY', monitoringStatus: 'DISABLED',
        verificationNote: 'The customer account was deleted. Reset the MT5 balance and review the saved password before re-verifying this account for reuse.',
      },
    });
  }
  return { evaluationIds, accountIds };
}
