import { NextRequest, NextResponse } from 'next/server';
import { getPrisma } from '@/lib/prisma';
import { ProductCategory, AccountSize } from '@/types';
import { saleAvailableCount, saleAvailableCounts } from '@/lib/payments/sale-availability';

/** Exposes only aggregate counts; account identifiers and credentials remain private. */
export async function GET(request: NextRequest) {
  const prisma = getPrisma();
  if (!prisma) return NextResponse.json({ error: 'Local database unavailable' }, { status: 503 });

  const categoryValue = request.nextUrl.searchParams.get('category');
  const sizeValue = request.nextUrl.searchParams.get('size');
  if ((categoryValue && !sizeValue) || (!categoryValue && sizeValue)) {
    return NextResponse.json({ error: 'Category and size must be supplied together' }, { status: 400 });
  }

  if (categoryValue && sizeValue) {
    if (!Object.values(ProductCategory).includes(categoryValue as ProductCategory) || !Object.values(AccountSize).includes(sizeValue as AccountSize)) {
      return NextResponse.json({ error: 'Invalid category or size' }, { status: 400 });
    }
    const count = await saleAvailableCount(prisma, {
      category: categoryValue as ProductCategory,
      size: sizeValue as AccountSize,
      currency: 'USD',
    });
    return NextResponse.json({ count, filter: { category: categoryValue, size: sizeValue } });
  }

  const counts = await saleAvailableCounts(prisma);
  return NextResponse.json({ inventory: [...counts].map(([key, available]) => {
    const [category, size] = key.split(':');
    return { category, size, available };
  }) });
}
