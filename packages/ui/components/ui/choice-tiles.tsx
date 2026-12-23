'use client';

import * as React from 'react';
import * as RadioGroupPrimitive from '@radix-ui/react-radio-group';
import { Check } from 'lucide-react';

import { cn } from '@ottabase/ui/lib/utils';

/**
 * One of several looks, chosen by its picture: a theme, a template, a menu's shape. A radio group underneath, so the arrow
 * keys move and one tile is always the answer. For a choice that is only words, use `RadioGroup` or `ToggleGroup`.
 */
export interface ChoiceTilesProps extends React.ComponentPropsWithoutRef<typeof RadioGroupPrimitive.Root> {
    /**
     * Choose by a click or Space only; the arrow keys just move. For a choice that costs something the moment it is made: a
     * theme that goes live, work that is painted over.
     */
    manual?: boolean;
}

const ChoiceTiles = React.forwardRef<React.ElementRef<typeof RadioGroupPrimitive.Root>, ChoiceTilesProps>(
    ({ className, manual = false, onValueChange, onKeyDownCapture, onKeyUpCapture, ...props }, ref) => {
        // Radix chooses what an arrow key reaches, so what comes while one is down is only passing
        const passing = React.useRef(false);
        return (
            <RadioGroupPrimitive.Root
                ref={ref}
                data-slot="choice-tiles"
                className={cn(
                    'grid grid-cols-[repeat(auto-fill,minmax(min(100%,13rem),1fr))] gap-x-4 gap-y-6',
                    className,
                )}
                {...props}
                onKeyDownCapture={(event) => {
                    passing.current = manual && event.key.startsWith('Arrow');
                    onKeyDownCapture?.(event);
                }}
                onKeyUpCapture={(event) => {
                    passing.current = false;
                    onKeyUpCapture?.(event);
                }}
                onValueChange={(value) => {
                    if (!passing.current) onValueChange?.(value);
                }}
            />
        );
    },
);
ChoiceTiles.displayName = 'ChoiceTiles';

export interface ChoiceTileProps extends Omit<
    React.ComponentPropsWithoutRef<typeof RadioGroupPrimitive.Item>,
    'title' | 'children'
> {
    /** The picture, drawn or an image. It fills the frame; the frame gives it its corners. */
    picture: React.ReactNode;
    title: React.ReactNode;
    description?: React.ReactNode;
}

const ChoiceTile = React.forwardRef<React.ElementRef<typeof RadioGroupPrimitive.Item>, ChoiceTileProps>(
    ({ picture, title, description, className, ...props }, ref) => (
        <RadioGroupPrimitive.Item
            ref={ref}
            data-slot="choice-tile"
            className={cn(
                'group/tile flex min-w-0 flex-col gap-2.5 rounded-xl text-left disabled:cursor-not-allowed disabled:opacity-50',
                className,
            )}
            {...props}
        >
            {/* The ring lies outside the frame, so choosing moves nothing */}
            <span className="block w-full overflow-hidden rounded-xl border bg-background shadow-[0_0_0_0_hsl(var(--primary))] transition-[box-shadow,border-color] duration-normal ease-theme group-hover/tile:border-input group-data-[state=checked]/tile:border-primary group-data-[state=checked]/tile:shadow-[0_0_0_1px_hsl(var(--primary))]">
                {picture}
            </span>
            <span className="flex min-w-0 flex-col gap-0.5">
                <span className="flex min-w-0 items-center gap-1.5 text-sm font-medium">
                    <RadioGroupPrimitive.Indicator className="shrink-0 text-primary">
                        <Check className="draw-in size-4" aria-hidden />
                    </RadioGroupPrimitive.Indicator>
                    <span className="truncate">{title}</span>
                </span>
                {description && (
                    <span className="text-pretty text-[0.8125rem] leading-relaxed text-muted-foreground">
                        {description}
                    </span>
                )}
            </span>
        </RadioGroupPrimitive.Item>
    ),
);
ChoiceTile.displayName = 'ChoiceTile';

export { ChoiceTiles, ChoiceTile };
