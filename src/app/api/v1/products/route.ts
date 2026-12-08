import { NextRequest, NextResponse } from 'next/server';
import { getPrisma, getUserIdFromSession, getUserRoleFromSession, isMockModeEnabled } from '@/lib/prisma';
import { createProduct, getProductById, getProducts, validateCreateProductInput } from '@/lib/products/management';
import { UserRole } from '@/types';

export async function GET(request: NextRequest) {
  if (isMockModeEnabled()) {
    return NextResponse.json({ error: 'The public catalogue is temporarily unavailable' }, { status: 503 });
  }

  const id = request.nextUrl.searchParams.get('id');
  try {
    if (id) {
      const product = await getProductById(id, { publishedOnly: true });
      if (!product) return NextResponse.json({ error: 'Program not found' }, { status: 404 });
      return NextResponse.json({ product });
    }

    const products = await getProducts({ publishedOnly: true });
    return NextResponse.json({ products, total: products.length });
  } catch {
    return NextResponse.json({ error: 'The public catalogue is temporarily unavailable' }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  const userId = await getUserIdFromSession(request);
  if (!userId) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });

  const role = await getUserRoleFromSession(request);
  if (role !== UserRole.ADMIN && role !== UserRole.SUPER_ADMIN) {
    return NextResponse.json({ error: 'Administrator access required' }, { status: 403 });
  }
  if (isMockModeEnabled() || !getPrisma()) {
    return NextResponse.json({ error: 'Product setup needs a connected database' }, { status: 503 });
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
