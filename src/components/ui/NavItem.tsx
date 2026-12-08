'use client';

/**
 * VORNIX Navigation Item Component
 * Accessible nav links with hover states
 */

import * as React from 'react';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import { usePathname } from 'next/navigation';

interface NavItemProps {
  href: string;
  children: React.ReactNode;
  className?: string;
}

export function NavItem({ href, children, className }: NavItemProps) {
  const pathname = usePathname();
  const isActive = pathname === href || pathname.startsWith(`${href}/`);

  return (
    <Link
      href={href}
      aria-current={isActive ? 'page' : undefined}
      className={cn(
        'rounded-lg px-3 py-2 text-sm font-medium transition-colors',
        'text-vornix-text-secondary hover:text-vornix-foreground hover:bg-vornix-element-bg',
        isActive && 'text-vornix-foreground bg-vornix-element-bg font-semibold',
        className
      )}
    >
      {children}
    </Link>
  );
}
