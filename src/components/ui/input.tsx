/**
 * VORNIX Premium Input Component
 * Professional input fields with consistent styling
 */

import * as React from 'react';
import { cn } from '@/lib/utils';

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  icon?: React.ReactNode;
  iconPosition?: 'left' | 'right';
  error?: string;
  helperText?: string;
}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, icon, iconPosition = 'left', error, helperText, ...props }, ref) => {
    return (
      <div className="flex flex-col gap-1.5">
        <div className="relative">
          {icon && iconPosition === 'left' && (
            <div className="absolute left-3 top-1/2 -translate-y-1/2 text-vornix-text-secondary">
              {icon}
            </div>
          )}
          <input
            type={type}
            className={cn(
              'flex h-11 w-full rounded-md border border-vornix-border bg-vornix-bg-secondary px-3 py-2 text-sm text-vornix-foreground',
              'transition-all duration-200 placeholder:text-vornix-text-tertiary',
              'focus:border-vornix-accent focus:outline-none focus:ring-2 focus:ring-vornix-accent/40 focus:ring-offset-2 focus:ring-offset-vornix-background',
              'disabled:cursor-not-allowed disabled:opacity-50',
              icon && iconPosition === 'left' && 'pl-10',
              icon && iconPosition === 'right' && 'pr-10',
              error && 'border-vornix-error focus:ring-vornix-error/40',
              className
            )}
            ref={ref}
            {...props}
          />
          {icon && iconPosition === 'right' && (
            <div className="absolute right-3 top-1/2 -translate-y-1/2 text-vornix-text-secondary">
              {icon}
            </div>
          )}
        </div>
        {helperText && !error && (
          <p className="text-xs text-vornix-text-secondary">{helperText}</p>
        )}
        {error && (
          <p className="text-xs text-vornix-red">{error}</p>
        )}
      </div>
    );
  }
);
Input.displayName = 'Input';

export { Input };
