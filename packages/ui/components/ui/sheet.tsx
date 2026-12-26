'use client';

import * as React from 'react';
import * as SheetPrimitive from '@radix-ui/react-dialog';
import { cva, type VariantProps } from 'class-variance-authority';
import { ChevronDown, ChevronUp, X } from 'lucide-react';

import { cn } from '@ottabase/ui/lib/utils';
import { Button } from './button';
import { isEditableTarget, useFocusReturn, useFootRise, useLatest } from './hooks';

const Sheet = SheetPrimitive.Root;

/*
 * Theming hooks (BrandEngine): data-slot stamps on every part let theme CSS
 * restyle sheets ([data-slot=sheet-content][data-side=right] { … }); the
 * scrim reads the --overlay token (defaults to black); focus-visible styling
 * comes from the GLOBAL --focus-ring-* rule in styles/ui.css.
 */
const SheetTrigger = React.forwardRef<
    React.ElementRef<typeof SheetPrimitive.Trigger>,
    React.ComponentPropsWithoutRef<typeof SheetPrimitive.Trigger>
>((props, ref) => <SheetPrimitive.Trigger ref={ref} data-slot="sheet-trigger" {...props} />);
SheetTrigger.displayName = SheetPrimitive.Trigger.displayName;

const SheetClose = React.forwardRef<
    React.ElementRef<typeof SheetPrimitive.Close>,
    React.ComponentPropsWithoutRef<typeof SheetPrimitive.Close>
>((props, ref) => <SheetPrimitive.Close ref={ref} data-slot="sheet-close" {...props} />);
SheetClose.displayName = SheetPrimitive.Close.displayName;

const SheetPortal = SheetPrimitive.Portal;

const SheetOverlay = React.forwardRef<
    React.ElementRef<typeof SheetPrimitive.Overlay>,
    React.ComponentPropsWithoutRef<typeof SheetPrimitive.Overlay>
>(({ className, ...props }, ref) => (
    <SheetPrimitive.Overlay
        data-slot="sheet-overlay"
        className={cn(
            'fixed inset-0 z-50 bg-overlay/55 duration-normal ease-theme data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
            className,
        )}
        {...props}
        ref={ref}
    />
));
SheetOverlay.displayName = SheetPrimitive.Overlay.displayName;

const sheetVariants = cva(
    'fixed z-50 flex flex-col gap-6 overflow-y-auto outline-hidden bg-card p-6 text-card-foreground shadow-xl transition ease-theme data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:duration-slow data-[state=open]:duration-slow',
    {
        variants: {
            side: {
                top: 'inset-x-0 top-0 border-b data-[state=closed]:slide-out-to-top data-[state=open]:slide-in-from-top',
                bottom: 'inset-x-0 bottom-0 border-t data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom',
                left: 'inset-y-2 left-2 w-[calc(100%-3.5rem)] rounded-xl border data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left sm:max-w-[560px]',
                right: 'inset-y-2 right-2 w-[calc(100%-3.5rem)] rounded-xl border data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right sm:max-w-[560px]',
            },
        },
        defaultVariants: {
            side: 'right',
        },
    },
);

interface SheetContentProps
    extends React.ComponentPropsWithoutRef<typeof SheetPrimitive.Content>, VariantProps<typeof sheetVariants> {}

const SheetContent = React.forwardRef<React.ElementRef<typeof SheetPrimitive.Content>, SheetContentProps>(
    ({ side = 'right', className, children, onOpenAutoFocus, onCloseAutoFocus, ...props }, ref) => {
        const back = useFocusReturn(onCloseAutoFocus);
        return (
            <SheetPortal>
                <SheetOverlay />
                <SheetPrimitive.Content
                    ref={ref}
                    data-slot="sheet-content"
                    data-side={side ?? 'right'}
                    className={cn(sheetVariants({ side }), className)}
                    {...props}
                    // The panel itself, not the first control in it: that may be "Delete", or a field that raises a phone's
                    // keyboard over the sheet. A field that should have it says `autoFocus`.
                    onOpenAutoFocus={(event) => {
                        onOpenAutoFocus?.(event);
                        if (event.defaultPrevented) return;
                        event.preventDefault();
                        (event.currentTarget as HTMLElement | null)?.focus({ preventScroll: true });
                    }}
                    onCloseAutoFocus={back.onCloseAutoFocus}
                >
                    {back.opener}
                    {children}
                    <SheetPrimitive.Close
                        data-slot="sheet-close"
                        className="absolute right-3 top-3 inline-flex size-8 max-sm:right-1.5 max-sm:top-1.5 max-sm:size-11 items-center justify-center rounded-md text-muted-foreground transition duration-fast ease-theme hover:bg-muted hover:text-foreground disabled:pointer-events-none"
                    >
                        <X className="h-4 w-4" />
                        <span className="sr-only">Close</span>
                    </SheetPrimitive.Close>
                </SheetPrimitive.Content>
            </SheetPortal>
        );
    },
);
SheetContent.displayName = SheetPrimitive.Content.displayName;

const SheetHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
    <div data-slot="sheet-header" className={cn('flex flex-col space-y-2 pr-8 text-left', className)} {...props} />
);
SheetHeader.displayName = 'SheetHeader';

/** The sheet's last word: it stays at the foot while what is above it scrolls. Cancel first (`ghost`), then the one that does it. */
const SheetFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => {
    const foot = useFootRise<HTMLDivElement>();
    return (
        <div
            ref={foot}
            data-slot="sheet-footer"
            className={cn(
                // The sheet's padding counts as part of what sticks: minus it, the foot lies on the edge
                'sticky -bottom-6 z-10 -mx-6 -mb-6 mt-auto flex flex-wrap items-center justify-end gap-2 border-t bg-card px-6 py-4',
                className,
            )}
            {...props}
        />
    );
};
SheetFooter.displayName = 'SheetFooter';

const SheetTitle = React.forwardRef<
    React.ElementRef<typeof SheetPrimitive.Title>,
    React.ComponentPropsWithoutRef<typeof SheetPrimitive.Title>
>(({ className, ...props }, ref) => (
    <SheetPrimitive.Title
        ref={ref}
        data-slot="sheet-title"
        className={cn('text-lg font-semibold leading-snug tracking-[-0.02em] text-foreground', className)}
        {...props}
    />
));
SheetTitle.displayName = SheetPrimitive.Title.displayName;

const SheetDescription = React.forwardRef<
    React.ElementRef<typeof SheetPrimitive.Description>,
    React.ComponentPropsWithoutRef<typeof SheetPrimitive.Description>
>(({ className, ...props }, ref) => (
    <SheetPrimitive.Description
        ref={ref}
        data-slot="sheet-description"
        className={cn('text-sm text-subtle-foreground', className)}
        {...props}
    />
));
SheetDescription.displayName = SheetPrimitive.Description.displayName;

export interface SheetStepsProps {
    /** What is walked, in the singular: "error". */
    noun: string;
    /** Opens the one before; null when there is none. */
    previous: (() => void) | null;
    /** Opens the one after; null when there is none. */
    next: (() => void) | null;
    /** Up and Down walk too. For a sheet that they do not scroll. */
    arrows?: boolean;
}

/**
 * Previous and next at the top right of a sheet, beside its cross, for a record opened from a list. They keep their place
 * when there is no more. J and K do the same, unless somebody is typing.
 */
function SheetSteps({ noun, previous, next, arrows = false }: SheetStepsProps) {
    const ref = React.useRef<HTMLSpanElement>(null);
    const steps = useLatest({ previous, next, arrows });
    React.useEffect(() => {
        // On the panel and not through React, where a key pressed in a confirm above the sheet would arrive here too
        const sheet = ref.current?.closest<HTMLElement>('[data-slot="sheet-content"]');
        if (!sheet) return;
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.ctrlKey || event.metaKey || event.altKey || isEditableTarget(event.target)) return;
            const { previous, next, arrows } = steps.current;
            const key = event.key.toLowerCase();
            const back = key === 'k' || (arrows && key === 'arrowup');
            if (!back && key !== 'j' && !(arrows && key === 'arrowdown')) return;
            event.preventDefault();
            (back ? previous : next)?.();
        };
        sheet.addEventListener('keydown', onKeyDown);
        return () => sheet.removeEventListener('keydown', onKeyDown);
    }, [steps]);
    React.useEffect(() => {
        // The button that was pressed has just been switched off: without this the keyboard would be on nothing
        const on = document.activeElement;
        if (on instanceof HTMLButtonElement && on.disabled && ref.current?.contains(on)) {
            on.closest<HTMLElement>('[data-slot="sheet-content"]')?.focus({ preventScroll: true });
        }
    }, [previous, next]);
    return (
        <span
            ref={ref}
            data-slot="sheet-steps"
            className="absolute right-12 top-3 flex max-sm:right-[3.25rem] max-sm:top-1.5"
        >
            <Button
                variant="ghost"
                size="icon-sm"
                className="max-sm:size-11"
                aria-label={`Previous ${noun} (K)`}
                aria-keyshortcuts="K"
                disabled={!previous}
                onClick={() => previous?.()}
            >
                <ChevronUp />
            </Button>
            <Button
                variant="ghost"
                size="icon-sm"
                className="max-sm:size-11"
                aria-label={`Next ${noun} (J)`}
                aria-keyshortcuts="J"
                disabled={!next}
                onClick={() => next?.()}
            >
                <ChevronDown />
            </Button>
        </span>
    );
}

export {
    Sheet,
    SheetSteps,
    SheetPortal,
    SheetOverlay,
    SheetTrigger,
    SheetClose,
    SheetContent,
    SheetHeader,
    SheetFooter,
    SheetTitle,
    SheetDescription,
};
