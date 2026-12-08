import { randomInt } from 'node:crypto';
import { NotificationType, Prisma, type PrismaClient } from '@prisma/client';
import { queueCustomerEmail } from '@/lib/email/outbox';
import { queueCustomerNotification } from '@/lib/notifications/queue';

const OFFER_DAYS = 14;

type OfferReader = Pick<Prisma.TransactionClient, 'evaluation' | 'order'> | Pick<PrismaClient, 'evaluation' | 'order'>;

export function returnOfferAmount(baseAmount: Prisma.Decimal, percent: number): Prisma.Decimal {
  if (!Number.isInteger(percent) || percent < 20 || percent > 80 || !baseAmount.isFinite() || baseAmount.lte(0)) {
    throw new Error('Invalid evaluation return offer');
  }
  return baseAmount.mul(100 - percent).div(100).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

export async function getReturnOffer(writer: OfferReader, customerId: string, evaluationId: string, productId: string, now = new Date()) {
  const source = await writer.evaluation.findFirst({
    where: { id: evaluationId, customerId, productId, status: 'FAILED' },
    select: {
      id: true, returnOfferPercent: true, returnOfferBaseAmount: true, returnOfferExpiresAt: true,
      product: { select: { isPublished: true, category: true } },
    },
  });
  if (!source || !source.product.isPublished || source.product.category === 'DIRECT_FUNDED' ||
      source.returnOfferPercent === null || !source.returnOfferBaseAmount ||
      !source.returnOfferExpiresAt || source.returnOfferExpiresAt <= now) return null;
  const alreadyOrdered = await writer.order.findFirst({
    where: { resetOfEvaluationId: evaluationId, status: { in: ['PENDING', 'PAID', 'FULFILLED'] } },
    select: { id: true, status: true, evaluation: { select: { id: true } } },
  });
  const amount = returnOfferAmount(source.returnOfferBaseAmount, source.returnOfferPercent);
  return {
    evaluationId: source.id,
    percent: source.returnOfferPercent,
    baseAmount: source.returnOfferBaseAmount,
    amount,
    expiresAt: source.returnOfferExpiresAt,
    existingOrder: alreadyOrdered,
  };
}

export async function issueFailureReturnOffer(tx: Prisma.TransactionClient, evaluationId: string, now = new Date()): Promise<string[]> {
  const evaluation = await tx.evaluation.findUnique({
    where: { id: evaluationId },
    select: {
      id: true, status: true, phase: true, returnOfferPercent: true,
      customerId: true, customer: { select: { name: true, email: true } },
      product: { select: { id: true, name: true, category: true, isPublished: true } },
      order: { select: {
        status: true, amount: true,
        discountRedemption: { select: { baseAmount: true } },
        resetSource: { select: { returnOfferBaseAmount: true } },
      } },
      violations: { orderBy: { detectedAt: 'desc' }, take: 1, select: { type: true, reason: true } },
    },
  });
  if (!evaluation || evaluation.status !== 'FAILED' ||
      evaluation.returnOfferPercent !== null || evaluation.product.category === 'DIRECT_FUNDED' ||
      !evaluation.product.isPublished || evaluation.order?.status !== 'FULFILLED') return [];

  const baseAmount = evaluation.order.resetSource?.returnOfferBaseAmount
    ?? evaluation.order.discountRedemption?.baseAmount
    ?? evaluation.order.amount;
  const percent = randomInt(20, 81);
  const amount = returnOfferAmount(baseAmount, percent);
  if (amount.lte('0.01')) return [];
  const expiresAt = new Date(now.getTime() + OFFER_DAYS * 24 * 60 * 60 * 1000);
  const saved = await tx.evaluation.updateMany({
    where: { id: evaluationId, status: 'FAILED', returnOfferPercent: null },
    data: { returnOfferPercent: percent, returnOfferBaseAmount: baseAmount, returnOfferExpiresAt: expiresAt },
  });
  if (saved.count !== 1) return [];

  const price = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(amount));
  const finding = evaluation.violations[0];
  const siteUrl = process.env.NEXTAUTH_URL?.replace(/\/$/, '');
  const activityUrl = siteUrl && /^https?:\/\//i.test(siteUrl) ? `${siteUrl}/customer/evaluations/${encodeURIComponent(evaluationId)}` : null;
  const emailIds = [await queueCustomerEmail(tx, {
    to: evaluation.customer.email,
    name: evaluation.customer.name,
    eventKey: `evaluation:${evaluationId}:return-offer`,
    subject: `Your VORNIX return offer for ${evaluation.product.name}`,
    title: 'A fresh attempt is available',
    paragraphs: [
      `Your previous ${evaluation.product.name} evaluation remains in your history, including the rule finding and recorded activity. Review it before choosing another attempt.`,
      finding ? `Recorded finding: ${finding.type.replaceAll('_', ' ').toLowerCase()} — ${finding.reason}` : 'Open your evaluation history to review the recorded reason and activity.',
      `A fresh ${evaluation.product.name} attempt is available for ${price} (${percent}% off your original programme fee). This personal offer expires ${expiresAt.toISOString().slice(0, 10)} UTC.`,
      'Sign in to VORNIX, open Evaluations, and select your failed evaluation to review the recorded result and start a new checkout. A new verified trading account is assigned after payment confirmation; your prior account and result are not reset.',
      'This is optional. Contact Support if you believe the failure record needs review.',
    ],
    ...(activityUrl ? { action: { label: 'Review your evaluation and offer', url: activityUrl } } : {}),
  })];
  await queueCustomerNotification(tx, {
    userId: evaluation.customerId,
    eventKey: `evaluation:${evaluationId}:return-offer`,
    type: NotificationType.SYSTEM_ANNOUNCEMENT,
    title: `${percent}% return offer available`,
    content: `A fresh ${evaluation.product.name} attempt is available for ${price} until ${expiresAt.toISOString().slice(0, 10)} UTC. Review your failed evaluation before checkout.`,
  });
  const administrators = await tx.user.findMany({
    where: { role: { in: ['SUPER_ADMIN', 'ADMIN'] }, emailVerified: { not: null } },
    select: { id: true, email: true, name: true },
  });
  for (const admin of administrators) {
    await queueCustomerNotification(tx, {
      userId: admin.id,
      eventKey: `evaluation:${evaluationId}:return-offer:admin:${admin.id}`,
      type: NotificationType.SYSTEM_ANNOUNCEMENT,
      title: 'Return offer issued automatically',
      content: `${evaluation.product.name}: ${percent}% off (${price}) for a failed evaluation. Offer expires ${expiresAt.toISOString().slice(0, 10)} UTC.`,
    });
    emailIds.push(await queueCustomerEmail(tx, {
      to: admin.email,
      name: admin.name,
      eventKey: `evaluation:${evaluationId}:return-offer:admin:${admin.id}`,
      subject: 'VORNIX automatic return offer issued',
      title: 'A return offer was issued',
      paragraphs: [
        `${evaluation.product.name} failed evaluation ${evaluationId} received a ${percent}% personal return offer at ${price}.`,
        `Trader: ${evaluation.customer.email}. The offer expires ${expiresAt.toISOString().slice(0, 10)} UTC.`,
        'This was issued automatically. The original evaluation and rule evidence remain available in the admin panel.',
      ],
    }));
  }
  await tx.auditLog.create({ data: {
    actorType: 'SERVICE', action: 'ISSUE_FAILED_EVALUATION_RETURN_OFFER', resource: 'Evaluation', resourceId: evaluationId,
    details: { percent, baseAmount: baseAmount.toString(), amount: amount.toString(), expiresAt: expiresAt.toISOString() },
  } });
  return emailIds;
}
