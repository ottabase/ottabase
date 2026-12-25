import { Link } from '@tanstack/react-router';
import { ArrowUpRight } from 'lucide-react';
import type { ElementType, ReactNode } from 'react';

/**
 * A readable list of places to go: one group per line, its name on the left, its places in two columns on the right.
 * The demo gallery and the admin overview are both one of these.
 */
export function DirectoryGroup({ id, label, children }: { id: string; label: string; children: ReactNode }) {
    return (
        <section
            aria-labelledby={`directory-${id}`}
            className="grid grid-cols-1 gap-x-10 gap-y-4 border-t py-8 last:pb-0 lg:grid-cols-[11rem_minmax(0,1fr)]"
        >
            <h2 id={`directory-${id}`} className="text-lg font-semibold leading-snug tracking-[-0.025em] lg:pt-2">
                {label}
            </h2>
            <ul className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">{children}</ul>
        </section>
    );
}

export interface DirectoryRowProps {
    to: string;
    icon: ElementType<{ className?: string }>;
    label: string;
    description?: string;
    /** Beside the name: a badge, a lock. */
    mark?: ReactNode;
    /** Opens in a new tab. */
    external?: boolean;
}

export function DirectoryRow({ to, icon: Icon, label, description, mark, external }: DirectoryRowProps) {
    return (
        <li>
            <Link
                to={to}
                target={external ? '_blank' : undefined}
                className="group -mx-3 flex min-h-14 items-start gap-3.5 rounded-lg px-3 py-2 transition duration-fast ease-theme hover:bg-accent"
            >
                <Icon className="draw-line mt-[3px] size-[1.125rem] shrink-0 text-primary" />
                <span className="flex min-w-0 flex-1 flex-col">
                    <span className="flex flex-wrap items-center gap-x-2 text-[0.9375rem] font-medium group-hover:text-accent-foreground">
                        {label}
                        {mark}
                        {external && <ArrowUpRight className="size-3.5 text-faint-foreground" />}
                    </span>
                    {description && (
                        <span className="text-[0.8125rem] leading-snug text-muted-foreground">{description}</span>
                    )}
                </span>
            </Link>
        </li>
    );
}
