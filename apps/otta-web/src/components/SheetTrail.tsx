import { Link, useSearch } from '@tanstack/react-router';
import type { ReactNode } from 'react';

interface SheetCrumb {
    label: string;
    /** A category's archive. Left out, the step is only a word. */
    category?: string;
}

const ROOTS = { blog: 'Blog', changelog: 'What’s new', legal: 'Legal' };

/**
 * The first line of every page you read but the front ones: the way back on the left, what you can do with the page on the
 * right. The steps are divided by the header trail's slanted hairline.
 */
export function SheetTrail({
    root = 'blog',
    crumbs = [],
    children,
}: {
    /** The front page this one belongs to */
    root?: keyof typeof ROOTS;
    crumbs?: SheetCrumb[];
    children?: ReactNode;
}) {
    const lang = (useSearch({ strict: false }) as { lang?: string }).lang;
    const search = lang ? { lang } : undefined;
    const step =
        'rounded-md px-2 py-1.5 text-muted-foreground transition duration-fast ease-theme hover:bg-secondary hover:text-foreground';
    return (
        <div className="flex min-h-9 items-center justify-between gap-4">
            <nav aria-label="Breadcrumb" className="-ml-2 min-w-0">
                <ol className="flex min-w-0 items-center text-sm font-medium">
                    <li>
                        <Link to={`/${root}` as never} search={search as never} className={step}>
                            {ROOTS[root]}
                        </Link>
                    </li>
                    {crumbs.map((crumb) => (
                        <li key={crumb.label} className="flex min-w-0 items-center">
                            <span aria-hidden="true" className="mx-1 h-4 w-px shrink-0 rotate-[18deg] bg-input" />
                            {crumb.category ? (
                                <Link
                                    to="/blog/category/$slug"
                                    params={{ slug: crumb.category }}
                                    search={search}
                                    className={`${step} truncate`}
                                >
                                    {crumb.label}
                                </Link>
                            ) : (
                                <span className="truncate px-2 py-1.5">{crumb.label}</span>
                            )}
                        </li>
                    ))}
                </ol>
            </nav>
            {children && <div className="flex shrink-0 items-center gap-1">{children}</div>}
        </div>
    );
}
