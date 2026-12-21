import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { PublicShell } from '@/components/layout/PublicShell';

export const metadata: Metadata = {
  title: { default: 'Prop Firm Programmes', template: '%s | VORNIX Funding' },
  description: 'Compare VORNIX Funding trading evaluation programmes, account sizes, entry fees, stage objectives and published risk rules.',
};

export default function PublicLayout({ children }: { children: ReactNode }) {
  return <PublicShell>{children}</PublicShell>;
}
