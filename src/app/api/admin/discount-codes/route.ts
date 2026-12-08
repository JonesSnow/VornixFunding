import { NextRequest, NextResponse } from 'next/server';
import { getPrisma, getUserIdFromSession, getUserRoleFromSession } from '@/lib/prisma';
import { UserRole } from '@/types';
import { validateDiscountCodeInput } from '@/lib/discounts/rules';

const adminRoles = [UserRole.SUPER_ADMIN, UserRole.ADMIN];

async function authorize(request: NextRequest) {
  const userId = await getUserIdFromSession(request);
  if (!userId) return { response: NextResponse.json({ error: 'Authentication required' }, { status: 401 }) };
  const role = await getUserRoleFromSession(request);
  if (!adminRoles.includes(role as UserRole)) {
    return { response: NextResponse.json({ error: 'Administrator access required' }, { status: 403 }) };
  }
  const prisma = getPrisma();
  if (!prisma) return { response: NextResponse.json({ error: 'Local database unavailable' }, { status: 503 }) };
  return { userId, prisma };
}

export async function GET(request: NextRequest) {
  const auth = await authorize(request);
  if ('response' in auth) return auth.response;

  // The register and its embedded preview retain their existing contract.
  // Pass codeId to read the complete history, including an archived code.
  const codeId = request.nextUrl.searchParams.get('codeId');
  if (codeId !== null) {
    const cursor = request.nextUrl.searchParams.get('cursor');
    const limit = request.nextUrl.searchParams.get('limit') ?? '50';
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(codeId)) return NextResponse.json({ error: 'Invalid discount code ID' }, { status: 400 });
    if (!/^[1-9]\d{0,2}$/.test(limit) || Number(limit) > 100) return NextResponse.json({ error: 'Limit must be an integer from 1 to 100' }, { status: 400 });
    if (cursor !== null && !/^[a-zA-Z0-9_-]{1,80}$/.test(cursor)) return NextResponse.json({ error: 'Invalid redemption page cursor' }, { status: 400 });
    const take = Number(limit);
    try {
      const code = await auth.prisma.discountCode.findUnique({ where: { id: codeId }, select: { id: true } });
      if (!code) return NextResponse.json({ error: 'Discount code not found' }, { status: 404 });
      const redemptions = await auth.prisma.discountRedemption.findMany({
        where: { codeId },
        orderBy: [{ redeemedAt: 'desc' }, { id: 'desc' }],
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        take: take + 1,
        select: {
          id: true, codeValue: true, baseAmount: true, discountAmount: true, finalAmount: true, redeemedAt: true,
          customer: { select: { id: true, name: true, email: true } },
          order: { select: { id: true, status: true, currency: true } },
        },
      });
      const hasMore = redemptions.length > take;
      const page = redemptions.slice(0, take);
      return NextResponse.json({ redemptions: page, hasMore, nextCursor: hasMore ? page[page.length - 1].id : null });
    } catch {
      return NextResponse.json({ error: 'Discount redemptions could not be loaded' }, { status: 503 });
    }
  }

  try {
    const codes = await auth.prisma.discountCode.findMany({
      where: { archivedAt: request.nextUrl.searchParams.get('archived') === '1' ? { not: null } : null },
      include: {
        createdBy: { select: { id: true, name: true, email: true } },
        _count: { select: { redemptions: true } },
        redemptions: {
          orderBy: { redeemedAt: 'desc' },
          take: 50,
          select: {
            id: true,
            codeValue: true,
            baseAmount: true,
            discountAmount: true,
            finalAmount: true,
            redeemedAt: true,
            customer: { select: { id: true, name: true, email: true } },
            order: { select: { id: true, status: true, currency: true } },
          },
        },
      },
      orderBy: [{ createdAt: 'desc' }, { code: 'asc' }],
      take: 200,
    });
    return NextResponse.json({ codes });
  } catch {
    return NextResponse.json({ error: 'Discount codes could not be loaded' }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  const auth = await authorize(request);
  if ('response' in auth) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON' }, { status: 400 });
  }
  const validation = validateDiscountCodeInput(body);
  if (!validation.valid) return NextResponse.json({ error: validation.error }, { status: 400 });

  try {
    const code = await auth.prisma.$transaction(async (tx) => {
      const created = await tx.discountCode.create({
        data: { ...validation.data, isActive: false, showPublicly: false, createdById: auth.userId },
      });
      await tx.auditLog.create({
        data: {
          userId: auth.userId,
          actorType: 'ADMIN',
          action: 'CREATE_DISCOUNT_CODE',
          resource: 'DiscountCode',
          resourceId: created.id,
          details: {
            code: created.code,
            kind: created.kind,
            value: created.value.toString(),
            maxRedemptions: created.maxRedemptions,
            maxRedemptionsPerCustomer: created.maxRedemptionsPerCustomer,
            productCategory: created.productCategory,
            startsAt: created.startsAt?.toISOString() ?? null,
            expiresAt: created.expiresAt?.toISOString() ?? null,
            isActive: false,
          },
        },
      });
      return created;
    });
    return NextResponse.json({ code }, { status: 201 });
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') {
      return NextResponse.json({ error: 'A discount code with that name already exists' }, { status: 409 });
    }
    return NextResponse.json({ error: 'Discount code could not be created' }, { status: 503 });
  }
}

