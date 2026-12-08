import { NextRequest, NextResponse } from 'next/server';
import { getEvaluationById, activateEvaluation, assignAccountToEvaluation } from '@/lib/evaluations/activation';
import { getPrisma, getUserIdFromSession, getUserRoleFromSession } from '@/lib/prisma';
import { UserRole } from '@/types';

const adminRoles = [UserRole.SUPER_ADMIN, UserRole.ADMIN];
const isAdmin = (role: string | null) => Boolean(role && adminRoles.includes(role as UserRole));

export async function GET(request: NextRequest) {
  const userId = await getUserIdFromSession(request);
  if (!userId) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  const role = await getUserRoleFromSession(request);
  const evaluationId = request.nextUrl.searchParams.get('id');
  if (!evaluationId) return NextResponse.json({ error: 'Evaluation ID is required' }, { status: 400 });
  const evaluation = await getEvaluationById(evaluationId);
  if (!evaluation) return NextResponse.json({ error: getPrisma() ? 'Evaluation not found' : 'Local database unavailable' }, { status: getPrisma() ? 404 : 503 });
  if (evaluation.customerId !== userId && !isAdmin(role)) return NextResponse.json({ error: 'Access denied' }, { status: 403 });
  return NextResponse.json({ evaluation });
}

export async function POST(request: NextRequest) {
  const userId = await getUserIdFromSession(request);
  if (!userId) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  const role = await getUserRoleFromSession(request);
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON' }, { status: 400 });
  }

  if (body.evaluationId !== undefined || body.accountId !== undefined) {
    if (!isAdmin(role)) return NextResponse.json({ error: 'Administrator access required for account allocation' }, { status: 403 });
    if (typeof body.evaluationId !== 'string' || !body.evaluationId || typeof body.accountId !== 'string' || !body.accountId) {
      return NextResponse.json({ error: 'Evaluation and account IDs are required' }, { status: 400 });
    }
    const result = await assignAccountToEvaluation({ evaluationId: body.evaluationId, accountId: body.accountId, adminId: userId });
    if (!result.success) return NextResponse.json({ error: result.error }, { status: result.error?.includes('unavailable') ? 503 : 409 });
    return NextResponse.json({ evaluation: result.evaluation }, { status: 200 });
  }

  if (role !== UserRole.CUSTOMER) return NextResponse.json({ error: 'Customer access is required.' }, { status: 403 });
  return NextResponse.json({
    error: 'Unpaid evaluation requests are closed. Choose a published offer and continue through crypto checkout.',
    checkout: '/customer/checkout',
  }, { status: 410 });
}

export async function PATCH(request: NextRequest) {
  const userId = await getUserIdFromSession(request);
  if (!userId) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  const role = await getUserRoleFromSession(request);
  if (!isAdmin(role)) return NextResponse.json({ error: 'Administrator access required' }, { status: 403 });

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON' }, { status: 400 });
  }
  if (typeof body.evaluationId !== 'string' || !body.evaluationId || !['activate', 'suspend', 'complete'].includes(String(body.action))) {
    return NextResponse.json({ error: 'Provide a valid evaluation ID and action' }, { status: 400 });
  }
  const result = await activateEvaluation({
    evaluationId: body.evaluationId,
    action: body.action as 'activate' | 'suspend' | 'complete',
    adminId: userId,
    notes: typeof body.notes === 'string' ? body.notes.slice(0, 500) : undefined,
  });
  if (!result.success) return NextResponse.json({ error: result.error }, { status: result.error?.includes('unavailable') ? 503 : 409 });
  return NextResponse.json({ evaluation: result.evaluation });
}
