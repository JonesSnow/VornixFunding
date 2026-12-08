import { AccountStatus, MonitoringStatus, type Prisma } from '@prisma/client';
import { queueCustomerEmail } from '@/lib/email/outbox';

export async function closeDemoAssignment(tx: Prisma.TransactionClient, input: {
  evaluationId: string;
  accountId: string;
  timestamp: Date;
  reason: 'BREACH' | 'STAGE_COMPLETE' | 'ADMIN_SUSPENSION';
}): Promise<string[]> {
  await tx.evaluationAllocation.updateMany({
    where: { accountId: input.accountId, evaluationId: input.evaluationId, releasedAt: null },
    data: { releasedAt: input.timestamp },
  });
  const account = await tx.mT5Account.updateMany({
    where: { id: input.accountId, status: { in: [AccountStatus.ASSIGNED, AccountStatus.SUSPENDED, AccountStatus.UNHEALTHY] } },
    data: {
      status: input.reason === 'BREACH' || input.reason === 'ADMIN_SUSPENSION' ? AccountStatus.UNHEALTHY : AccountStatus.SUSPENDED,
      monitoringStatus: MonitoringStatus.DISABLED,
    },
  });
  if (account.count !== 1) return [];

  const administrators = await tx.user.findMany({
    where: { role: { in: ['ADMIN', 'SUPER_ADMIN'] }, emailVerified: { not: null } },
    select: { id: true, email: true, name: true },
  });
  const emailIds: string[] = [];
  const breach = input.reason === 'BREACH';
  const resetNeeded = input.reason !== 'STAGE_COMPLETE';
  if (administrators.length) await tx.notification.createMany({ data: administrators.map((administrator) => ({
    userId: administrator.id,
    eventKey: `evaluation:${input.evaluationId}:release:${input.accountId}:${input.reason}:${administrator.id}:notification`,
    type: 'SYSTEM_ANNOUNCEMENT' as const,
    title: breach ? 'Failed account needs reset' : input.reason === 'ADMIN_SUSPENSION' ? 'Stopped account needs reset' : 'Completed account needs reset',
    content: `Account ${input.accountId} is no longer monitored. Reset its balance and reassign it after the MT5 login check.`,
  })), skipDuplicates: true });
  for (const administrator of administrators) {
    emailIds.push(await queueCustomerEmail(tx, {
      to: administrator.email,
      name: administrator.name,
      eventKey: `evaluation:${input.evaluationId}:release:${input.accountId}:${input.reason}:${administrator.id}`,
      subject: breach ? 'VORNIX risk breach: reset MT5 account' : input.reason === 'ADMIN_SUSPENSION' ? 'VORNIX account stopped: reset required' : 'VORNIX stage complete: reset MT5 demo account',
      title: 'MT5 demo account needs an administrator reset',
      paragraphs: [
        breach ? 'A recorded rule breach closed the MT5 assignment.' : input.reason === 'ADMIN_SUSPENSION' ? 'An administrator stopped this evaluation and its MT5 monitoring.' : 'A trader completed this stage and the prior MT5 assignment has ended.',
        `Evaluation reference: ${input.evaluationId}. Open Admin → Evaluations or Admin → Accounts to review the assignment.`,
        resetNeeded ? `${breach ? 'A verified rule breach failed the evaluation.' : 'An administrator paused the evaluation for review.'} Monitoring has stopped. Review the evaluation before attempting account reuse. After a final decision, reset its balance in MT5, update the saved password if it changed, and use Reassign & verify; the account returns to stock only after login and balance checks pass.` : 'Monitoring has stopped. Reset the account before using it for another trader.',
      ],
    }));
  }
  return emailIds;
}
