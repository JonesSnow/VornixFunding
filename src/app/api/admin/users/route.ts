/**
 * VORNIX Admin Users API
 * List, create, update, and delete users
 * SECURITY: Requires SUPER_ADMIN or ADMIN role
 */

import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { getPrisma, getUserIdFromSession, getUserRoleFromSession } from '@/lib/prisma';
import { UserRole } from '@/types';
import { cancelDeletedCustomerEvaluations } from '@/lib/evaluations/cancellation';

export async function GET(request: NextRequest) {
  // SECURITY: Extract user ID from validated JWT session
  const userId = await getUserIdFromSession(request);

  if (!userId) {
    return NextResponse.json(
      { error: 'Authentication required' },
      { status: 401 }
    );
  }

  // SECURITY: Validate admin role
  const userRole = await getUserRoleFromSession(request);
  if (userRole !== UserRole.SUPER_ADMIN && userRole !== UserRole.ADMIN) {
    return NextResponse.json(
      { error: 'Admin access required' },
      { status: 403 }
    );
  }

  const prisma = getPrisma();

  if (!prisma) return NextResponse.json({ error: 'Local database unavailable' }, { status: 503 });

  try {
    const users = await prisma.user.findMany({
      where: { email: { not: { endsWith: '@privacy.invalid' } } },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { evaluations: true, orders: true, rewards: true, auditLogs: true, supportTickets: true, notifications: true, accounts: true, discountRedemptions: true, authoredAnnouncements: true } },
        evaluations: {
          where: { status: { in: ['ACTIVE', 'PENDING', 'SUSPENDED'] } },
          orderBy: { updatedAt: 'desc' },
          take: 1,
          select: {
            id: true, status: true, currentStage: true, phase: true, qualifyingDays: true,
            startingBalance: true, currentBalance: true,
            product: { select: { name: true, size: true, stages: { select: { stage: true, name: true, target: true, tradingDays: true } } } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json({ users: users.map(({ _count, evaluations, ...user }) => {
      const evaluation = evaluations[0];
      const stage = evaluation?.product.stages.find((item) => item.stage === evaluation.currentStage);
      const targetAmount = evaluation && stage ? Number(evaluation.startingBalance) * Number(stage.target) / 100 : 0;
      const profit = evaluation ? Number(evaluation.currentBalance) - Number(evaluation.startingBalance) : 0;
      const targetProgress = targetAmount > 0 ? Math.max(0, Math.min(100, profit / targetAmount * 100)) : null;
      return {
        ...user,
        linkedRecordCount: Object.values(_count).reduce((total, count) => total + count, 0),
        currentEvaluation: evaluation ? {
          id: evaluation.id, status: evaluation.status, phase: evaluation.phase,
          name: evaluation.product.name, size: evaluation.product.size,
          stageName: stage?.name ?? (evaluation.phase === 'FUNDED' ? 'Direct-funded' : `Stage ${evaluation.currentStage}`),
          qualifyingDays: evaluation.qualifyingDays, requiredDays: stage?.tradingDays ?? null,
          targetProgress,
        } : null,
      };
    }), canManageRoles: userRole === UserRole.SUPER_ADMIN, canDeleteUsers: [UserRole.SUPER_ADMIN, UserRole.ADMIN].includes(userRole) });
  } catch (error) {
    console.error('Admin users API error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  const userId = await getUserIdFromSession(request);

  if (!userId) {
    return NextResponse.json(
      { error: 'Authentication required' },
      { status: 401 }
    );
  }

  const userRole = await getUserRoleFromSession(request);
  if (userRole !== UserRole.SUPER_ADMIN) {
    return NextResponse.json(
      { error: 'Admin access required' },
      { status: 403 }
    );
  }

  try {
    const { id, name, role } = await request.json();

    if (!id) {
      return NextResponse.json(
        { error: 'User ID required' },
        { status: 400 }
      );
    }

    if (name !== undefined && name !== null && (typeof name !== 'string' || name.length > 100)) {
      return NextResponse.json({ error: 'Name must be at most 100 characters' }, { status: 400 });
    }
    if (role !== undefined && !Object.values(UserRole).includes(role as UserRole)) {
      return NextResponse.json({ error: 'Invalid role' }, { status: 400 });
    }
    if (id === userId && role !== undefined && role !== UserRole.SUPER_ADMIN) return NextResponse.json({ error: 'You cannot remove your own super administrator access' }, { status: 409 });
    const prisma = getPrisma();
    if (!prisma) return NextResponse.json({ error: 'Local database unavailable' }, { status: 503 });

    const updatedUser = await prisma.$transaction(async (tx) => {
      const prior = await tx.user.findUnique({ where: { id }, select: { role: true } });
      if (!prior) throw new Error('USER_NOT_FOUND');
      const updated = await tx.user.update({
        where: { id },
        data: { ...(name !== undefined ? { name } : {}), ...(role !== undefined ? { role: role as UserRole } : {}) },
        select: { id: true, email: true, name: true, role: true, createdAt: true, updatedAt: true },
      });
      await tx.auditLog.create({ data: { userId, actorType: 'ADMIN', action: 'UPDATE_USER', resource: 'User', resourceId: id, details: { previousRole: prior.role, newRole: updated.role } } });
      return updated;
    });

    return NextResponse.json({ user: updatedUser });
  } catch (error) {
    if (error instanceof Error && error.message === 'USER_NOT_FOUND') return NextResponse.json({ error: 'User not found' }, { status: 404 });
    console.error('Admin users update error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const userId = await getUserIdFromSession(request);

  if (!userId) {
    return NextResponse.json(
      { error: 'Authentication required' },
      { status: 401 }
    );
  }

  const userRole = await getUserRoleFromSession(request);
  if (userRole !== UserRole.SUPER_ADMIN && userRole !== UserRole.ADMIN) {
    return NextResponse.json(
      { error: 'Admin access required' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json(
        { error: 'User ID required' },
        { status: 400 }
      );
    }

    if (id === userId) return NextResponse.json({ error: 'You cannot delete your own account' }, { status: 409 });
    const prisma = getPrisma();
    if (!prisma) return NextResponse.json({ error: 'Local database unavailable' }, { status: 503 });

    await prisma.$transaction(async (tx) => {
      const target = await tx.user.findUnique({ where: { id }, select: { id: true, email: true, role: true } });
      if (!target) throw new Error('USER_NOT_FOUND');
      if (userRole !== UserRole.SUPER_ADMIN && target.role !== UserRole.CUSTOMER) throw new Error('STAFF_DELETE_FORBIDDEN');
      const passedEvaluation = await tx.evaluation.findFirst({ where: { customerId: id, status: 'PASSED' }, select: { id: true } });
      if (passedEvaluation) throw new Error('PASSED_EVALUATION_REVIEW_REQUIRED');
      const cancellation = await cancelDeletedCustomerEvaluations(tx, id, new Date());

      // Keep orders, evaluations, payments, support and audit history linked to a
      // non-identifying user row. Revoke every sign-in route before anonymizing.
      await tx.session.deleteMany({ where: { userId: id } });
      await tx.account.deleteMany({ where: { userId: id } });
      await tx.emailOtp.deleteMany({ where: { OR: [{ userId: id }, { email: target.email }] } });
      await tx.notification.deleteMany({ where: { userId: id } });
      await tx.telegramInvite.deleteMany({ where: { ownerId: id } });
      await tx.emailOutbox.deleteMany({ where: { recipientEmail: target.email } });
      await tx.user.updateMany({ where: { referredById: id }, data: { referredById: null } });

      const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) || 'account';
      await tx.user.update({ where: { id }, data: {
        email: `deleted+${safeId}@privacy.invalid`, name: null, image: null,
        emailVerified: null, password: null, referralCode: null, referredById: null,
      } });
      await tx.auditLog.create({ data: {
        userId, actorType: 'ADMIN', action: 'DELETE_USER', resource: 'User', resourceId: id,
        details: { anonymized: true, retainedBusinessHistory: true, cancelledEvaluationIds: cancellation.evaluationIds, resetAccountIds: cancellation.accountIds },
      } });
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2003') {
        return NextResponse.json(
          { error: 'A linked record prevents this user from being anonymized. No account details were removed; review the linked record and try again.' },
          { status: 409 }
        );
      }
      if (error.code === 'P2025') {
        return NextResponse.json({ error: 'User not found' }, { status: 404 });
      }
    }
    if (error instanceof Error && error.message === 'USER_NOT_FOUND') return NextResponse.json({ error: 'User not found' }, { status: 404 });
    if (error instanceof Error && error.message === 'STAFF_DELETE_FORBIDDEN') return NextResponse.json({ error: 'Only a super administrator may remove staff accounts' }, { status: 403 });
    if (error instanceof Error && error.message === 'PASSED_EVALUATION_REVIEW_REQUIRED') return NextResponse.json({ error: 'Review this customer’s passed evaluation and reward obligations before removing access' }, { status: 409 });
    console.error('Admin users delete error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
