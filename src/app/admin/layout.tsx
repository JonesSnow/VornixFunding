import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import { authOptions } from '@/lib/auth';
import { Activity, Banknote, Database, FileSearch, FileText, Gift, LayoutDashboard, Mail, Megaphone, Package, Percent, Settings2, ShieldAlert, Users } from 'lucide-react';
import { NavItem } from '@/components/ui/NavItem';
import { SignOutButton } from '@/components/auth/SignOutButton';

export const metadata: Metadata = {
  title: 'VORNIX · Operations',
  description: 'VORNIX platform administration and operations',
  robots: { index: false, follow: false },
};

const navSections = [
  { title: 'Workspace', items: [{ href: '/admin/dashboard', label: 'Overview', icon: LayoutDashboard }] },
  { title: 'Management', items: [
    { href: '/admin/users', label: 'Users', icon: Users },
    { href: '/admin/products', label: 'Products & rules', icon: Package },
    { href: '/admin/discount-codes', label: 'Discount codes', icon: Percent },
    { href: '/admin/referrals', label: 'Referrals', icon: Users },
    { href: '/admin/accounts', label: 'MT5 inventory', icon: Database },
    { href: '/admin/evaluations', label: 'Evaluations', icon: FileText },
  ] },
  { title: 'Monitoring', items: [
    { href: '/admin/violations', label: 'Risk reviews', icon: ShieldAlert },
    { href: '/admin/monitoring', label: 'Monitoring & risk', icon: Activity },
    { href: '/admin/logs', label: 'Audit log', icon: FileSearch },
  ] },
  { title: 'Customer care', items: [
    { href: '/admin/announcements', label: 'Announcements', icon: Megaphone },
    { href: '/admin/support', label: 'Support', icon: FileText },
    { href: '/admin/email', label: 'Email delivery', icon: Mail },
  ] },
  { title: 'Records & settings', items: [
    { href: '/admin/payments', label: 'Payment records', icon: Banknote },
    { href: '/admin/rewards', label: 'Reward review', icon: Gift },
    { href: '/admin/settings', label: 'System settings', icon: Settings2 },
  ] },
];

const allItems = navSections.flatMap((section) => section.items);

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect('/public/login');
  if (!['ADMIN', 'SUPER_ADMIN', 'SUPPORT', 'RISK_ANALYST', 'VIEWER'].includes(session.user.role ?? '')) redirect('/unauthorized');
  return (
    <div className="vx-workspace min-h-screen bg-vornix-bg lg:flex">
      {/* Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-72 shrink-0 flex-col border-r border-vornix-border bg-vornix-bg-secondary lg:flex">
        <div className="atlas-masthead border-b border-vornix-border px-7 py-8">
          <Link href="/admin/dashboard" className="flex items-center gap-3">
            <span><Image src="/brand/vornix-logo.svg" alt="VORNIX" width={174} height={36} className="h-auto w-[174px]" /><span className="mt-1 block text-[10px] uppercase tracking-[0.16em] text-vornix-text-tertiary">Operations</span></span>
          </Link>
        </div>
        <nav className="flex-1 space-y-7 overflow-y-auto px-4 py-7" aria-label="Operations navigation">
          {navSections.map((section) => (
            <section key={section.title}>
              <h2 className="px-4 pb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-vornix-text-tertiary">{section.title}</h2>
              <div className="space-y-1">
                {section.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavItem
                      key={item.href}
                      href={item.href}
                      className="flex items-center gap-3 rounded-lg px-4 py-3 text-sm text-vornix-text-secondary hover:bg-vornix-surface hover:text-vornix-text-primary aria-[current=page]:bg-vornix-accent/10 aria-[current=page]:font-semibold aria-[current=page]:text-vornix-accent"
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      {item.label}
                    </NavItem>
                  );
                })}
              </div>
            </section>
          ))}
        </nav>
        <div className="space-y-3 border-t border-vornix-border px-7 py-6">
          <p className="text-[10px] leading-5 text-vornix-text-tertiary">Local workspace · MT5 demo operations</p>
          <SignOutButton />
        </div>
      </aside>

      {/* Main area */}
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 border-b border-vornix-border bg-vornix-bg lg:hidden">
          <div className="flex items-center justify-between px-5 py-4">
            <Link href="/admin/dashboard" className="flex items-center gap-2">
              <Image src="/brand/vornix-logo.svg" alt="VORNIX" width={148} height={30} className="h-auto w-[148px]" />
            </Link>
            <div className="flex items-center gap-3">
              <span className="text-[10px] uppercase tracking-[0.14em] text-vornix-text-tertiary">Operations</span>
              <SignOutButton />
            </div>
          </div>
          <nav className="flex gap-1 overflow-x-auto px-5 pb-2" aria-label="Operations navigation">
            {allItems.map((item) => (
              <NavItem
                key={item.href}
                href={item.href}
                className="shrink-0 rounded-full border border-transparent px-3 py-1.5 text-xs text-vornix-text-secondary aria-[current=page]:border-vornix-border aria-[current=page]:bg-vornix-surface aria-[current=page]:text-vornix-text-primary"
              >
                {item.label}
              </NavItem>
            ))}
          </nav>
        </header>
        <main className="min-h-[calc(100vh-108px)] bg-vornix-bg px-5 py-8 sm:px-7 lg:min-h-screen lg:px-10 lg:py-10">
          {children}
        </main>
      </div>
    </div>
  );
}
