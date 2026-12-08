/**
 * VORNIX Admin Dashboard API
 * Returns admin dashboard statistics
 * Returns database-backed administrator dashboard figures.
 * SECURITY: Extracts user ID from validated session and validates admin role
 */

import { NextRequest, NextResponse } from 'next/server';
import { getPrisma, getUserIdFromSession, getUserRoleFromSession } from '@/lib/prisma';
import { UserRole } from '@/types';

interface AdminStats {
  users: number;
  evaluations: number;
  activeEvaluations: number;
  passedEvaluations: number;
  failedEvaluations: number;
  pendingRewards: number;
  violations: number;
}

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
  if (!userRole || ![UserRole.SUPER_ADMIN, UserRole.ADMIN].includes(userRole as UserRole)) {
    return NextResponse.json(
      { error: 'Admin access required' },
      { status: 403 }
    );
  }

  const prisma = getPrisma();

  if (!prisma) return NextResponse.json({ error: 'Local database unavailable' }, { status: 503 });

  try {
    const [
      userCount,
      evaluationCount,
      activeEvaluations,
      passedEvaluations,
      failedEvaluations,
      pendingRewards,
      violationCount,
    ] = await Promise.all([
      prisma.user.count({ where: { role: 'CUSTOMER' } }),
      prisma.evaluation.count(),
      prisma.evaluation.count({ where: { status: 'ACTIVE' } }),
      prisma.evaluation.count({ where: { status: 'PASSED' } }),
      prisma.evaluation.count({ where: { status: 'FAILED' } }),
      prisma.reward.count({ where: { status: 'PENDING' } }),
      prisma.violation.count({ where: { resolved: false } }),
    ]);

    const stats: AdminStats = {
      users: userCount,
      evaluations: evaluationCount,
      activeEvaluations,
      passedEvaluations,
      failedEvaluations,
      pendingRewards,
      violations: violationCount,
    };

    return NextResponse.json({ stats });
  } catch (error) {
    console.error('Admin dashboard API error:', error);
    return NextResponse.json({ error: 'Could not load dashboard data' }, { status: 503 });
  }
}
