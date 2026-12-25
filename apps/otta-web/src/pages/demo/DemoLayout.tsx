import { RailFilter, RailHeading, RailLink, RailList, SectionShell } from '@/components/SectionShell';
import { Link, Outlet, useLocation } from '@tanstack/react-router';
import { ArrowLeft, ArrowRight, LayoutGrid } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { demoAt, DEMO_GROUPS, DEMO_ITEMS, DEMOS_IN_ORDER, type DemoItem } from './demoItems';
import './demo.css';

function DemoRail({ current, onNavigate }: { current: string | undefined; onNavigate?: () => void }) {
    const [search, setSearch] = useState('');
    const query = search.trim().toLowerCase();
    const groups = useMemo(
        () =>
            DEMO_GROUPS.map((group) => ({
                ...group,
                items: DEMO_ITEMS.filter(
                    (item) =>
                        item.group === group.id &&
                        (!query ||
                            item.label.toLowerCase().includes(query) ||
                            item.description.toLowerCase().includes(query) ||
                            group.label.toLowerCase().includes(query)),
                ),
            })).filter((group) => group.items.length > 0),
        [query],
    );

    return (
        <>
            <RailFilter label="Filter demos" value={search} onChange={setSearch} />
            <RailList>
                {!query && (
                    <RailLink to="/demo" current={!current} icon={LayoutGrid} onNavigate={onNavigate}>
                        All demos
                    </RailLink>
                )}
                {groups.map((group) => (
                    <div key={group.id} className="flex flex-col gap-px">
                        <RailHeading>{group.label}</RailHeading>
                        {group.items.map((item) => (
                            <RailLink
                                key={item.to}
                                to={item.to}
                                current={item.to === current}
                                // A chapter's pages are set in under its name; found by the filter, they stand alone
                                icon={item.parent && !query ? undefined : item.icon}
                                className={item.parent && !query ? 'pl-[2.375rem] font-normal' : undefined}
                                onNavigate={onNavigate}
                            >
                                {item.label}
                            </RailLink>
                        ))}
                    </div>
                ))}
                {query && groups.length === 0 && (
                    <p className="px-3 py-2 text-sm text-muted-foreground">No demos match</p>
                )}
            </RailList>
        </>
    );
}

/** The way on, at the end of every demo: the next one is the row below it in the rail. */
function NextDemos({ item }: { item: DemoItem }) {
    const at = DEMOS_IN_ORDER.indexOf(item);
    const previous = DEMOS_IN_ORDER[at - 1];
    const next = DEMOS_IN_ORDER[at + 1];
    return (
        <nav aria-label="More demos" className="mt-20 grid gap-3 border-t pt-6 sm:grid-cols-2">
            {previous ? (
                <Link to={previous.to} className="group flex flex-col gap-1 rounded-lg py-2">
                    <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                        <ArrowLeft className="size-4 transition duration-normal ease-theme group-hover:-translate-x-1" />
                        Previous
                    </span>
                    <span className="font-heading text-lg font-semibold tracking-[-0.03em]">{previous.label}</span>
                </Link>
            ) : (
                <span />
            )}
            {next && (
                <Link to={next.to} className="group flex flex-col gap-1 rounded-lg py-2 sm:items-end">
                    <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                        Next
                        <ArrowRight className="size-4 transition duration-normal ease-theme group-hover:translate-x-1" />
                    </span>
                    <span className="font-heading text-lg font-semibold tracking-[-0.03em]">{next.label}</span>
                </Link>
            )}
        </nav>
    );
}

export function DemoLayout() {
    const { pathname } = useLocation();

    useEffect(() => {
        // Every demo starts at its top. The window is the only scroller here.
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    }, [pathname]);

    // The longest match only: /demo/cloudflare stays quiet while /demo/cloudflare/ai is open.
    const item = useMemo(() => demoAt(pathname), [pathname]);

    return (
        <SectionShell
            label="Demos"
            current={item?.label ?? 'All demos'}
            rail={(onNavigate) => <DemoRail current={item?.to} onNavigate={onNavigate} />}
        >
            <div className="otta-demo pb-12">
                <Outlet />
                {item && <NextDemos item={item} />}
            </div>
        </SectionShell>
    );
}
