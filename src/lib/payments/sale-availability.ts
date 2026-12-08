import { PaymentStatus, type AccountSize, type Prisma, type ProductCategory } from '@prisma/client';
import { findCheckoutEligibleAccounts } from '@/lib/accounts/sale-eligibility';

export const SETTLED_PAYMENT_PROVIDERS = ['NOWPAYMENTS', 'DIRECT_WALLET', 'PROMO_CODE'];
type Offer = { category: ProductCategory; size: AccountSize; currency: string };
type AvailabilityClient = Pick<Prisma.TransactionClient, 'mT5Account' | 'order' | 'product'>;

export function paidOrdersAwaitingStock(offer: Offer): Prisma.OrderWhereInput {
  return {
    status: { in: ['PENDING', 'PAID'] },
    reservedAccountId: null,
    currency: offer.currency,
    product: { category: offer.category, size: offer.size },
    payments: { some: { provider: { in: SETTLED_PAYMENT_PROVIDERS }, status: PaymentStatus.COMPLETED } },
  };
}

export async function saleAvailableCount(client: AvailabilityClient, offer: Offer): Promise<number> {
  const eligible = await findCheckoutEligibleAccounts(client, offer);
  if (!eligible.length) return 0;
  const waiting = await client.order.count({ where: paidOrdersAwaitingStock(offer) });
  return Math.max(0, eligible.length - waiting);
}

/** Customer-facing stock excludes capacity owed to older paid orders. */
export async function saleAvailableCounts(client: AvailabilityClient): Promise<Map<string, number>> {
  const eligible = await findCheckoutEligibleAccounts(client);
  const counts = new Map<string, number>();
  for (const account of eligible) {
    const key = `${account.category}:${account.size}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  if (!eligible.length) return counts;

  const waiting = await client.order.groupBy({
    by: ['productId'],
    where: {
      status: { in: ['PENDING', 'PAID'] }, reservedAccountId: null, currency: 'USD',
      payments: { some: { provider: { in: SETTLED_PAYMENT_PROVIDERS }, status: PaymentStatus.COMPLETED } },
    },
    _count: { id: true },
  });
  if (!waiting.length) return counts;
  const products = await client.product.findMany({
    where: { id: { in: waiting.map((group) => group.productId) } },
    select: { id: true, category: true, size: true },
  });
  const productKeys = new Map(products.map((product) => [product.id, `${product.category}:${product.size}`]));
  for (const group of waiting) {
    const key = productKeys.get(group.productId);
    if (key && counts.has(key)) counts.set(key, Math.max(0, counts.get(key)! - group._count.id));
  }
  return counts;
}
