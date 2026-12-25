'use client';

// Launch's two drawings. Client components only so that a page's server payload carries one line for
// each instead of every bar: what they draw is in the served HTML either way.

import type { CSSProperties } from 'react';

/** The climbing bars. Ornament: hidden from assistive technology, and it never sits under text. */
export function Climb({
    bars = 26,
    className = 'flex',
    style,
}: {
    bars?: number;
    className?: string;
    style?: CSSProperties;
}) {
    return (
        <div aria-hidden className={`otl-climb ${className}`} style={style}>
            {Array.from({ length: bars }, (_, i) => {
                const t = i / (bars - 1);
                return (
                    <i
                        key={i}
                        style={
                            {
                                '--i': i,
                                '--h': `${(2 + 98 * t ** 2.6).toFixed(1)}%`,
                                '--m': `${Math.round(10 + 90 * t ** 1.6)}%`,
                            } as CSSProperties
                        }
                    />
                );
            })}
        </div>
    );
}

/** A feature's place in the list, drawn: as many bars as there are features, this one filled in. */
export function Step({ index, of }: { index: number; of: number }) {
    return (
        <span aria-hidden className="flex h-9 items-end gap-[3px]">
            {Array.from({ length: of }, (_, i) => (
                <span
                    key={i}
                    className={`w-[7px] rounded-[1.5px] ${i === index ? 'bg-primary' : 'bg-[color-mix(in_oklab,hsl(var(--foreground))_14%,hsl(var(--background)))]'}`}
                    style={{ height: `${Math.round(24 + (76 * (i + 1)) / of)}%` }}
                />
            ))}
        </span>
    );
}
