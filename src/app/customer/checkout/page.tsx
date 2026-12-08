import type { Metadata } from 'next';
import CryptoCheckout from '@/components/customer/CryptoCheckout';

export const metadata: Metadata = { title: 'Crypto checkout · VORNIX' };

export default async function CheckoutPage({ searchParams }: { searchParams: Promise<{ productId?: string; orderId?: string; resetEvaluationId?: string }> }) {
  const params = await searchParams;
  return <CryptoCheckout productId={params.productId ?? null} orderId={params.orderId ?? null} resetEvaluationId={params.resetEvaluationId ?? null} />;
}
