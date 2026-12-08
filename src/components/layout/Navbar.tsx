import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { NavbarClient } from './NavbarClient';

export async function Navbar() {
  const session = await getServerSession(authOptions);
  const role = session?.user?.role;
  const dashboardHref = session?.user?.id
    ? role === 'SUPPORT' ? '/admin/support' : role === 'ADMIN' || role === 'SUPER_ADMIN' ? '/admin/dashboard' : '/customer/dashboard'
    : null;

  return <NavbarClient dashboardHref={dashboardHref} />;
}
