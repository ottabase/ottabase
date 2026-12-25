import { GlideMarker, useGlide } from '@ottabase/ui';
import type { ReactNode } from 'react';

/** Rows with one marker between them: it rests on the current page and follows the pointer. */
export function GlideList({
    as: Tag = 'div',
    variant = 'pill',
    label,
    className = '',
    children,
}: {
    as?: 'div' | 'nav';
    variant?: 'pill' | 'rail';
    label?: string;
    className?: string;
    children: ReactNode;
}) {
    const glide = useGlide<HTMLDivElement>();
    return (
        <Tag ref={glide} aria-label={label} className={`relative isolate ${className}`}>
            <GlideMarker variant={variant} />
            {children}
        </Tag>
    );
}
