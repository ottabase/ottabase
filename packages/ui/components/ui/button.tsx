'use client';

import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@ottabase/ui/lib/utils';
import { useBrandComponent } from '@ottabase/ui/brand-components';
import { Spinner } from './spinner';

/*
 * Design System v1 buttons. One primary per view (`default`); `outline` is the
 * everyday secondary; `ghost` for toolbars; `danger` is the outline-in-place
 * destructive action; `destructive` (solid red) lives only inside a confirm
 * and repeats the loss in its own label. 36px default, 32 dense, 44 touch.
 *
 * Theming hooks (BrandEngine):
 *  - data-slot="button" + data-variant/data-size stamps let theme CSS restyle
 *    any variant ([data-slot=button][data-variant=outline]:hover { … }).
 *  - `transition` (not transition-colors) so --hover-transform/--press-*
 *    interaction tokens animate. `relative` positions the [data-decor] span
 *    themes can enable for shine/ornament effects.
 *  - The edge light and shadow of the two filled variants are in styles/ui.css (components layer), so a
 *    shadow-* utility at the call site still wins.
 *  - Focus-visible styling comes from the GLOBAL --focus-ring-* rule in
 *    styles/ui.css (no per-component ring recipe).
 */
const buttonVariants = cva(
    // An icon without a size of its own is 16px, as in Badge, Tabs and Dropdown; one that sets
    // `size-*` or `h-*` keeps it. (The `_` is a space, ` h-`: `lucide-refresh-cw` is not a size.)
    "group/button relative inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium leading-none transition duration-fast ease-theme disabled:pointer-events-none disabled:opacity-50 aria-busy:pointer-events-none aria-busy:disabled:opacity-100 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-']):not([class^='h-']):not([class*='_h-'])]:size-4",
    {
        variants: {
            variant: {
                default:
                    'border border-primary bg-primary font-semibold text-primary-foreground hover:border-primary-hover hover:bg-primary-hover active:border-primary-active active:bg-primary-active',
                // Its red is said for hover and press too: in a confirm it is merged over `default`, whose hover would win
                destructive:
                    'border border-destructive bg-destructive font-semibold text-destructive-foreground hover:border-destructive hover:bg-destructive hover:brightness-[0.92] active:border-destructive active:bg-destructive',
                outline:
                    'border border-border bg-card text-foreground shadow-xs hover:border-input hover:shadow-sm active:bg-muted',
                secondary: 'border border-transparent bg-secondary text-secondary-foreground hover:border-input',
                ghost: 'text-subtle-foreground hover:bg-muted hover:text-foreground',
                danger: 'border border-destructive-line bg-card text-destructive-text shadow-xs hover:bg-destructive-soft',
                link: 'font-medium text-accent-foreground underline-offset-[3px] hover:underline',
            },
            size: {
                default: 'h-(--control) px-4',
                sm: 'h-(--control-sm) px-3',
                lg: 'h-11 px-5 text-base',
                icon: 'h-(--control) w-(--control)',
                'icon-sm': 'h-(--control-sm) w-(--control-sm)',
                'icon-lg': 'h-11 w-11',
            },
        },
        defaultVariants: {
            variant: 'default',
            size: 'default',
        },
    },
);

export interface ButtonProps
    extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
    asChild?: boolean;
    /**
     * The one spinner: a button mid-request keeps its width and its label goes quiet. It cannot be pressed again, and it
     * is not `disabled`, which would throw whoever pressed it with the keyboard back to the top of the page.
     */
    loading?: boolean;
}

/** The second press of a button that is still at work. */
const ignorePress = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
};

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
    ({ className, variant, size, asChild = false, loading = false, disabled, children, ...props }, ref) => {
        // Tier-2 escape hatch: a fork may register a wholly different button
        const Override = useBrandComponent('button');
        if (Override) {
            return (
                <Override
                    ref={ref}
                    className={className}
                    variant={variant}
                    size={size}
                    asChild={asChild}
                    loading={loading}
                    disabled={disabled}
                    {...props}
                >
                    {children}
                </Override>
            );
        }

        const stamps = {
            'data-slot': 'button',
            // A trigger that wraps the button renames its slot; the button's own recipe hangs on this
            'data-button': '',
            'data-variant': variant ?? 'default',
            'data-size': size ?? 'default',
        } as const;

        // Slot requires EXACTLY one child — no decor carrier on asChild
        // (even a falsy conditional child breaks React.Children.only).
        if (asChild) {
            return (
                <Slot {...stamps} className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props}>
                    {children}
                </Slot>
            );
        }

        return (
            <button
                {...stamps}
                className={cn(buttonVariants({ variant, size, className }), loading && 'text-transparent')}
                ref={ref}
                disabled={disabled}
                aria-busy={loading || undefined}
                aria-disabled={loading || undefined}
                {...props}
                {...(loading && { onClick: ignorePress })}
            >
                {children}
                {loading ? (
                    <Spinner
                        role={undefined}
                        aria-label={undefined}
                        aria-hidden="true"
                        className="absolute text-muted-foreground group-data-[variant=default]/button:text-primary-foreground group-data-[variant=destructive]/button:text-destructive-foreground"
                    />
                ) : null}
                {/* Effect carrier for themes (hidden by default via styles/ui.css) */}
                <span aria-hidden="true" data-decor />
            </button>
        );
    },
);
Button.displayName = 'Button';

export { Button, buttonVariants };
