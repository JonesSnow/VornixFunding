/**
 * VORNIX Progress Component
 * Shadcn/ui style progress bar
 */

'use client';

import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const progressVariants = cva(
  'relative h-2 w-full overflow-hidden rounded-full bg-secondary',
  {
    variants: {
      variant: {
        default: 'bg-secondary',
        success: 'bg-green-100 dark:bg-green-900',
        warning: 'bg-amber-100 dark:bg-amber-900',
        danger: 'bg-red-100 dark:bg-red-900',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

const fillVariants = cva(
  'h-full transition-all duration-300 ease-in-out',
  {
    variants: {
      variant: {
        default: 'bg-primary',
        success: 'bg-green-500',
        warning: 'bg-amber-500',
        danger: 'bg-red-500',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

export interface ProgressProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof progressVariants> {
  value: number;
}

const Progress = React.forwardRef<HTMLDivElement, ProgressProps>(
  ({ className, variant, value, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(progressVariants({ variant }), className)}
      {...props}
    >
      <div
        className={cn(fillVariants({ variant }), {
          'w-full': value >= 100,
          'w-0': value === 0,
        })}
        style={{ transform: `scaleX(${Math.min(value, 100) / 100})` }}
      />
    </div>
  )
);
Progress.displayName = 'Progress';

export { Progress, progressVariants, fillVariants };