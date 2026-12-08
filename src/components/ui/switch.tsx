/**
 * VORNIX Switch Component
 */

import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const switchVariants = cva(
  'peer inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50',
  {
    variants: {
      variant: {
        default: 'border-background bg-secondary hover:bg-secondary/80',
        destructive: 'border-destructive bg-destructive hover:bg-destructive/80',
      },
      checked: {
        true: 'border-emerald bg-emerald',
        false: 'border-input',
      },
    },
    defaultVariants: {
      variant: 'default',
      checked: false,
    },
  }
);

const thumbVariants = cva(
  'pointer-events-none block h-4 w-4 rounded-full bg-background shadow-lg transition-transform',
  {
    variants: {
      checked: {
        true: 'translate-x-5',
        false: 'translate-x-1',
      },
    },
    defaultVariants: {
      checked: false,
    },
  }
);

export interface SwitchProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof switchVariants> {
  checked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
}

const Switch = React.forwardRef<HTMLButtonElement, SwitchProps>(
  ({ className, variant, checked = false, onCheckedChange, ...props }, ref) => {
    const handleChange = () => {
      onCheckedChange?.(!checked);
    };

    return (
      <button
        className={cn(switchVariants({ variant, checked }), className)}
        onClick={handleChange}
        ref={ref}
        role="switch"
        aria-checked={checked}
        {...props}
      >
        <span
          className={cn(
            thumbVariants,
            checked && 'bg-background'
          )}
        />
      </button>
    );
  }
);
Switch.displayName = 'Switch';

export { Switch, switchVariants };