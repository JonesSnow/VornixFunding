import { NextRequest, NextResponse } from 'next/server';
import { getPrisma, getUserIdFromSession, getUserRoleFromSession } from '@/lib/prisma';
import { UserRole } from '@/types';
import { queueCustomerEmail, deliverEmailOutboxMessage } from '@/lib/email/outbox';
import { queueCustomerNotification } from '@/lib/notifications/queue';
import { NotificationType } from '@prisma/client';

export async function GET(request: NextRequest) {
  const userId = await getUserIdFromSession(request);
  if (!userId) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  if (await getUserRoleFromSession(request) !== UserRole.CUSTOMER) return NextResponse.json({ error: 'Customer account access required' }, { status: 403 });
  const prisma = getPrisma();
  if (!prisma) return NextResponse.json({ error: 'Local database unavailable' }, { status: 503 });
  try {
    const tickets = await prisma.supportTicket.findMany({
      where: { customerId: userId },
      select: { id: true, subject: true, description: true, status: true, priority: true, createdAt: true, updatedAt: true, resolvedAt: true },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return NextResponse.json({ tickets });
  } catch {
    return NextResponse.json({ error: 'Could not load your support requests' }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  const userId = await getUserIdFromSession(request);
  if (!userId) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  if (await getUserRoleFromSession(request) !== UserRole.CUSTOMER) return NextResponse.json({ error: 'Customer account access required' }, { status: 403 });
  const prisma = getPrisma();
  if (!prisma) return NextResponse.json({ error: 'Local database unavailable' }, { status: 503 });
  let body: { subject?: unknown; description?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Request body must be valid JSON' }, { status: 400 }); }
  if (typeof body.subject !== 'string' || body.subject.trim().length < 5 || body.subject.trim().length > 120) return NextResponse.json({ error: 'Enter a subject between 5 and 120 characters' }, { status: 400 });
  if (typeof body.description !== 'string' || body.description.trim().length < 10 || body.description.trim().length > 4000) return NextResponse.json({ error: 'Describe the issue in 10 to 4,000 characters' }, { status: 400 });
  const subject = body.subject.trim();
  const description = body.description.trim();
  try {
    const result = await prisma.$transaction(async (tx) => {
      const created = await tx.supportTicket.create({ data: { customerId: userId, subject, description } });
      await tx.auditLog.create({ data: { userId, actorType: 'USER', action: 'CREATE_SUPPORT_REQUEST', resource: 'SupportTicket', resourceId: created.id, details: {} } });
      const customer = await tx.user.findUnique({ where: { id: userId }, select: { name: true, email: true } });
      const emailId = customer ? await queueCustomerEmail(tx, {
        to: customer.email,
        name: customer.name,
        eventKey: `support:${created.id}:created`,
        subject: 'VORNIX received your support request',
        title: 'Your support request is with the team',
        paragraphs: [`We received your request: “${subject}”.`, 'You can follow its status in the Support section of your VORNIX workspace. Do not reply with passwords, MT5 credentials or wallet details.'],
      }) : null;
      await queueCustomerNotification(tx, {
        userId,
        eventKey: `support:${created.id}:created`,
        type: NotificationType.SUPPORT_UPDATED,
        title: 'Support request received',
        content: `We received “${subject}”. Follow its status in Support; do not share passwords or wallet recovery details.`,
      });
      return { ticket: created, emailId };
    });
    if (result.emailId) await deliverEmailOutboxMessage(result.emailId);
    return NextResponse.json({ ticket: result.ticket }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Could not create your support request' }, { status: 503 });
  }
}
