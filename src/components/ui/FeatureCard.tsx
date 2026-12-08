/**
 * VORNIX Feature Card Component
 * Icon + title + description card for feature showcases
 */

import * as React from 'react';
import { cn } from '@/lib/utils';
import { LucideIcon } from 'lucide-react';

interface FeatureCardProps {
  icon: LucideIcon;
  title: string;
  description: string;
  className?: string;
}

export function FeatureCard({
  icon: Icon,
  title,
  description,
  className,
}: FeatureCardProps) {
  return (
    <div className={cn('flex flex-col items-center text-center p-6 rounded-xl border border-vornix-border bg-vornix-secondary-bg/50', className)}>
      <div className="w-16 h-16 rounded-full bg-vornix-primary/10 flex items-center justify-center mb-4 text-xl font-bold text-vornix-foreground">
        <Icon className="h-8 w-8 text-vornix-emerald" />
      </div>
      <h3 className="text-lg font-semibold text-vornix-foreground mb-2">
        {title}
      </h3>
      <p className="text-vornix-text-secondary text-sm max-w-xs">
        {description}
      </p>
    </div>
  );
}