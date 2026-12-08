import { NextRequest, NextResponse } from 'next/server';
import { getPrisma, getUserIdFromSession, getUserRoleFromSession } from '@/lib/prisma';
import { UserRole } from '@/types';

async function customerAccess(request: NextRequest) {
  const userId = await getUserIdFromSession(request);
  if (!userId) return { response: NextResponse.json({ error: 'Authentication required' }, { status: 401 }) };
  if (await getUserRoleFromSession(request) !== UserRole.CUSTOMER) return { response: NextResponse.json({ error: 'Customer account access required' }, { status: 403 }) };
  const prisma = getPrisma();
  if (!prisma) return { response: NextResponse.json({ error: 'Local database unavailable' }, { status: 503 }) };
  return { userId, prisma };
}

export async function GET(request: NextRequest) {
  const access = await customerAccess(request);
  if (access.response) return access.response;
  try {
    const notifications = await access.prisma.notification.findMany({
      where: { userId: access.userId },
      select: { id: true, type: true, title: true, content: true, read: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return NextResponse.json({ notifications });
  } catch {
    return NextResponse.json({ error: 'Could not load notifications' }, { status: 503 });
  }
}

export async function PATCH(request: NextRequest) {
  const access = await customerAccess(request);
  if (access.response) return access.response;
  let body: { notificationId?: unknown; markAllRead?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Request body must be valid JSON' }, { status: 400 }); }
  if (body.markAllRead === true) {
    try {
      const result = await access.prisma.notification.updateMany({ where: { userId: access.userId, read: false }, data: { read: true } });
      return NextResponse.json({ updated: result.count });
    } catch { return NextResponse.json({ error: 'Could not update notifications' }, { status: 503 }); }
  }
  if (typeof body.notificationId !== 'string' || !body.notificationId) return NextResponse.json({ error: 'A notification ID or markAllRead flag is required' }, { status: 400 });
  try {
    const result = await access.prisma.notification.updateMany({ where: { id: body.notificationId, userId: access.userId }, data: { read: true } });
    if (!result.count) return NextResponse.json({ error: 'Notification not found' }, { status: 404 });
    return NextResponse.json({ updated: result.count });
  } catch { return NextResponse.json({ error: 'Could not update notification' }, { status: 503 }); }
}
