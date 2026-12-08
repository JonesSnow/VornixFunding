import { NextRequest, NextResponse } from 'next/server';
import { getUserIdFromSession, getUserRoleFromSession } from '@/lib/prisma';
import { UserRole } from '@/types';

async function administratorResponse(request: NextRequest, superAdminOnly = false) {
  const userId = await getUserIdFromSession(request);
  if (!userId) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  const role = await getUserRoleFromSession(request);
  const allowed = superAdminOnly ? role === UserRole.SUPER_ADMIN : role === UserRole.SUPER_ADMIN || role === UserRole.ADMIN;
  if (!allowed) return NextResponse.json({ error: 'Administrator access required' }, { status: 403 });
  return null;
}

const retiredSettingsResponse = () => NextResponse.json({
  error: 'Global risk defaults are retired. VORNIX uses the finalized rulebook attached to each program; manage inventory and review monitoring records from the corresponding admin pages.',
}, { status: 409 });

export async function GET(request: NextRequest) {
  const accessError = await administratorResponse(request);
  if (accessError) return accessError;
  return retiredSettingsResponse();
}

export async function POST(request: NextRequest) {
  const accessError = await administratorResponse(request, true);
  if (accessError) return accessError;
  return retiredSettingsResponse();
}
