/**
 * VORNIX Admin Violations API
 * List and update violations
 * SECURITY: Requires SUPER_ADMIN or ADMIN role
 */

import { NextRequest, NextResponse } from 'next/server';
import { getPrisma, getUserIdFromSession, getUserRoleFromSession } from '@/lib/prisma';
import { UserRole } from '@/types';
import { confirmRuleViolationAndFailEvaluation, recordManualRuleFinding } from '@/lib/evaluations/manual-review';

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
    const resolved = searchParams.get('resolved');

    const where: { resolved?: boolean } = {};
    if (resolved !== null) {
      if (resolved !== 'true' && resolved !== 'false') return NextResponse.json({ error: 'resolved must be true or false' }, { status: 400 });
      where.resolved = resolved === 'true';
    }

    const violations = await prisma.violation.findMany({
      where,
      select: {
        id: true,
        type: true,
        severity: true,
        detectedAt: true,
        resolved: true,
        resolvedAt: true,
        reason: true,
        evidence: true,
        evaluationId: true,
        evaluation: { select: { id: true, status: true, customer: { select: { name: true, email: true } }, product: { select: { name: true } } } },
      },
      orderBy: { detectedAt: 'desc' },
      take: 100,
    });

    return NextResponse.json({ violations });
  } catch (error) {
    console.error('Admin violations API error:', error);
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

  let body: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid body');
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Request body must be a JSON object' }, { status: 400 });
  }

  if (body.action === 'record') {
    const result = await recordManualRuleFinding({
      evaluationId: typeof body.evaluationId === 'string' ? body.evaluationId : '',
      adminId: userId,
      type: typeof body.type === 'string' ? body.type : '',
      severity: typeof body.severity === 'string' ? body.severity : '',
      reason: typeof body.reason === 'string' ? body.reason : '',
      evidence: typeof body.evidence === 'string' ? body.evidence : '',
    });
    if (!result.success) {
      const status = result.error === 'Local database unavailable' ? 503 : result.error === 'Evaluation not found' ? 404 : 400;
      return NextResponse.json({ error: result.error }, { status });
    }
    return NextResponse.json({ violation: result.violation }, { status: 201 });
  }

  if (body.action === 'confirm_failure') {
    const result = await confirmRuleViolationAndFailEvaluation({
      violationId: typeof body.violationId === 'string' ? body.violationId : '',
      adminId: userId,
      decisionNote: typeof body.decisionNote === 'string' ? body.decisionNote : '',
    });
    if (!result.success) {
      const status = result.error === 'Local database unavailable' ? 503 : result.error === 'Rule finding not found' ? 404 : 409;
      return NextResponse.json({ error: result.error }, { status });
    }
    return NextResponse.json({ evaluation: result.evaluation, violationId: result.violationId, emailDelivery: result.emailDelivery });
  }

  const violationId = body.violationId;
  const resolved = body.resolved;
  if (typeof violationId !== 'string' || !violationId || typeof resolved !== 'boolean') {
    return NextResponse.json({ error: 'Choose a supported action and provide its required fields' }, { status: 400 });
  }

  const prisma = getPrisma();
  if (!prisma) return NextResponse.json({ error: 'Local database unavailable' }, { status: 503 });

  try {
    const violation = await prisma.$transaction(async (tx) => {
      const updated = await tx.violation.update({
        where: { id: violationId },
        data: { resolved, resolvedAt: resolved ? new Date() : null, resolvedBy: resolved ? userId : null },
      });
      await tx.auditLog.create({ data: {
        userId,
        actorType: 'ADMIN',
        action: resolved ? 'RESOLVE_VIOLATION' : 'REOPEN_VIOLATION',
        resource: 'Violation',
        resourceId: updated.id,
        details: { resolved },
      } });
      return updated;
    });

    return NextResponse.json({ violation });
  } catch (error) {
    console.error('Admin violations update error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
