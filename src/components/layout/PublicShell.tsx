import type { ReactNode } from 'react';
import { Navbar } from '@/components/layout/Navbar';
import { SiteFooter } from '@/components/layout/SiteFooter';

export function PublicShell({ children }: { children: ReactNode }) {
  return (
    <div className="vx-public flex min-h-screen flex-col bg-vornix-bg text-vornix-foreground">
      <Navbar />
      <main className="flex-1 pt-[4.75rem]">{children}</main>
      <SiteFooter />
    </div>
  );
}
