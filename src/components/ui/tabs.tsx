/**
 * VORNIX Tabs Component
 * Shadcn/ui style tabs - simplified implementation
 */

'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

const tabsVariants = 'flex w-full items-center justify-center bg-secondary rounded-lg p-1';

const triggerVariants = (isActive: boolean) => cn(
  'flex-1 text-center text-sm font-medium whitespace-nowrap border-b border-transparent bg-transparent p-3 pt-2 shadow-none transition-all duration-200 hover:border-b-muted hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50',
  isActive && 'border-b-primary text-primary bg-accent'
);

const contentVariants = 'mx-4 rounded-lg bg-background p-4 shadow-sm';

const TabsContext = React.createContext<{
  activeTab: string;
  setActiveTab: (tab: string) => void;
  disabled: boolean;
}>({
  activeTab: '',
  setActiveTab: () => null,
  disabled: false,
});

export interface TabsProps {
  defaultTab?: string;
  defaultValue?: string;
  disabled?: boolean;
  className?: string;
  children: React.ReactNode;
}

const Tabs = React.forwardRef<HTMLDivElement, TabsProps>(
  ({ className, defaultTab, defaultValue, disabled, children, ...props }, ref) => {
    // Support both defaultTab and defaultValue
    const initialTab = defaultTab || defaultValue || '';
    const [activeTab, setActiveTab] = React.useState(initialTab);

    // Find the first child's value for auto-selection
    React.useEffect(() => {
      if (!initialTab) {
        const firstValuedChild = React.Children.toArray(children).find(
          (child): child is React.ReactElement<{ value?: string }> =>
            React.isValidElement<{ value?: string }>(child) && typeof child.props.value === 'string'
        );
        if (firstValuedChild) {
          setActiveTab(firstValuedChild.props.value ?? '');
        }
      }
    }, [initialTab, children]);

    return (
      <TabsContext.Provider value={{ activeTab, setActiveTab, disabled: disabled || false }}>
        <div ref={ref} className={cn(tabsVariants, className)} {...props}>
          {children}
        </div>
      </TabsContext.Provider>
    );
  }
);
Tabs.displayName = 'Tabs';

export interface TabsListProps {
  className?: string;
  children: React.ReactNode;
}

const TabsList = React.forwardRef<HTMLDivElement, TabsListProps>(
  ({ className, ...props }, ref) => (
    <div ref={ref} className={cn(tabsVariants, className)} {...props} />
  )
);
TabsList.displayName = 'TabsList';

export interface TabsTriggerProps {
  className?: string;
  value: string;
  disabled?: boolean;
  children: React.ReactNode;
}

const TabsTrigger = React.forwardRef<HTMLButtonElement, TabsTriggerProps>(
  ({ className, value, disabled, children, ...props }, ref) => {
    const { activeTab, setActiveTab, disabled: contextDisabled } = React.useContext(TabsContext);
    const isActive = activeTab === value;

    return (
      <button
        ref={ref}
        className={cn(triggerVariants(isActive), disabled && 'pointer-events-none opacity-50', className)}
        onClick={() => !contextDisabled && !disabled && setActiveTab(value)}
        disabled={contextDisabled || disabled}
        {...props}
      >
        {children}
        <span className="sr-only">Tab</span>
      </button>
    );
  }
);
TabsTrigger.displayName = 'TabsTrigger';

export interface TabsContentProps {
  className?: string;
  value: string;
  forceMount?: boolean;
  children: React.ReactNode;
}

const TabsContent = React.forwardRef<HTMLDivElement, TabsContentProps>(
  ({ className, value, forceMount, children }, ref) => {
    const { activeTab } = React.useContext(TabsContext);
    const canRender = activeTab === value || forceMount;

    if (!canRender && !forceMount) {
      return null;
    }

    return (
      <div
        ref={ref}
        className={cn(contentVariants, className)}
      >
        {children}
      </div>
    );
  }
);
TabsContent.displayName = 'TabsContent';

export { Tabs, TabsList, TabsTrigger, TabsContent };
