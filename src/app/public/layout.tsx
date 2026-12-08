import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { PublicShell } from '@/components/layout/PublicShell';

export const metadata: Metadata = {
  title: 'Trading programmes',
  description: 'Explore VORNIX account sizes, programme fees and published trading rules.',
};

export default function PublicLayout({ children }: { children: ReactNode }) {
  return <PublicShell>{children}</PublicShell>;
}
