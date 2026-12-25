import { ADMIN_NAV_GROUPS } from '@/ottabase/config/admin-nav';
import { getNavLinks } from '@/ottabase/components/layout/layout.constants';
import { DEMO_ITEMS } from '@/pages/demo/demoItems'; // otta:only demo
import {
    Breadcrumb,
    BreadcrumbEllipsis,
    BreadcrumbItem,
    BreadcrumbLink,
    BreadcrumbList,
    BreadcrumbPage,
    BreadcrumbSeparator,
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@ottabase/ui';
import { Link, useRouterState } from '@tanstack/react-router';
import { Home } from 'lucide-react';
import { Fragment, useMemo, type ReactNode } from 'react';

interface Step {
    label: string;
    path: string;
}

/** Names for addresses that no list of pages names: `'/reports/q3': 'Third quarter'`. */
const ROUTE_LABELS: Record<string, string> = {};

/** Short names that are not written as a plain word. */
const WORDS: Record<string, string> = { api: 'API', d1: 'D1', kv: 'KV', r2: 'R2', ui: 'UI', ai: 'AI', i18n: 'i18n' };

/** What a page is called in the navigation is what it is called here. */
function pageNames(): Map<string, string> {
    const names = new Map(Object.entries(ROUTE_LABELS));
    for (const group of ADMIN_NAV_GROUPS) for (const item of group.items) names.set(item.href, item.title);
    for (const item of DEMO_ITEMS) names.set(item.to, item.label); // otta:only demo
    for (const link of getNavLinks()) names.set(link.to, link.label);
    return names;
}

/** "two-day_sourdough" reads "Two day sourdough". */
function wordsOf(segment: string): string {
    const words = segment.split(/[-_]/).map((word) => WORDS[word] ?? word);
    return words.join(' ').replace(/^[a-z]/, (letter) => (WORDS[segment] ? letter : letter.toUpperCase()));
}

function stepsOf(pathname: string): Step[] {
    const names = pageNames();
    const parts = pathname.split('/').filter(Boolean);
    return [
        { label: 'Home', path: '/' },
        ...parts.map((part, index) => {
            const path = `/${parts.slice(0, index + 1).join('/')}`;
            return { label: names.get(path) ?? wordsOf(part), path };
        }),
    ];
}

interface BreadcrumbsProps {
    className?: string;
    /** Show the first step as a house instead of the word. */
    homeIcon?: boolean;
    /** The most steps to show. The first one and the last ones stay, the rest folds into a menu. 0 shows them all. */
    maxItems?: number;
    /** What stands between two steps. */
    separator?: ReactNode;
}

/** The way back, worked out from the address. Pages in the navigation lend their names, the rest is read from the path. */
export function Breadcrumbs({ className, homeIcon = false, maxItems = 0, separator }: BreadcrumbsProps) {
    const pathname = useRouterState().location.pathname;
    const steps = useMemo(() => stepsOf(pathname), [pathname]);
    const fold = maxItems > 0 && steps.length > maxItems ? steps.length - Math.max(2, maxItems) : 0;
    const folded = steps.slice(1, 1 + fold);
    const shown = [steps[0], ...steps.slice(1 + fold)];
    const between = <BreadcrumbSeparator>{separator}</BreadcrumbSeparator>;

    return (
        <Breadcrumb className={className}>
            <BreadcrumbList>
                {shown.map((step, index) => {
                    const words =
                        homeIcon && step.path === '/' ? (
                            <>
                                <Home className="size-3.5" aria-hidden="true" />
                                <span className="sr-only">Home</span>
                            </>
                        ) : (
                            step.label
                        );
                    return (
                        <Fragment key={step.path}>
                            {index > 0 && between}
                            {index === 1 && folded.length > 0 && (
                                <>
                                    <BreadcrumbItem>
                                        <DropdownMenu>
                                            <DropdownMenuTrigger
                                                aria-label={`Show ${folded.length} more`}
                                                className="rounded-md transition duration-fast ease-theme hover:bg-secondary hover:text-foreground"
                                            >
                                                <BreadcrumbEllipsis className="size-6" />
                                            </DropdownMenuTrigger>
                                            <DropdownMenuContent align="start">
                                                {folded.map((hidden) => (
                                                    <DropdownMenuItem key={hidden.path} asChild>
                                                        <Link to={hidden.path}>{hidden.label}</Link>
                                                    </DropdownMenuItem>
                                                ))}
                                            </DropdownMenuContent>
                                        </DropdownMenu>
                                    </BreadcrumbItem>
                                    {between}
                                </>
                            )}
                            <BreadcrumbItem>
                                {index === shown.length - 1 ? (
                                    <BreadcrumbPage>{words}</BreadcrumbPage>
                                ) : (
                                    <BreadcrumbLink asChild>
                                        {/* exact: the router marks every ancestor as the current page otherwise */}
                                        <Link to={step.path} activeOptions={{ exact: true }}>
                                            {words}
                                        </Link>
                                    </BreadcrumbLink>
                                )}
                            </BreadcrumbItem>
                        </Fragment>
                    );
                })}
            </BreadcrumbList>
        </Breadcrumb>
    );
}
