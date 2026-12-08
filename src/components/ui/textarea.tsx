/**
 * VORNIX Premium Textarea Component
 * Professional text areas with consistent styling
 */

import * as React from 'react';
import { cn } from '@/lib/utils';

export interface TextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  error?: string;
  helperText?: string;
}

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, error, helperText, ...props }, ref) => {
    return (
      <div className="flex flex-col gap-1.5">
        <textarea
          className={cn(
            'flex min-h-[80px] w-full rounded-md border border-vornix-border bg-vornix-surface-bg px-3 py-2 text-sm text-vornix-foreground',
            'transition-all duration-200 placeholder:text-vornix-text-secondary',
            'focus:outline-none focus:ring-2 focus:ring-vornix-ring focus:ring-offset-2',
            'disabled:cursor-not-allowed disabled:opacity-50 resize-y',
            error && 'border-vornix-red focus:ring-vornix-red',
            className
          )}
          ref={ref}
          {...props}
        />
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
Textarea.displayName = 'Textarea';

export { Textarea };