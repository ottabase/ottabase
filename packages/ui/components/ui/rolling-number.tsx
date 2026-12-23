'use client';

import * as React from 'react';

import { cn } from '@ottabase/ui/lib/utils';

/*
 * A number that shows it changed: the old value leaves in the direction the count went and the new one follows it in.
 * At rest it is plain text, so it reads, selects and copies like any other. It never runs on first render: a page that
 * counts up at you is a trick, a number that moves when it changes is information.
 */
export interface RollingNumberProps extends Omit<React.HTMLAttributes<HTMLSpanElement>, 'children'> {
    value: string | number;
}

const amount = (text: string) => Number.parseFloat(text.replace(/[^\d.-]/g, ''));

export function RollingNumber({ value, className, ...props }: RollingNumberProps) {
    const text = String(value);
    const ref = React.useRef<HTMLSpanElement>(null);
    const shown = React.useRef(text);

    React.useLayoutEffect(() => {
        const before = shown.current;
        shown.current = text;
        const el = ref.current;
        if (before === text || !el || typeof el.animate !== 'function') return;
        if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

        const down = amount(text) < amount(before);
        const timing = { duration: 380, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' };
        const ghost = document.createElement('span');
        ghost.textContent = before;
        ghost.setAttribute('aria-hidden', 'true');
        ghost.style.cssText = 'position:absolute;inset:0 auto auto 0;white-space:pre;pointer-events:none';
        const host = el.parentElement;
        host?.insertBefore(ghost, null);
        const leave = ghost.animate(
            [
                { transform: 'none', opacity: 1 },
                { transform: `translateY(${down ? '' : '-'}70%)`, opacity: 0 },
            ],
            { ...timing, fill: 'forwards' },
        );
        leave.onfinish = () => ghost.remove();
        leave.oncancel = () => ghost.remove();
        el.animate(
            [
                { transform: `translateY(${down ? '-' : ''}70%)`, opacity: 0 },
                { transform: 'none', opacity: 1 },
            ],
            timing,
        );
        return () => {
            ghost.remove();
        };
    }, [text]);

    return (
        <span
            data-slot="rolling-number"
            className={cn(
                'relative inline-block overflow-y-clip tabular-nums [overflow-clip-margin:0.15em]',
                className,
            )}
            {...props}
        >
            <span ref={ref} className="inline-block">
                {text}
            </span>
        </span>
    );
}
