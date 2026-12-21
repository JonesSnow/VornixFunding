import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import { authOptions } from '@/lib/auth';
import { Bell, FileText, Headphones, LayoutDashboard, UserRound, Wallet, Gift, Users } from 'lucide-react';
import { NavItem } from '@/components/ui/NavItem';
import { SignOutButton } from '@/components/auth/SignOutButton';

export const metadata: Metadata = {
  title: 'VORNIX · Trader workspace',
  description: 'Your VORNIX evaluation workspace',
  robots: { index: false, follow: false },
};

const items = [
  { href: '/customer/dashboard', label: 'Overview', icon: LayoutDashboard },
  { href: '/customer/evaluations', label: 'Evaluations', icon: FileText },
  { href: '/customer/payments', label: 'Purchases & payments', icon: Wallet },
  { href: '/customer/account', label: 'Trading account', icon: Wallet },
  { href: '/customer/rewards', label: 'Rewards', icon: Gift },
  { href: '/customer/referrals', label: 'Referrals', icon: Users },
  { href: '/customer/notifications', label: 'Notifications', icon: Bell },
  { href: '/customer/profile', label: 'Profile', icon: UserRound },
  { href: '/customer/support', label: 'Support', icon: Headphones },
];

export default async function CustomerLayout({ children }: { children: ReactNode }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect('/public/login');
  return (
    <div className="vx-workspace min-h-screen bg-vornix-bg lg:flex">
      {/* Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-72 shrink-0 flex-col border-r border-vornix-border bg-vornix-bg-secondary lg:flex">
        <div className="atlas-masthead border-b border-vornix-border px-7 py-8">
          <Link href="/customer/dashboard" className="flex items-center gap-3">
            <span><Image src="/brand/vornix-logo.svg" alt="VORNIX" width={174} height={36} className="h-auto w-[174px]" /><span className="mt-1 block text-[10px] uppercase tracking-[0.16em] text-vornix-text-tertiary">Trader workspace</span></span>
          </Link>
        </div>
        <nav className="flex-1 space-y-1 px-4 py-7" aria-label="Trader navigation">
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <NavItem
                key={item.href}
                href={item.href}
                className="group flex items-center gap-3 rounded-lg px-4 py-3 text-sm text-vornix-text-secondary hover:bg-vornix-surface hover:text-vornix-text-primary aria-[current=page]:bg-vornix-accent/10 aria-[current=page]:font-semibold aria-[current=page]:text-vornix-accent"
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {item.label}
              </NavItem>
            );
          })}
        </nav>
        <div className="space-y-3 border-t border-vornix-border px-7 py-6">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-vornix-text-tertiary">VORNIX trading desk</p>
          <SignOutButton />
        </div>
      </aside>

      {/* Main area */}
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 border-b border-vornix-border bg-vornix-bg lg:hidden">
          <div className="flex items-center justify-between px-5 py-4">
            <Link href="/customer/dashboard" className="flex items-center gap-2">
              <Image src="/brand/vornix-logo.svg" alt="VORNIX" width={148} height={30} className="h-auto w-[148px]" />
            </Link>
            <div className="flex items-center gap-3">
              <span className="text-[10px] uppercase tracking-[0.14em] text-vornix-text-tertiary">Trader</span>
              <SignOutButton />
            </div>
          </div>
          <nav className="flex max-w-full gap-1 overflow-x-auto px-5 pb-2" aria-label="Trader navigation">
            {items.map((item) => (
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
