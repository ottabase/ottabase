import type { ReactNode } from 'react';

/**
 * The chart as a table, for a screen reader. The box around it is what is hidden: a table does not take the one pixel
 * `sr-only` gives it, it stays as wide as its columns, and a chart of five series would widen a phone's page.
 */
export function SrTable({ caption, children }: { caption?: ReactNode; children: ReactNode }) {
    return (
        <div className="sr-only">
            <table>
                {caption && <caption>{caption}</caption>}
                {children}
            </table>
        </div>
    );
}
