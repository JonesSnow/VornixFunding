import { NextRequest, NextResponse } from 'next/server';
import { getPrisma, getUserIdFromSession, getUserRoleFromSession, isMockModeEnabled } from '@/lib/prisma';
import { createProduct, getProducts, setProductPublished, updateProductDraft, validateCreateProductInput } from '@/lib/products/management';
import { UserRole } from '@/types';

async function requireAdministrator(request: NextRequest) {
  const userId = await getUserIdFromSession(request);
  if (!userId) return { response: NextResponse.json({ error: 'Authentication required' }, { status: 401 }) };
  const role = await getUserRoleFromSession(request);
  if (role !== UserRole.ADMIN && role !== UserRole.SUPER_ADMIN) {
    return { response: NextResponse.json({ error: 'Administrator access required' }, { status: 403 }) };
  }
  return { role, userId };
}

export async function GET(request: NextRequest) {
  const access = await requireAdministrator(request);
  if (access.response) return access.response;
  if (isMockModeEnabled() || !getPrisma()) {
    return NextResponse.json({ error: 'Product management needs a connected database' }, { status: 503 });
  }

  try {
    const products = await getProducts({ archivedOnly: request.nextUrl.searchParams.get('archived') === 'true' });
    return NextResponse.json({ products, total: products.length });
  } catch {
    return NextResponse.json({ error: 'Could not load product drafts' }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  const access = await requireAdministrator(request);
  if (access.response) return access.response;
  if (isMockModeEnabled() || !getPrisma()) {
    return NextResponse.json({ error: 'Product management needs a connected database' }, { status: 503 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Send valid JSON product details' }, { status: 400 });
  }
  const validation = validateCreateProductInput(body);
  if (!validation.valid) return NextResponse.json({ error: validation.error }, { status: 400 });

  const result = await createProduct(body as Parameters<typeof createProduct>[0]);
  if (!result.success) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ product: result.product }, { status: 201 });
}

export async function PUT(request: NextRequest) {
  const access = await requireAdministrator(request);
  if (access.response) return access.response;
  if (isMockModeEnabled() || !getPrisma()) {
    return NextResponse.json({ error: 'Product management needs a connected database' }, { status: 503 });
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid product update');
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Send valid JSON product details' }, { status: 400 });
  }

  if (typeof body.id !== 'string' || !body.id.trim()) {
    return NextResponse.json({ error: 'Product ID is required' }, { status: 400 });
  }
  const product = {
    name: body.name,
    category: body.category,
    size: body.size,
    currency: body.currency,
    price: body.price,
    profitTarget: body.profitTarget,
    dailyDrawdown: body.dailyDrawdown,
    maxLoss: body.maxLoss,
    rewardShare: body.rewardShare,
    stages: body.stages,
  };
  const validation = validateCreateProductInput(product);
  if (!validation.valid) return NextResponse.json({ error: validation.error }, { status: 400 });

  const result = await updateProductDraft({
    id: body.id,
    adminId: access.userId,
    product: product as Parameters<typeof updateProductDraft>[0]['product'],
  });
  if (!result.success) {
    const status = result.error === 'Product not found' || result.error === 'Only unpublished drafts can be edited' || result.error?.includes('history') ? 409 : 400;
    return NextResponse.json({ error: result.error }, { status });
  }
  return NextResponse.json({ product: result.product });
}

export async function PATCH(request: NextRequest) {
  const access = await requireAdministrator(request);
  if (access.response) return access.response;
  if (access.role !== UserRole.SUPER_ADMIN) {
    return NextResponse.json({ error: 'Only a super administrator can publish programs' }, { status: 403 });
  }
  if (isMockModeEnabled() || !getPrisma()) {
    return NextResponse.json({ error: 'Product management needs a connected database' }, { status: 503 });
  }

  let body: { id?: unknown; isPublished?: unknown; termsApproved?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Send valid JSON publication details' }, { status: 400 });
  }
  if (typeof body.id !== 'string' || typeof body.isPublished !== 'boolean') {
    return NextResponse.json({ error: 'Product ID and publication status are required' }, { status: 400 });
  }
  if (body.isPublished && body.termsApproved !== true) {
    return NextResponse.json({ error: 'Confirm approved programme terms before publishing' }, { status: 400 });
  }

  const result = await setProductPublished({
    id: body.id,
    published: body.isPublished,
    adminId: access.userId,
    termsApproved: body.termsApproved === true,
  });
  if (!result.success) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ product: result.product });
}
