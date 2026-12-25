/** Small drawings more than one block uses. Strokes, on a 24px grid, in the text's own colour. */
import type { ReactNode, SVGProps } from 'react';

export function Icon({ children, ...props }: SVGProps<SVGSVGElement> & { children: ReactNode }) {
    return (
        <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            {...props}
        >
            {children}
        </svg>
    );
}

export type StarFill = 'full' | 'half' | 'empty';

const STAR = 'M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9z';

/** One star. Half is a full star with its right side in the empty colour, so the row keeps one outline. */
export function Star({ fill, className = '' }: { fill: StarFill; className?: string }) {
    return (
        <svg viewBox="0 0 24 24" className={`otta-star ${className}`.trim()} data-fill={fill} aria-hidden="true">
            {fill === 'half' ? (
                <>
                    <path d={STAR} fill="hsl(var(--input, var(--border)))" />
                    <path d={STAR} fill="currentColor" style={{ clipPath: 'inset(0 50% 0 0)' }} />
                </>
            ) : (
                <path d={STAR} fill="currentColor" stroke="currentColor" strokeWidth="1" strokeLinejoin="round" />
            )}
        </svg>
    );
}
