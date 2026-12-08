import { NextRequest, NextResponse } from 'next/server';
import { getPrisma, getUserIdFromSession, getUserRoleFromSession } from '@/lib/prisma';
import { parseAnnouncement } from '@/lib/announcements/validation';

async function authorize(request: NextRequest) {
  const userId = await getUserIdFromSession(request);
  if (!userId) return { response: NextResponse.json({ error: 'Sign in required.' }, { status: 401 }) };
  const role = await getUserRoleFromSession(request);
  if (role !== 'ADMIN' && role !== 'SUPER_ADMIN') return { response: NextResponse.json({ error: 'Admin access required.' }, { status: 403 }) };
  const prisma = getPrisma();
  if (!prisma) return { response: NextResponse.json({ error: 'Database unavailable.' }, { status: 503 }) };
  return { userId, prisma };
}

export async function GET(request: NextRequest) {
  const auth = await authorize(request);
  if ('response' in auth) return auth.response;
  try {
    const announcements = await auth.prisma.announcement.findMany({ orderBy: [{ createdAt: 'desc' }], take: 100 });
    return NextResponse.json({ announcements });
  } catch { return NextResponse.json({ error: 'Announcements could not be loaded.' }, { status: 503 }); }
}

export async function POST(request: NextRequest) {
  const auth = await authorize(request);
  if ('response' in auth) return auth.response;
  let input: unknown;
  try { input = await request.json(); } catch { return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 }); }
  const parsed = parseAnnouncement(input);
  if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  try {
    const announcement = await auth.prisma.$transaction(async (tx) => {
      const created = await tx.announcement.create({ data: { ...parsed.data, authorId: auth.userId } });
      await tx.auditLog.create({ data: { userId: auth.userId, actorType: 'ADMIN', action: 'CREATE_ANNOUNCEMENT', resource: 'Announcement', resourceId: created.id, details: { title: created.title, isPublished: created.isPublished } } });
      return created;
    });
    return NextResponse.json({ announcement }, { status: 201 });
  } catch { return NextResponse.json({ error: 'Announcement could not be saved.' }, { status: 503 }); }
}

export async function PATCH(request: NextRequest) {
  const auth = await authorize(request);
  if ('response' in auth) return auth.response;
  let input: Record<string, unknown>;
  try { input = await request.json(); } catch { return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 }); }
  if (typeof input.id !== 'string' || !input.id) return NextResponse.json({ error: 'Announcement ID required.' }, { status: 400 });
  const parsed = parseAnnouncement(input);
  if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  try {
    const announcement = await auth.prisma.$transaction(async (tx) => {
      const updated = await tx.announcement.update({ where: { id: input.id as string }, data: parsed.data });
      await tx.auditLog.create({ data: { userId: auth.userId, actorType: 'ADMIN', action: 'UPDATE_ANNOUNCEMENT', resource: 'Announcement', resourceId: updated.id, details: { title: updated.title, isPublished: updated.isPublished } } });
      return updated;
    });
    return NextResponse.json({ announcement });
  } catch { return NextResponse.json({ error: 'Announcement could not be updated.' }, { status: 503 }); }
}
