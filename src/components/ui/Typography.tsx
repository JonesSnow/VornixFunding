/**
 * VORNIX Typography Components
 * Consistent text display with proper hierarchy
 */

import * as React from 'react';
import { cn } from '@/lib/utils';

interface HeadingProps {
  children: React.ReactNode;
  className?: string;
  as?: 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
}

interface TextProps {
  children: React.ReactNode;
  className?: string;
  as?: 'p' | 'span' | 'div';
}

const headingClasses = {
  h1: 'text-4xl md:text-5xl font-semibold text-foreground leading-tight',
  h2: 'text-3xl font-semibold text-foreground leading-tight',
  h3: 'text-2xl font-semibold text-foreground leading-tight',
  h4: 'text-xl font-semibold text-foreground',
  h5: 'text-lg font-semibold text-foreground',
  h6: 'text-base font-semibold text-foreground',
};

const textClasses = {
  p: 'text-base text-vornix-text-secondary leading-relaxed',
  span: 'text-sm text-vornix-text-secondary',
  div: 'text-base text-vornix-text-secondary',
};

export function Heading({ children, className, as = 'h2' }: HeadingProps) {
  const Component = as;
  return (
    <Component className={cn(headingClasses[as], className)}>
      {children}
    </Component>
  );
}

export function Text({ children, className, as = 'p' }: TextProps) {
  const Component = as;
  return (
    <Component className={cn(textClasses[as], className)}>
      {children}
    </Component>
  );
}

export function LargeHeading({ children, className }: HeadingProps) {
  return (
    <h1 className={cn('text-5xl md:text-6xl font-bold text-foreground leading-tight tracking-tight', className)}>
      {children}
    </h1>
  );
}

export function BodyText({ children, className }: TextProps) {
  return (
    <p className={cn('text-base text-vornix-text-secondary leading-relaxed', className)}>
      {children}
    </p>
  );
}