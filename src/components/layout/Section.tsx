/**
 * VORNIX Section Component
 * Consistent section wrapper with responsive padding
 */

import * as React from 'react';
import { cn } from '@/lib/utils';

interface SectionProps {
  children: React.ReactNode;
  className?: string;
  background?: 'default' | 'muted' | 'surface' | 'primary';
  padding?: 'none' | 'sm' | 'default' | 'lg' | 'xl';
}

const backgroundVariants = {
  default: 'bg-vornix-background',
  muted: 'bg-vornix-secondary-bg',
  surface: 'bg-vornix-surface-bg',
  primary: 'bg-vornix-primary',
};

const paddingVariants = {
  none: 'p-0',
  sm: 'py-8 px-4',
  default: 'py-12 px-4',
  lg: 'py-16 px-4',
  xl: 'py-24 px-4',
};

export function Section({
  children,
  className,
  background = 'default',
  padding = 'default',
}: SectionProps) {
  return (
    <section
      className={cn(
        backgroundVariants[background],
        paddingVariants[padding],
        className
      )}
    >
      {children}
    </section>
  );
}