export async function PATCH(request: NextRequest) {
  const auth = await authorize(request);
  if ('response' in auth) return auth.response;

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON' }, { status: 400 });
  }
  const changingActive = typeof body.isActive === 'boolean';
  const changingVisibility = typeof body.showPublicly === 'boolean';
  if (typeof body.id !== 'string' || !body.id || changingActive === changingVisibility || Object.keys(body).some((key) => !['id', 'isActive', 'showPublicly'].includes(key))) {
    return NextResponse.json({ error: 'Provide a code ID and exactly one active or website visibility state' }, { status: 400 });
  }

  try {
    const code = await auth.prisma.$transaction(async (tx) => {
      const current = await tx.discountCode.findUnique({
        where: { id: body.id as string },
        select: { id: true, code: true, isActive: true, showPublicly: true, archivedAt: true },
      });
      if (!current) throw new Error('DISCOUNT_CODE_NOT_FOUND');
      if (current.archivedAt) throw new Error('DISCOUNT_CODE_ARCHIVED');
      if (changingVisibility && body.showPublicly && !current.isActive) throw new Error('DISCOUNT_CODE_INACTIVE');
      if (changingActive ? current.isActive === body.isActive : current.showPublicly === body.showPublicly) return current;

      const updated = await tx.discountCode.update({
        where: { id: current.id },
        data: changingActive
          ? { isActive: body.isActive as boolean, ...(body.isActive ? {} : { showPublicly: false }) }
          : { showPublicly: body.showPublicly as boolean },
        select: { id: true, code: true, isActive: true, showPublicly: true },
      });
      await tx.auditLog.create({
        data: {
          userId: auth.userId,
          actorType: 'ADMIN',
          action: changingVisibility ? (updated.showPublicly ? 'PUBLISH_DISCOUNT_CODE' : 'UNPUBLISH_DISCOUNT_CODE') : updated.isActive ? 'ACTIVATE_DISCOUNT_CODE' : 'DEACTIVATE_DISCOUNT_CODE',
          resource: 'DiscountCode',
          resourceId: updated.id,
          details: { code: updated.code, previousIsActive: current.isActive, isActive: updated.isActive, previousShowPublicly: current.showPublicly, showPublicly: updated.showPublicly },
        },
      });
      return updated;
    });
    return NextResponse.json({ code });
  } catch (error) {
    if (error instanceof Error && error.message === 'DISCOUNT_CODE_NOT_FOUND') {
      return NextResponse.json({ error: 'Discount code not found' }, { status: 404 });
    }
    if (error instanceof Error && error.message === 'DISCOUNT_CODE_ARCHIVED') {
      return NextResponse.json({ error: 'Archived discount codes cannot be reactivated' }, { status: 409 });
    }
    if (error instanceof Error && error.message === 'DISCOUNT_CODE_INACTIVE') {
      return NextResponse.json({ error: 'Activate the code before showing it on the website' }, { status: 409 });
    }
    return NextResponse.json({ error: 'Discount code could not be updated' }, { status: 503 });
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await authorize(request);
  if ('response' in auth) return auth.response;

  let body: Record<string, unknown>;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: 'Request body must be valid JSON' }, { status: 400 }); }
  if (typeof body.id !== 'string' || !body.id) {
    return NextResponse.json({ error: 'A discount code ID is required' }, { status: 400 });
  }

  try {
    const result = await auth.prisma.$transaction(async (tx) => {
      const current = await tx.discountCode.findUnique({
        where: { id: body.id as string },
        select: { id: true, code: true, isActive: true, redeemedCount: true, archivedAt: true, _count: { select: { redemptions: true } } },
      });
      if (!current) throw new Error('DISCOUNT_CODE_NOT_FOUND');
      if (current.archivedAt) return { removed: 'archived' as const };

      const used = current.redeemedCount > 0 || current._count.redemptions > 0;
      if (used) {
        await tx.discountCode.update({ where: { id: current.id }, data: { isActive: false, showPublicly: false, archivedAt: new Date() } });
      } else {
        await tx.discountCode.delete({ where: { id: current.id } });
      }
      await tx.auditLog.create({ data: {
        userId: auth.userId, actorType: 'ADMIN',
        action: used ? 'ARCHIVE_DISCOUNT_CODE' : 'DELETE_DISCOUNT_CODE',
        resource: 'DiscountCode', resourceId: current.id,
        details: { code: current.code, previousIsActive: current.isActive, recordedUses: current._count.redemptions },
      } });
      return { removed: used ? 'archived' as const : 'deleted' as const };
    });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof Error && error.message === 'DISCOUNT_CODE_NOT_FOUND') {
      return NextResponse.json({ error: 'Discount code not found' }, { status: 404 });
    }
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2003') {
      return NextResponse.json({ error: 'This code was used by an order while it was being removed. Refresh and try again to archive it.' }, { status: 409 });
    }
    return NextResponse.json({ error: 'Discount code could not be removed' }, { status: 503 });
  }
}
