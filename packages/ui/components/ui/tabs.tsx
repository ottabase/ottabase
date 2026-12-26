'use client';

import * as React from 'react';
import * as TabsPrimitive from '@radix-ui/react-tabs';

import { cn } from '@ottabase/ui/lib/utils';
import { GlideMarker, useGlide } from './glide';
import { useMergedRef } from './hooks';

/*
 * Design System v1 tabs. `line` (default) is the underline tab for saved views
 * with counts; `segmented` is the pill track for ranges and views (24h · 7 days
 * · 30 days). Both have one marker (./glide) that slides to the selected
 * trigger, so a switch shows where you came from.
 */
type TabsVariant = 'line' | 'segmented';

const TabsVariantContext = React.createContext<TabsVariant>('line');

const Tabs = TabsPrimitive.Root;

const TabsList = React.forwardRef<
    React.ElementRef<typeof TabsPrimitive.List>,
    React.ComponentPropsWithoutRef<typeof TabsPrimitive.List> & { variant?: TabsVariant }
>(({ className, variant = 'line', children, ...props }, ref) => {
    const glide = useGlide<HTMLDivElement>({ hover: false });
    const mergedRef = useMergedRef<HTMLDivElement>(ref, glide);
    return (
        <TabsVariantContext.Provider value={variant}>
            <TabsPrimitive.List
                ref={mergedRef}
                data-slot="tabs-list"
                data-variant={variant}
                className={cn(
                    'relative isolate',
                    variant === 'line'
                        ? 'flex items-end gap-5 overflow-x-auto text-subtle-foreground shadow-[inset_0_-1px_0_hsl(var(--border))] [scrollbar-width:none]'
                        : 'inline-flex items-center gap-0.5 rounded-md bg-secondary/70 p-[3px] text-subtle-foreground',
                    className,
                )}
                {...props}
            >
                <GlideMarker variant={variant === 'line' ? 'line' : 'tile'} />
                {children}
            </TabsPrimitive.List>
        </TabsVariantContext.Provider>
    );
});
TabsList.displayName = TabsPrimitive.List.displayName;

const TabsTrigger = React.forwardRef<
    React.ElementRef<typeof TabsPrimitive.Trigger>,
    React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(({ className, ...props }, ref) => {
    const variant = React.useContext(TabsVariantContext);
    return (
        <TabsPrimitive.Trigger
            ref={ref}
            data-slot="tabs-trigger"
            data-glide-item=""
            data-variant={variant}
            className={cn(
                'inline-flex items-center justify-center gap-1.5 whitespace-nowrap text-sm font-medium transition duration-fast ease-theme hover:text-foreground disabled:pointer-events-none disabled:opacity-50 data-[state=active]:text-foreground [&_svg]:size-4 [&_svg]:shrink-0',
                // The list scrolls sideways, which cuts off anything outside it: the ring goes inside
                variant === 'line'
                    ? 'rounded-sm pb-3 pt-2.5 focus-visible:-outline-offset-2'
                    : 'h-[calc(var(--control)-6px)] rounded-sm px-3',
                className,
            )}
            {...props}
        />
    );
});
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName;

const TabsContent = React.forwardRef<
    React.ElementRef<typeof TabsPrimitive.Content>,
    React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(({ className, ...props }, ref) => (
    <TabsPrimitive.Content ref={ref} data-slot="tabs-content" className={cn('mt-4', className)} {...props} />
));
TabsContent.displayName = TabsPrimitive.Content.displayName;

export { Tabs, TabsList, TabsTrigger, TabsContent };
