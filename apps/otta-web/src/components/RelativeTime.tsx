import { formatDateForUser, relativeTime } from '@ottabase/utils/timezone';
import { useEffect, useState } from 'react';

/**
 * A moment, said the way a person would, with the exact time on hover and for a copy. The one way a list shows when
 * something happened. It keeps itself true while it is on screen.
 */
export function RelativeTime({
    value,
    fallback = 'Never',
    className,
}: {
    value: string | number | Date | null | undefined;
    fallback?: string;
    className?: string;
}) {
    const [, tick] = useState(0);
    useEffect(() => {
        const timer = window.setInterval(() => tick((n) => n + 1), 60_000);
        return () => window.clearInterval(timer);
    }, []);

    if (value === null || value === undefined || Number.isNaN(new Date(value).getTime())) {
        return <span className={className}>{fallback}</span>;
    }
    const date = new Date(value);
    return (
        <time dateTime={date.toISOString()} title={formatDateForUser(date, 'datetime')} className={className}>
            {relativeTime(date)}
        </time>
    );
}
