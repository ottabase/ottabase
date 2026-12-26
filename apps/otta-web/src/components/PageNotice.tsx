import { cn } from '@ottabase/ui';
import type { ReactNode } from 'react';

/** The line, and what became of it. Each is drawn on the same ground, 640 wide with its base at 112. */
const DRAWINGS = {
    /** It sets off well, and then there is no more of it. */
    lost: (
        <>
            <path
                pathLength={1}
                d="M5 112H124C166 112 192 88 192 60A30 30 0 0 0 132 60C132 88 158 112 200 112H330C372 112 386 40 424 40C458 40 452 100 492 96"
            />
            <circle cx="536" cy="86" r="4.5" fill="currentColor" stroke="none" opacity="0.45" />
            <circle cx="572" cy="80" r="4.5" fill="currentColor" stroke="none" opacity="0.25" />
            <circle cx="606" cy="78" r="4.5" fill="currentColor" stroke="none" opacity="0.12" />
        </>
    ),
    /** It snapped. */
    broken: (
        <>
            <path pathLength={1} d="M5 88H214C246 88 256 76 268 48" />
            <path pathLength={1} d="M635 88H372C342 88 332 96 322 110" />
        </>
    ),
    /** It comes to a gate and turns round. */
    closed: (
        <>
            <path pathLength={1} d="M5 112H452A30 30 0 0 0 452 52H236" />
            <path pathLength={1} d="M536 8V112" opacity="0.35" />
            <path pathLength={1} d="M584 112H635" opacity="0.18" />
        </>
    ),
    /** Both ends are there, and nothing passes between them. */
    silent: (
        <>
            <path pathLength={1} d="M5 88H236" />
            <path pathLength={1} d="M635 88H404" />
            <circle cx="284" cy="88" r="4.5" fill="currentColor" stroke="none" opacity="0.5" />
            <circle cx="320" cy="88" r="4.5" fill="currentColor" stroke="none" opacity="0.3" />
            <circle cx="356" cy="88" r="4.5" fill="currentColor" stroke="none" opacity="0.5" />
        </>
    ),
};

/** For a notice that has the whole page to itself: in the middle of it, clear of the edges. */
export const NOTICE_ALONE = 'mx-auto min-h-[70vh] justify-center px-4';

/**
 * What stands where a page would have been, everywhere in the app: a drawing of what became of the line, what
 * happened, and the ways on. It starts on the left edge of whatever it is put on.
 */
export function PageNotice({
    drawing,
    title,
    text,
    more,
    children,
    className,
    ...rest
}: {
    drawing: keyof typeof DRAWINGS;
    title: string;
    text: ReactNode;
    /** Under the words: what may have been meant, or what was said. */
    more?: ReactNode;
    /** The ways on: one button, two at the most. */
    children?: ReactNode;
    className?: string;
    role?: 'alert' | 'status';
}) {
    return (
        <div data-slot="page-notice" className={cn('flex w-full max-w-2xl flex-col gap-9 py-10', className)} {...rest}>
            <svg
                aria-hidden="true"
                viewBox="0 0 640 124"
                className={cn(
                    'app-mark w-full max-w-xl overflow-visible',
                    drawing === 'broken' ? 'text-destructive' : 'text-primary',
                )}
                data-motion="draw"
                fill="none"
                stroke="currentColor"
                strokeWidth="9"
                strokeLinecap="round"
                strokeLinejoin="round"
            >
                {DRAWINGS[drawing]}
            </svg>
            <div className="flex flex-col gap-3">
                <h1 className="text-balance font-heading text-4xl font-semibold leading-[1.08] tracking-[-0.045em] text-foreground sm:text-5xl">
                    {title}
                </h1>
                <div className="max-w-[46ch] text-pretty leading-relaxed text-muted-foreground">{text}</div>
            </div>
            {more}
            {children && <div className="flex flex-wrap items-center gap-3">{children}</div>}
        </div>
    );
}
