import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { ProductManager } from '@/components/admin/ProductManager';
import { UserRole } from '@/types';

export const dynamic = 'force-dynamic';

export default async function AdminProductsPage() {
  const session = await getServerSession(authOptions) as { user?: { role?: string } } | null;
  return <ProductManager canPublish={session?.user?.role === UserRole.SUPER_ADMIN} />;
}
