/**
 * VORNIX Admin Rewards API
 * List and update rewards
 * SECURITY: Requires SUPER_ADMIN or ADMIN role
 */

import { NextRequest, NextResponse } from 'next/server';
import { getPrisma, getUserIdFromSession, getUserRoleFromSession } from '@/lib/prisma';
import { UserRole, RewardStatus } from '@/types';
import { queueCustomerEmail, deliverEmailOutboxMessage } from '@/lib/email/outbox';
import { queueCustomerNotification } from '@/lib/notifications/queue';
import { NotificationType } from '@prisma/client';

export async function GET(request: NextRequest) {
  const userId = await getUserIdFromSession(request);

  if (!userId) {
    return NextResponse.json(
      { error: 'Authentication required' },
      { status: 401 }
    );
  }

  const userRole = await getUserRoleFromSession(request);
  if (!userRole || ![UserRole.SUPER_ADMIN, UserRole.ADMIN].includes(userRole as UserRole)) {
    return NextResponse.json(
      { error: 'Admin access required' },
      { status: 403 }
    );
  }

  const prisma = getPrisma();

  if (!prisma) return NextResponse.json({ error: 'Local database unavailable' }, { status: 503 });

  try {
    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status');

    if (status && !Object.values(RewardStatus).includes(status as RewardStatus)) {
      return NextResponse.json({ error: 'Invalid reward status' }, { status: 400 });
    }
    const where = status ? { status: status as RewardStatus } : undefined;

    const rewards = await prisma.reward.findMany({
      where,
      select: {
        id: true,
        amount: true,
        status: true,
        requestedAt: true,
        reviewedAt: true,
        paidAt: true,
        customerId: true,
        evaluationId: true,
        customer: { select: { id: true, name: true, email: true } },
      },
      orderBy: { requestedAt: 'desc' },
      take: 100,
    });

    return NextResponse.json({ rewards });
  } catch (error) {
    console.error('Admin rewards API error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const userId = await getUserIdFromSession(request);

  if (!userId) {
    return NextResponse.json(
      { error: 'Authentication required' },
      { status: 401 }
    );
  }

  const userRole = await getUserRoleFromSession(request);
  if (!userRole || ![UserRole.SUPER_ADMIN, UserRole.ADMIN].includes(userRole as UserRole)) {
    return NextResponse.json(
      { error: 'Admin access required' },
      { status: 403 }
    );
  }

  try {
    const { rewardId, status } = await request.json();

    if (typeof rewardId !== 'string' || !rewardId || ![RewardStatus.APPROVED, RewardStatus.REJECTED].includes(status as RewardStatus)) {
      return NextResponse.json(
        { error: 'A reward ID and review status (APPROVED or REJECTED) are required' },
        { status: 400 }
      );
    }

    const prisma = getPrisma();
    if (!prisma) return NextResponse.json({ error: 'Local database unavailable' }, { status: 503 });

    const result = await prisma.$transaction(async (tx) => {
      const current = await tx.reward.findUnique({ where: { id: rewardId }, select: { id: true, status: true } });
      if (!current) throw new Error('REWARD_NOT_FOUND');
      if (current.status !== RewardStatus.PENDING) throw new Error('REWARD_NOT_PENDING');
      const updated = await tx.reward.update({
        where: { id: rewardId },
        data: { status: status as RewardStatus, reviewedAt: new Date() },
        include: { customer: { select: { id: true, name: true, email: true } } },
      });
      await tx.auditLog.create({ data: {
        userId,
        actorType: 'ADMIN',
        action: status === RewardStatus.APPROVED ? 'APPROVE_REWARD_REQUEST' : 'REJECT_REWARD_REQUEST',
        resource: 'Reward',
        resourceId: updated.id,
        details: { status },
      } });
      const emailId = await queueCustomerEmail(tx, {
        to: updated.customer.email,
        name: updated.customer.name,
        eventKey: `reward:${updated.id}:${updated.status}`,
        subject: 'An update to your VORNIX reward request',
        title: status === RewardStatus.APPROVED ? 'Your reward request was approved' : 'Your reward request was reviewed',
        paragraphs: status === RewardStatus.APPROVED
          ? ['Your reward request has been approved after review.', 'This notice records the review outcome only. Any transfer is handled separately and is not represented as completed here.']
          : ['Your reward request was reviewed and declined.', 'Sign in to review your account records or contact the operations team if you need help.'],
      });
      await queueCustomerNotification(tx, {
        userId: updated.customerId,
        eventKey: `reward:${updated.id}:${updated.status}`,
        type: status === RewardStatus.APPROVED ? NotificationType.REWARD_APPROVED : NotificationType.REWARD_REJECTED,
        title: status === RewardStatus.APPROVED ? 'Reward request approved' : 'Reward request declined',
        content: status === RewardStatus.APPROVED
          ? 'Your reward request was approved after review. This is not confirmation of a transfer.'
          : 'Your reward request was reviewed and declined. Review the record or contact Support if you need help.',
      });
      return { reward: updated, emailId };
    });

    await deliverEmailOutboxMessage(result.emailId);
    return NextResponse.json({ reward: result.reward });
  } catch (error) {
    if (error instanceof Error && error.message === 'REWARD_NOT_FOUND') return NextResponse.json({ error: 'Reward request not found' }, { status: 404 });
    if (error instanceof Error && error.message === 'REWARD_NOT_PENDING') return NextResponse.json({ error: 'Only pending reward requests can be reviewed' }, { status: 409 });
    console.error('Admin rewards update error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
