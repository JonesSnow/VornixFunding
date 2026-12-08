import { NextRequest, NextResponse } from 'next/server';
import { NotificationType, Role, TicketStatus } from '@prisma/client';
import { getPrisma, getUserIdFromSession, getUserRoleFromSession } from '@/lib/prisma';
import { queueCustomerEmail } from '@/lib/email/outbox';
import { queueCustomerNotification } from '@/lib/notifications/queue';

type Context = { params: Promise<{ ticketId: string }> };
const staffRoles = new Set<Role>([Role.SUPER_ADMIN, Role.ADMIN, Role.SUPPORT]);

async function access(request: NextRequest, context: Context) {
  const userId = await getUserIdFromSession(request);
  if (!userId) return { response: NextResponse.json({ error: 'Authentication required' }, { status: 401 }) };
  const role = await getUserRoleFromSession(request) as Role | null;
  if (!role || (role !== Role.CUSTOMER && !staffRoles.has(role))) return { response: NextResponse.json({ error: 'Support access required' }, { status: 403 }) };
  const prisma = getPrisma();
  if (!prisma) return { response: NextResponse.json({ error: 'Database unavailable' }, { status: 503 }) };
  const { ticketId } = await context.params;
  if (!ticketId) return { response: NextResponse.json({ error: 'Ticket not found' }, { status: 404 }) };
  return { userId, role, prisma, ticketId };
}

export async function GET(request: NextRequest, context: Context) {
  const auth = await access(request, context);
  if (auth.response) return auth.response;
  try {
    const ticket = await auth.prisma.supportTicket.findFirst({
      where: { id: auth.ticketId, ...(auth.role === Role.CUSTOMER ? { customerId: auth.userId } : {}) },
      select: { id: true, status: true, subject: true, description: true, createdAt: true },
    });
    if (!ticket) return NextResponse.json({ error: 'Ticket not found' }, { status: 404 });
    const messages = await auth.prisma.supportMessage.findMany({
      where: { ticketId: ticket.id }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true, authorRole: true, body: true, createdAt: true },
    });
    return NextResponse.json({ ticket, messages });
  } catch { return NextResponse.json({ error: 'Could not load conversation' }, { status: 503 }); }
}

export async function POST(request: NextRequest, context: Context) {
  const auth = await access(request, context);
  if (auth.response) return auth.response;
  let body: { message?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Request body must be valid JSON' }, { status: 400 }); }
  if (typeof body?.message !== 'string' || body.message.trim().length < 2 || body.message.trim().length > 4000) {
    return NextResponse.json({ error: 'Enter a reply between 2 and 4,000 characters' }, { status: 400 });
  }
  const reply = body.message.trim();
  try {
    const result = await auth.prisma.$transaction(async (tx) => {
      const ticket = await tx.supportTicket.findFirst({
        where: { id: auth.ticketId, ...(auth.role === Role.CUSTOMER ? { customerId: auth.userId } : {}) },
        include: { customer: { select: { email: true, name: true } } },
      });
      if (!ticket) throw new Error('TICKET_NOT_FOUND');
      const status = auth.role === Role.CUSTOMER ? TicketStatus.OPEN : TicketStatus.IN_PROGRESS;
      const updated = await tx.supportTicket.updateMany({
        where: { id: ticket.id, status: { not: TicketStatus.CLOSED } },
        data: { status, resolvedAt: null },
      });
      if (updated.count !== 1) throw new Error('TICKET_CLOSED');
      const message = await tx.supportMessage.create({ data: {
        ticketId: ticket.id, authorId: auth.userId, authorRole: auth.role, body: reply,
      } });
      await tx.auditLog.create({ data: {
        userId: auth.userId, actorType: auth.role === Role.CUSTOMER ? 'USER' : 'ADMIN',
        action: 'REPLY_SUPPORT_REQUEST', resource: 'SupportTicket', resourceId: ticket.id,
        details: { messageId: message.id },
      } });
      if (auth.role === Role.CUSTOMER) {
        const operators = await tx.user.findMany({
          where: { role: { in: [Role.SUPER_ADMIN, Role.ADMIN, Role.SUPPORT] }, emailVerified: { not: null } },
          select: { email: true, name: true }, take: 20,
        });
        for (const operator of operators) await queueCustomerEmail(tx, {
          to: operator.email, name: operator.name, eventKey: `support:${ticket.id}:reply:${message.id}:operator:${operator.email}`,
          subject: 'Customer replied to a VORNIX support request', title: 'Customer support reply',
          paragraphs: [`A customer replied to support request “${ticket.subject}”.`, 'Sign in to Admin → Support to read and answer.'],
        });
      } else {
        await queueCustomerEmail(tx, {
          to: ticket.customer.email, name: ticket.customer.name, eventKey: `support:${ticket.id}:reply:${message.id}`,
          subject: 'A reply to your VORNIX support request', title: 'Your support request has a reply',
          paragraphs: [`The VORNIX team replied to “${ticket.subject}”.`, 'Sign in to Support to read the reply and continue the conversation.'],
        });
        await queueCustomerNotification(tx, {
          userId: ticket.customerId, eventKey: `support:${ticket.id}:reply:${message.id}`,
          type: NotificationType.SUPPORT_UPDATED, title: 'Support team replied',
          content: `There is a new reply to “${ticket.subject}”. Open Support to read it.`,
        });
      }
      return { message: { id: message.id, authorRole: message.authorRole, body: message.body, createdAt: message.createdAt }, status };
    });
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === 'TICKET_NOT_FOUND') return NextResponse.json({ error: 'Ticket not found' }, { status: 404 });
    if (error instanceof Error && error.message === 'TICKET_CLOSED') return NextResponse.json({ error: 'This request is closed' }, { status: 409 });
    return NextResponse.json({ error: 'Could not save the reply' }, { status: 503 });
  }
}
