import { APP_META } from '@/ottabase/config';
import { cn } from '@ottabase/ui';

/**
 * The app's mark in the header, on the sign-in pages and while a page loads. Decorative: the app's name always stands
 * beside it or in the page. Replace what this returns with your own drawing and every place follows.
 *
 * `draw` strokes the line once on mount; `loop` keeps drawing it, for waiting.
 */
export function AppMark({
    className,
    motion,
    name = APP_META.appName,
}: {
    className?: string;
    motion?: 'draw' | 'loop';
    name?: string;
}) {
    // otta:begin demo
    // Ottabase's own mark: "otta" is Malayalam for one, and the letter is one unbroken stroke.
    if (name.startsWith('Ottabase')) {
        return (
            <svg
                aria-hidden="true"
                viewBox="0 0 100 100"
                className={cn('app-mark size-6 text-primary', className)}
                data-motion={motion}
                fill="none"
                stroke="currentColor"
                strokeWidth="11"
                strokeLinecap="round"
                strokeLinejoin="round"
            >
                <path
                    pathLength={1}
                    d="M15.5 66A16 16 0 1 1 47.5 66A16 16 0 1 1 15.5 66A48 48 0 0 1 63.5 18A21 16 0 0 1 63.5 50A21 16 0 0 1 63.5 82"
                />
            </svg>
        );
    }
    // otta:end demo
    return (
        <span
            aria-hidden="true"
            className={cn(
                'inline-flex size-6 items-center justify-center rounded-sm bg-primary font-heading text-[0.8125em] font-bold leading-none text-primary-foreground',
                motion === 'loop' && 'motion-safe:animate-pulse',
                className,
            )}
        >
            {name.charAt(0)}
        </span>
    );
}
