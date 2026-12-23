'use client';

import * as React from 'react';
import { createPortal } from 'react-dom';
import { Check, Info, TriangleAlert, X } from 'lucide-react';
import { Toaster as Sonner } from 'sonner';
import { Spinner } from './spinner';

export type ToasterProps = React.ComponentProps<typeof Sonner>;

/*
 * Design System v1 toast: one dark surface (the page's ink, so it flips to a
 * light toast in dark mode), white text, and the tone carried by the icon
 * alone — green for done, red for failed, amber for a warning, blue for info.
 * Never a loud coloured block; the word says what happened. It comes up from the
 * bottom corner, away from the header's menus, and its icon draws itself.
 */
const ICONS: ToasterProps['icons'] = {
    success: <Check className="draw-in size-4 [stroke-width:3]" />,
    error: <X className="draw-in size-4 [stroke-width:3]" />,
    warning: <TriangleAlert className="draw-in size-4" />,
    info: <Info className="draw-in size-4" />,
    loading: <Spinner className="size-4" />,
};

export function Toaster({ style, ...props }: ToasterProps) {
    const toastStyle = {
        zIndex: 'var(--z-toast, 100)',
        '--normal-bg': 'hsl(var(--foreground))',
        '--normal-border': 'hsl(var(--foreground))',
        '--normal-text': 'hsl(var(--background))',
        '--border-radius': 'var(--radius-lg, var(--radius))',
        ...style,
    } as React.CSSProperties;

    const toaster = (
        <Sonner
            className="toaster group"
            position="bottom-right"
            // A SaveBar or the foot of a sheet sets --foot-rise while it is up, so a toast never lies on its buttons
            offset={{ bottom: 'calc(24px + var(--foot-rise, 0px))' }}
            mobileOffset={{ bottom: 'calc(16px + var(--foot-rise, 0px))' }}
            icons={ICONS}
            // Belt-and-suspenders z-index: sonner injects its own stylesheet
            // (z-index: 999999999) but apps can accidentally override the
            // [data-sonner-toaster] rule, so we set it inline too. Callers can
            // still override via the `style` prop.
            style={toastStyle}
            toastOptions={{
                classNames: {
                    toast: 'group toast !font-sans !ring-1 !ring-background/15 !gap-2.5 !rounded-xl !border-0 !px-4 !py-3 !shadow-lg',
                    title: 'font-medium tracking-[-0.01em]',
                    description: 'group-[.toast]:!text-current/70',
                    success: '[&_[data-icon]]:text-success',
                    error: '[&_[data-icon]]:text-destructive',
                    warning: '[&_[data-icon]]:text-warning',
                    info: '[&_[data-icon]]:text-info',
                    actionButton: '!bg-transparent !font-semibold !text-success',
                    cancelButton: '!bg-transparent !text-current/70',
                },
            }}
            {...props}
        />
    );

    // Render the toaster as a direct child of <body>. Sonner mounts its toast container inline
    // where <Toaster /> sits in the tree, so any ancestor that creates a stacking context
    // (transform, filter, backdrop-blur-sm, isolate, etc. on an app-shell/provider wrapper) traps it.
    // Radix Dialog/Sheet portal to <body> at z-50, so a trapped toaster (even at z-index
    // 999999999) paints behind them, because z-index cannot cross stacking contexts. Portaling to
    // <body> lifts it out so its z-index wins.
    return typeof document === 'undefined' ? toaster : createPortal(toaster, document.body);
}
