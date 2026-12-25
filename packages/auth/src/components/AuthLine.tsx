import { cn } from '@ottabase/ui';
import React, { useEffect, useRef } from 'react';

export type AuthLineShape = 'mail' | 'done' | 'expired' | 'locked' | 'key' | 'waiting';

/**
 * One stroke that comes in from the left, becomes a picture of what happened, and leaves on the right. Where a real
 * envelope or padlock needs a second pass over an edge, the line goes back over itself, so it is never lifted.
 */
const SHAPES: Record<AuthLineShape, string> = {
    mail: 'M4 74H158a4 4 0 0 1-4-4V30a4 4 0 0 1 4-4H226a4 4 0 0 1 4 4V70a4 4 0 0 1-4 4 4 4 0 0 0 4-4V30L196 54a7 7 0 0 1-8 0L154 30V70a4 4 0 0 0 4 4H380',
    // The same check a finished password line ends in
    done: 'M4 56H290C298 56 302 58 307 63L319 75a6 6 0 0 0 9 0L377 20',
    // Two hooks that have let go of each other
    expired: 'M4 58H150C178 58 181 27 159 26 147 26 143 38 152 44M232 72C241 78 237 90 225 90 203 89 206 58 234 58H380',
    locked: 'M4 76H168a4 4 0 0 1-4-4V48a4 4 0 0 1 4-4H176V32a16 16 0 0 1 32 0V44H216a4 4 0 0 1 4 4V72a4 4 0 0 1-4 4 4 4 0 0 0 4-4V48a4 4 0 0 0-4-4H168a4 4 0 0 0-4 4V72a4 4 0 0 0 4 4H380',
    key: 'M4 54H146a18 18 0 1 1 36 0 18 18 0 1 1-36 0 18 18 0 1 1 36 0H212V68V54H228V64V54H380',
    waiting:
        'M4 62C64 62 104 60 132 46 160 32 158 14 144 14 128 14 128 40 156 54 186 68 216 60 236 44 256 28 252 12 238 14 222 17 226 46 256 56 282 64 320 62 380 62',
};

const TONES: Record<AuthLineShape, string> = {
    mail: 'text-primary',
    done: 'text-primary',
    expired: 'text-faint-foreground',
    locked: 'text-warning',
    key: 'text-primary',
    waiting: 'text-primary',
};

export interface AuthLineProps {
    shape: AuthLineShape;
    className?: string;
}

/**
 * The picture on a screen that says how something went: a link sent, an email verified, an account locked. Decoration
 * only (`aria-hidden`), so say the same in words beside it. It draws itself once; `waiting` keeps going until it is
 * replaced. With reduced motion it is simply there.
 */
export function AuthLine({ shape, className }: AuthLineProps) {
    const path = useRef<SVGPathElement>(null);

    useEffect(() => {
        const line = path.current;
        if (!line?.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
        const drawing = line.animate(
            shape === 'waiting'
                ? [
                      { strokeDasharray: '0.22 1', strokeDashoffset: 0.22 },
                      { strokeDasharray: '0.22 1', strokeDashoffset: -1 },
                  ]
                : [
                      { strokeDasharray: '1 2', strokeDashoffset: 1.01 },
                      { strokeDasharray: '1 2', strokeDashoffset: 0 },
                  ],
            shape === 'waiting'
                ? { duration: 1700, iterations: Infinity, easing: 'cubic-bezier(0.5, 0, 0.5, 1)' }
                : { duration: 1100, easing: 'cubic-bezier(0.65, 0, 0.2, 1)' },
        );
        return () => drawing.cancel();
    }, [shape]);

    return (
        <svg
            aria-hidden="true"
            data-slot="auth-line"
            data-shape={shape}
            viewBox="0 0 384 96"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="5"
            className={cn('h-auto w-full max-w-sm', TONES[shape], className)}
        >
            {shape === 'waiting' && <path d={SHAPES.waiting} stroke="currentColor" opacity="0.16" />}
            <path ref={path} d={SHAPES[shape]} pathLength={1} stroke="currentColor" />
        </svg>
    );
}
