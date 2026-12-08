import { NotificationType, Prisma } from '@prisma/client';
import { getPrisma } from '@/lib/prisma';
import { deliverEmailOutboxMessage, queueCustomerEmail } from '@/lib/email/outbox';
import { queueCustomerNotification } from '@/lib/notifications/queue';
import { closeDemoAssignment } from '@/lib/monitoring/assignment-release';
import { issueFailureReturnOffer } from '@/lib/evaluations/return-offer';

const findingTypes = ['DAILY_LOSS', 'OVERALL_LOSS', 'PROHIBITED_TRADE', 'INACTIVITY', 'TAMPERING'] as const;
const severities = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;

export type ManualRuleFindingType = typeof findingTypes[number];
export type ManualRuleFindingSeverity = typeof severities[number];

export type RecordManualRuleFindingInput = {
  evaluationId: string;
  adminId: string;
  type: string;
  severity: string;
  reason: string;
  evidence: string;
};

export type ConfirmRuleViolationInput = {
  violationId: string;
  adminId: string;
  decisionNote: string;
};

function isPlainObject(value: Prisma.JsonValue): value is Prisma.JsonObject {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function hasSavedEvidence(value: Prisma.JsonValue | null): boolean {
  if (value === null) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  if (typeof value === 'number' || typeof value === 'boolean') return true;
  if (Array.isArray(value)) return value.some(hasSavedEvidence);
  return Object.entries(value).some(([key, nested]) => key.trim().length > 0 && nested !== undefined && hasSavedEvidence(nested));
}

export async function recordManualRuleFinding(input: RecordManualRuleFindingInput) {
  const prisma = getPrisma();
  if (!prisma) return { success: false as const, error: 'Local database unavailable' };
  if (!input.evaluationId || !input.adminId) return { success: false as const, error: 'Evaluation and administrator are required' };
  if (!findingTypes.includes(input.type as ManualRuleFindingType)) return { success: false as const, error: 'Select a supported rule finding' };
  if (!severities.includes(input.severity as ManualRuleFindingSeverity)) return { success: false as const, error: 'Select a valid severity' };
  const reason = input.reason.trim();
  const evidence = input.evidence.trim();
  if (reason.length < 10 || reason.length > 500) return { success: false as const, error: 'Enter a specific finding reason between 10 and 500 characters' };
  if (evidence.length < 10 || evidence.length > 2000) return { success: false as const, error: 'Enter supporting evidence between 10 and 2000 characters' };

  try {
    const violation = await prisma.$transaction(async (tx) => {
      const evaluation = await tx.evaluation.findUnique({
        where: { id: input.evaluationId },
        select: { id: true, status: true, accountId: true, customerId: true },
      });
      if (!evaluation) throw new Error('EVALUATION_NOT_FOUND');
      if (evaluation.status !== 'ACTIVE' || !evaluation.accountId) throw new Error('EVALUATION_NOT_ACTIVE');

      const recordedAt = new Date().toISOString();
      const created = await tx.violation.create({
        data: {
          evaluationId: evaluation.id,
          type: input.type as ManualRuleFindingType,
          severity: input.severity as ManualRuleFindingSeverity,
          resolved: false,
          reason,
          evidence: { source: 'ADMIN_REVIEW', summary: evidence, recordedAt },
        },
      });
      await tx.auditLog.create({
        data: {
          userId: input.adminId,
          actorType: 'ADMIN',
          action: 'RECORD_MANUAL_RULE_FINDING',
          resource: 'Violation',
          resourceId: created.id,
          details: { evaluationId: evaluation.id, type: created.type, severity: created.severity },
        },
      });
      await queueCustomerNotification(tx, {
        userId: evaluation.customerId,
        eventKey: `violation:${created.id}:recorded`,
        type: NotificationType.VIOLATION_DETECTED,
        title: 'Rule finding recorded for review',
        content: 'A rule finding was recorded for your evaluation. Your account has not been failed from this finding. Review your evaluation history and contact Support if you need help.',
      });
      return created;
    }, { isolationLevel: 'Serializable' });
    return { success: true as const, violation };
  } catch (error) {
    const code = error instanceof Error ? error.message : '';
    const messages: Record<string, string> = {
      EVALUATION_NOT_FOUND: 'Evaluation not found',
      EVALUATION_NOT_ACTIVE: 'A manual rule finding can only be recorded for an active, assigned evaluation',
    };
    return { success: false as const, error: messages[code] ?? 'Could not record the rule finding' };
  }
}

export async function confirmRuleViolationAndFailEvaluation(input: ConfirmRuleViolationInput) {
  const prisma = getPrisma();
  if (!prisma) return { success: false as const, error: 'Local database unavailable' };
  if (!input.violationId || !input.adminId) return { success: false as const, error: 'Violation and administrator are required' };
  const decisionNote = input.decisionNote.trim();
  if (decisionNote.length < 10 || decisionNote.length > 500) {
    return { success: false as const, error: 'Enter a decision note between 10 and 500 characters' };
  }

  try {
    const transaction = await prisma.$transaction(async (tx) => {
      const violation = await tx.violation.findUnique({
        where: { id: input.violationId },
        include: { evaluation: { include: { customer: { select: { name: true, email: true } } } } },
      });
      if (!violation) throw new Error('VIOLATION_NOT_FOUND');
      if (violation.resolved) throw new Error('VIOLATION_ALREADY_RESOLVED');
      if (!['HIGH', 'CRITICAL'].includes(violation.severity) || !hasSavedEvidence(violation.evidence)) {
        throw new Error('VIOLATION_NOT_CONFIRMABLE');
      }
      if (!['ACTIVE', 'SUSPENDED'].includes(violation.evaluation.status)) throw new Error('EVALUATION_NOT_REVIEWABLE');

      const now = new Date();
      const failed = await tx.evaluation.updateMany({
        where: { id: violation.evaluationId, status: { in: ['ACTIVE', 'SUSPENDED'] } },
        data: { status: 'FAILED', completionDate: now },
      });
      if (failed.count !== 1) throw new Error('EVALUATION_NOT_REVIEWABLE');
      const adminEmailIds = violation.evaluation.accountId ? await closeDemoAssignment(tx, {
        evaluationId: violation.evaluationId, accountId: violation.evaluation.accountId, timestamp: now, reason: 'BREACH',
      }) : [];

      const priorEvidence = isPlainObject(violation.evidence)
        ? violation.evidence
        : { recordedEvidence: violation.evidence };
      const evidence = {
        ...priorEvidence,
        adminReview: {
          decision: 'CONFIRMED_FAILURE',
          administratorId: input.adminId,
          decisionNote,
          decidedAt: now.toISOString(),
        },
      } as Prisma.InputJsonValue;
      const confirmed = await tx.violation.updateMany({
        where: { id: violation.id, resolved: false },
        data: { resolved: true, resolvedAt: now, resolvedBy: input.adminId, evidence },
      });
      if (confirmed.count !== 1) throw new Error('VIOLATION_ALREADY_RESOLVED');

      await tx.auditLog.create({
        data: {
          userId: input.adminId,
          actorType: 'ADMIN',
          action: 'CONFIRM_RULE_VIOLATION_AND_FAIL_EVALUATION',
          resource: 'Evaluation',
          resourceId: violation.evaluationId,
          details: { violationId: violation.id, type: violation.type, severity: violation.severity, decisionNote },
        },
      });
      const emailId = await queueCustomerEmail(tx, {
        to: violation.evaluation.customer.email,
        name: violation.evaluation.customer.name,
        eventKey: `evaluation:${violation.evaluationId}:status:FAILED`,
        subject: 'Your VORNIX evaluation result',
        title: 'Your evaluation did not pass',
        paragraphs: [
          `Reason: ${violation.reason}`,
          'Trading access for this evaluation has ended. Review the result in your dashboard or contact Support if you believe it is incorrect.',
        ],
      });
      await queueCustomerNotification(tx, {
        userId: violation.evaluation.customerId,
        eventKey: `evaluation:${violation.evaluationId}:status:FAILED`,
        type: NotificationType.EVALUATION_FAILED,
        title: 'Evaluation failed after review',
        content: `Evaluation did not pass. Reason: ${violation.reason}`,
      });
      adminEmailIds.push(...await issueFailureReturnOffer(tx, violation.evaluationId, now));
      return { evaluationId: violation.evaluationId, violationId: violation.id, emailId, adminEmailIds };
    }, { isolationLevel: 'Serializable' });

    let emailDelivery: 'sent' | 'pending' | 'skipped' = 'pending';
    try { emailDelivery = await deliverEmailOutboxMessage(transaction.emailId); } catch { /* The outbox retries committed messages. */ }
    for (const emailId of transaction.adminEmailIds) {
      try { await deliverEmailOutboxMessage(emailId); } catch { /* The outbox retries committed messages. */ }
    }
    return {
      success: true as const,
      evaluation: { id: transaction.evaluationId, status: 'FAILED' },
      violationId: transaction.violationId,
      emailDelivery,
    };
  } catch (error) {
    const code = error instanceof Error ? error.message : '';
    const messages: Record<string, string> = {
      VIOLATION_NOT_FOUND: 'Rule finding not found',
      VIOLATION_ALREADY_RESOLVED: 'This finding has already been reviewed',
      VIOLATION_NOT_CONFIRMABLE: 'Only a high-severity finding with saved evidence can fail an evaluation',
      EVALUATION_NOT_REVIEWABLE: 'Only an active or suspended evaluation can be failed after review',
    };
    return { success: false as const, error: messages[code] ?? 'Could not confirm the rule finding' };
  }
}
