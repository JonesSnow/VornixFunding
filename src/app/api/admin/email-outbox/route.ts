import { NextRequest, NextResponse } from 'next/server';
import { EmailOutboxStatus } from '@prisma/client';
import { getPrisma, getUserIdFromSession, getUserRoleFromSession } from '@/lib/prisma';
import { UserRole } from '@/types';
import { deliverEmailOutboxMessage, deliverPendingEmailOutbox } from '@/lib/email/outbox';
import { isEmailDeliveryConfigured } from '@/lib/email/mailer';

const adminRoles = [UserRole.SUPER_ADMIN, UserRole.ADMIN];

async function authorize(request: NextRequest) {
  const userId = await getUserIdFromSession(request);
  if (!userId) return { error: NextResponse.json({ error: 'Authentication required' }, { status: 401 }) };
  const role = await getUserRoleFromSession(request);
  if (!role || !adminRoles.includes(role as UserRole)) return { error: NextResponse.json({ error: 'Administrator access required' }, { status: 403 }) };
  return { userId };
}

export async function GET(request: NextRequest) {
  const auth = await authorize(request);
  if ('error' in auth) return auth.error;
  const prisma = getPrisma();
  if (!prisma) return NextResponse.json({ error: 'Local database unavailable' }, { status: 503 });
  try {
    const entries = await prisma.emailOutbox.findMany({
      select: { id: true, recipientEmail: true, subject: true, status: true, attempts: true, nextAttemptAt: true, sentAt: true, lastError: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return NextResponse.json({ entries, emailConfigured: isEmailDeliveryConfigured() });
  } catch {
    return NextResponse.json({ error: 'Could not load email delivery records' }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  const auth = await authorize(request);
  if ('error' in auth) return auth.error;
  const prisma = getPrisma();
  if (!prisma) return NextResponse.json({ error: 'Local database unavailable' }, { status: 503 });
  let body: { action?: unknown; emailId?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Request body must be valid JSON' }, { status: 400 }); }

  if (body.action === 'retry') {
    if (typeof body.emailId !== 'string' || !body.emailId || body.emailId.length > 80) return NextResponse.json({ error: 'A valid email record is required' }, { status: 400 });
    const updated = await prisma.emailOutbox.updateMany({
      where: { id: body.emailId, status: { in: [EmailOutboxStatus.PENDING, EmailOutboxStatus.FAILED] } },
      data: { status: EmailOutboxStatus.PENDING, attempts: 0, nextAttemptAt: new Date(), lastError: null },
    });
    if (!updated.count) return NextResponse.json({ error: 'A failed email record was not found' }, { status: 404 });
    const delivery = await deliverEmailOutboxMessage(body.emailId);
    await prisma.auditLog.create({ data: { userId: auth.userId, actorType: 'ADMIN', action: 'RETRY_CUSTOMER_EMAIL', resource: 'EmailOutbox', resourceId: body.emailId, details: { delivery } } });
    return NextResponse.json({ delivery });
  }

  if (body.action === 'deliver-pending') {
    const delivery = await deliverPendingEmailOutbox(50);
    await prisma.auditLog.create({ data: { userId: auth.userId, actorType: 'ADMIN', action: 'PROCESS_CUSTOMER_EMAIL_OUTBOX', resource: 'EmailOutbox', details: delivery } });
    return NextResponse.json({ delivery });
  }

  return NextResponse.json({ error: 'Choose retry or deliver-pending' }, { status: 400 });
}
