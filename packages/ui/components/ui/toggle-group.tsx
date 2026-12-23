'use client';

import * as React from 'react';
import * as ToggleGroupPrimitive from '@radix-ui/react-toggle-group';
import { type VariantProps } from 'class-variance-authority';

import { cn } from '@ottabase/ui/lib/utils';
import { GlideMarker, useGlide } from './glide';
import { useMergedRef } from './hooks';
import { toggleVariants } from './toggle';

const ToggleGroupContext = React.createContext<VariantProps<typeof toggleVariants> & { gliding?: boolean }>({
    size: 'default',
    variant: 'default',
});

const ToggleGroup = React.forwardRef<
    React.ElementRef<typeof ToggleGroupPrimitive.Root>,
    React.ComponentPropsWithoutRef<typeof ToggleGroupPrimitive.Root> & VariantProps<typeof toggleVariants>
>(({ className, variant, size, children, ...props }, ref) => {
    // One choice has one marker, and it slides (./glide). A group that takes several marks each on its own.
    const gliding = props.type === 'single' && variant !== 'outline';
    const glide = useGlide<HTMLDivElement>({ hover: false });
    const mergedRef = useMergedRef<HTMLDivElement>(ref, glide);
    return (
        <ToggleGroupPrimitive.Root
            ref={mergedRef}
            data-slot="toggle-group"
            data-variant={variant ?? 'default'}
            data-size={size ?? 'default'}
            className={cn(
                // The segmented control track, the same as TabsList's: the pressed segment lifts onto the surface.
                variant === 'outline'
                    ? 'inline-flex items-center gap-1'
                    : 'relative isolate inline-flex items-center gap-0.5 rounded-md bg-secondary/70 p-[3px]',
                className,
            )}
            {...props}
        >
            {gliding && <GlideMarker variant="tile" />}
            <ToggleGroupContext.Provider value={{ variant, size, gliding }}>{children}</ToggleGroupContext.Provider>
        </ToggleGroupPrimitive.Root>
    );
});

ToggleGroup.displayName = ToggleGroupPrimitive.Root.displayName;

const ToggleGroupItem = React.forwardRef<
    React.ElementRef<typeof ToggleGroupPrimitive.Item>,
    React.ComponentPropsWithoutRef<typeof ToggleGroupPrimitive.Item> & VariantProps<typeof toggleVariants>
>(({ className, children, variant, size, ...props }, ref) => {
    const context = React.useContext(ToggleGroupContext);
    // A default group is a segmented control: its items are segments on the track it draws
    const chosen = context.variant || variant;
    const itemVariant = !chosen || chosen === 'default' ? 'segment' : chosen;

    return (
        <ToggleGroupPrimitive.Item
            ref={ref}
            data-slot="toggle-group-item"
            data-glide-item=""
            data-variant={itemVariant}
            data-size={(context.size || size) ?? 'default'}
            className={cn(
                toggleVariants({
                    variant: itemVariant,
                    size: context.size || size,
                }),
                context.gliding && 'data-[state=on]:bg-transparent data-[state=on]:shadow-none',
                className,
            )}
            {...props}
        >
            {children}
        </ToggleGroupPrimitive.Item>
    );
});

ToggleGroupItem.displayName = ToggleGroupPrimitive.Item.displayName;

export { ToggleGroup, ToggleGroupItem };
