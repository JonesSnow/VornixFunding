import { NextRequest, NextResponse } from 'next/server';
import { getPrisma, getUserIdFromSession, getUserRoleFromSession } from '@/lib/prisma';
import { UserRole, TicketStatus, TicketPriority } from '@/types';
import { queueCustomerEmail, deliverEmailOutboxMessage } from '@/lib/email/outbox';
import { queueCustomerNotification } from '@/lib/notifications/queue';
import { NotificationType } from '@prisma/client';

const supportRoles = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.SUPPORT];

export async function GET(request: NextRequest) {
  const userId = await getUserIdFromSession(request);
  if (!userId) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  if (!supportRoles.includes((await getUserRoleFromSession(request)) as UserRole)) return NextResponse.json({ error: 'Support access required' }, { status: 403 });
  const prisma = getPrisma();
  if (!prisma) return NextResponse.json({ error: 'Local database unavailable' }, { status: 503 });
  const status = request.nextUrl.searchParams.get('status');
  const priority = request.nextUrl.searchParams.get('priority');
  if (status && !Object.values(TicketStatus).includes(status as TicketStatus)) return NextResponse.json({ error: 'Invalid ticket status' }, { status: 400 });
  if (priority && !Object.values(TicketPriority).includes(priority as TicketPriority)) return NextResponse.json({ error: 'Invalid ticket priority' }, { status: 400 });
  const cursor = request.nextUrl.searchParams.get('cursor');
  const limit = request.nextUrl.searchParams.get('limit') ?? '100';
  if (!/^[1-9]\d{0,2}$/.test(limit) || Number(limit) > 100) return NextResponse.json({ error: 'Limit must be an integer from 1 to 100' }, { status: 400 });
  if (cursor !== null && !/^[a-zA-Z0-9_-]{1,80}$/.test(cursor)) return NextResponse.json({ error: 'Invalid support page cursor' }, { status: 400 });
  const take = Number(limit);
  try {
    const tickets = await prisma.supportTicket.findMany({
      where: { ...(status ? { status: status as TicketStatus } : {}), ...(priority ? { priority: priority as TicketPriority } : {}) },
      include: { customer: { select: { id: true, name: true, email: true } } },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      take: take + 1,
    });
    const hasMore = tickets.length > take;
    const page = tickets.slice(0, take);
    return NextResponse.json({ tickets: page, hasMore, nextCursor: hasMore ? page[page.length - 1].id : null });
  } catch {
    return NextResponse.json({ error: 'Could not load support requests' }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  const userId = await getUserIdFromSession(request);
  if (!userId) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  if (!supportRoles.includes((await getUserRoleFromSession(request)) as UserRole)) return NextResponse.json({ error: 'Support access required' }, { status: 403 });
  const prisma = getPrisma();
  if (!prisma) return NextResponse.json({ error: 'Local database unavailable' }, { status: 503 });
  let body: { ticketId?: unknown; status?: unknown; priority?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Request body must be valid JSON' }, { status: 400 }); }
  if (typeof body.ticketId !== 'string' || !body.ticketId || (body.status === undefined && body.priority === undefined)) return NextResponse.json({ error: 'Ticket ID and at least one update are required' }, { status: 400 });
  if (body.status !== undefined && !Object.values(TicketStatus).includes(body.status as TicketStatus)) return NextResponse.json({ error: 'Invalid ticket status' }, { status: 400 });
  if (body.priority !== undefined && !Object.values(TicketPriority).includes(body.priority as TicketPriority)) return NextResponse.json({ error: 'Invalid ticket priority' }, { status: 400 });
  try {
    const result = await prisma.$transaction(async (tx) => {
      const current = await tx.supportTicket.findUnique({ where: { id: body.ticketId as string }, select: { status: true } });
      if (!current) throw new Error('SUPPORT_TICKET_NOT_FOUND');
      const updated = await tx.supportTicket.update({
        where: { id: body.ticketId as string },
        data: {
          ...(body.status !== undefined ? { status: body.status as TicketStatus, resolvedAt: body.status === TicketStatus.RESOLVED || body.status === TicketStatus.CLOSED ? new Date() : null } : {}),
          ...(body.priority !== undefined ? { priority: body.priority as TicketPriority } : {}),
        },
        include: { customer: { select: { id: true, name: true, email: true } } },
      });
      await tx.auditLog.create({ data: { userId, actorType: 'ADMIN', action: 'UPDATE_SUPPORT_REQUEST', resource: 'SupportTicket', resourceId: updated.id, details: { status: typeof body.status === 'string' ? body.status : null, priority: typeof body.priority === 'string' ? body.priority : null } } });
      const emailId = body.status !== undefined && body.status !== current.status ? await queueCustomerEmail(tx, {
        to: updated.customer.email,
        name: updated.customer.name,
        eventKey: `support:${updated.id}:status:${updated.status}:${updated.updatedAt.toISOString()}`,
        subject: 'An update to your VORNIX support request',
        title: 'Your support request was updated',
        paragraphs: [`The request “${updated.subject}” is now ${updated.status.toLowerCase().replace('_', ' ')}.`, 'You can review the latest status in the Support section of your VORNIX workspace.'],
      }) : null;
      if (emailId) await queueCustomerNotification(tx, {
        userId: updated.customerId,
        eventKey: `support:${updated.id}:status:${updated.status}:${updated.updatedAt.toISOString()}`,
        type: NotificationType.SUPPORT_UPDATED,
        title: 'Support request updated',
        content: `Your request “${updated.subject}” is now ${updated.status.toLowerCase().replace('_', ' ')}. Open Support for the latest status.`,
      });
      return { ticket: updated, emailId };
    });
    if (result.emailId) await deliverEmailOutboxMessage(result.emailId);
    return NextResponse.json({ ticket: result.ticket });
  } catch (error) {
    if (error instanceof Error && error.message === 'SUPPORT_TICKET_NOT_FOUND') {
      return NextResponse.json({ error: 'Support request was not found' }, { status: 404 });
    }
    return NextResponse.json({ error: 'Could not update the support request' }, { status: 503 });
  }
}
