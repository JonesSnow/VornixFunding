import { NextRequest, NextResponse } from 'next/server';
import { getPrisma, getUserIdFromSession, getUserRoleFromSession } from '@/lib/prisma';
import { UserRole, ActorType } from '@/types';

export async function GET(request: NextRequest) {
  if (!await getUserIdFromSession(request)) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  const role = await getUserRoleFromSession(request);
  if (![UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.VIEWER].includes(role as UserRole)) return NextResponse.json({ error: 'Audit log access required' }, { status: 403 });
  const prisma = getPrisma();
  if (!prisma) return NextResponse.json({ error: 'Local database unavailable' }, { status: 503 });

  const actorType = request.nextUrl.searchParams.get('actorType');
  const action = request.nextUrl.searchParams.get('action');
  const requestedLimit = Number(request.nextUrl.searchParams.get('limit') ?? 100);
  const take = Number.isInteger(requestedLimit) ? Math.min(200, Math.max(1, requestedLimit)) : 100;
  if (actorType && !Object.values(ActorType).includes(actorType as ActorType)) return NextResponse.json({ error: 'Invalid actor type' }, { status: 400 });
  if (action && action.length > 100) return NextResponse.json({ error: 'Action filter is too long' }, { status: 400 });

  try {
    const logs = await prisma.auditLog.findMany({
      where: { ...(actorType ? { actorType: actorType as ActorType } : {}), ...(action ? { action: { contains: action, mode: 'insensitive' } } : {}) },
      include: { user: { select: { id: true, name: true, email: true } } },
      orderBy: { createdAt: 'desc' },
      take,
    });
    return NextResponse.json({ logs });
  } catch {
    return NextResponse.json({ error: 'Could not load audit logs' }, { status: 503 });
  }
}
