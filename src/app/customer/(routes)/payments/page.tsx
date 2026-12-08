import type { Metadata } from 'next';
import PaymentHistory from '@/components/customer/PaymentHistory';

export const metadata: Metadata = { title: 'Purchases & payments · VORNIX' };

export default function PaymentsPage() {
  return <PaymentHistory />;
}
