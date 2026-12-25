import {
    Button,
    cn,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyTitle,
    GlideMarker,
    SearchField,
    Toggle,
    ToggleGroup,
    ToggleGroupItem,
    useGlide,
    useScrollSpy,
} from '@ottabase/ui';
import { ScanSearch } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { answers, EXHIBITS, KIT } from './catalog';
import { ExhibitRow, loadExamples } from './ExhibitRow';
import { useHold, type Hold } from './hold';
import { ShopWindow } from './ShopWindow';

const HOLDS: { value: Hold; label: string }[] = [
    { value: 'rest', label: 'At rest' },
    { value: 'hover', label: 'Hover' },
    { value: 'focus', label: 'Focus' },
    { value: 'press', label: 'Press' },
];

/** What an address may name. Links inside the examples have hashes of their own, and those stay where they are. */
const PLACES = new Set([...KIT.map((group) => group.id), ...EXHIBITS.map((exhibit) => exhibit.id)]);

/** Stop following the target once the reader takes over, or after the page above it has had time to settle. */
const FOLLOW_MS = 2500;

/**
 * Scroll to an exhibit and stay on it while the ones around it load and change height. Any sign of the reader (a wheel,
 * a touch, a key) ends it.
 */
function follow(id: string, behavior: ScrollBehavior): () => void {
    const target = document.getElementById(id);
    if (!target) return () => {};
    const align = () => target.scrollIntoView({ behavior, block: 'start' });
    const watcher = new ResizeObserver(() => target.scrollIntoView({ behavior: 'instant', block: 'start' }));
    // After the gallery's own "every demo starts at its top"
    const start = requestAnimationFrame(() => requestAnimationFrame(align));
    const watch = window.setTimeout(() => watcher.observe(document.body), behavior === 'smooth' ? 700 : 60);
    const end = window.setTimeout(() => stop(), FOLLOW_MS);
    const signs = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;
    const stop = () => {
        cancelAnimationFrame(start);
        window.clearTimeout(watch);
        window.clearTimeout(end);
        watcher.disconnect();
        signs.forEach((sign) => window.removeEventListener(sign, stop));
    };
    signs.forEach((sign) => window.addEventListener(sign, stop, { passive: true }));
    return stop;
}

export function UiDemoPage() {
    const [query, setQuery] = useState('');
    const [hold, setHold] = useState<Hold>('rest');
    const [naming, setNaming] = useState(false);
    const results = useRef<HTMLDivElement>(null);
    const purposes = useGlide<HTMLElement>();
    const stop = useRef<() => void>(undefined);
    const [current] = useScrollSpy('[data-kit-group]', { offset: 200, rescanKey: query });
    useHold(hold);

    // The purpose being read stays in sight in the bar, which is wider than a phone
    useEffect(() => {
        const bar = purposes.current;
        const item = bar?.querySelector<HTMLElement>('[aria-current="true"]');
        if (!bar || !item || bar.scrollWidth <= bar.clientWidth) return;
        bar.scrollTo({ left: item.offsetLeft - (bar.clientWidth - item.offsetWidth) / 2, behavior: 'smooth' });
    }, [current, purposes]);

    const searching = query.trim() !== '';
    const found = useMemo(
        () => new Set(EXHIBITS.filter((exhibit) => answers(exhibit, query)).map((exhibit) => exhibit.id)),
        [query],
    );

    const go = useCallback((id: string, behavior: ScrollBehavior = 'smooth') => {
        setQuery('');
        // The address names the piece, so it can be sent to someone; the router's own state stays as it is
        window.history.replaceState(window.history.state, '', `#${id}`);
        stop.current?.();
        const near = document.getElementById(id)?.getBoundingClientRect().top ?? 0;
        const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        // Far away is a jump: nobody wants to watch sixty exhibits go by
        stop.current = follow(id, calm || Math.abs(near) > 4000 ? 'instant' : behavior);
    }, []);

    // Opened on a link to one piece, or the address changed under us
    useEffect(() => {
        const fromAddress = () => {
            const id = decodeURIComponent(window.location.hash.slice(1));
            if (PLACES.has(id)) go(id, 'instant');
        };
        fromAddress();
        window.addEventListener('hashchange', fromAddress);
        // Fetched while the shop window is being looked at
        const idle = window.setTimeout(() => void loadExamples(), 1200);
        return () => {
            window.removeEventListener('hashchange', fromAddress);
            window.clearTimeout(idle);
            stop.current?.();
        };
    }, [go]);

    const search = (next: string) => {
        // The results start under the bar, wherever the reader was
        if (next && !searching) results.current?.scrollIntoView({ behavior: 'instant', block: 'start' });
        setQuery(next);
    };

    return (
        <div className="flex flex-col">
            <div className="flex flex-col gap-12 pb-14">
                <DemoPageHeader description="A small shop, built with nothing else. Point at any part of it to learn its name, then take it from the list below." />
                <ShopWindow onGo={go} />
            </div>

            <div ref={results} className="-scroll-mt-5" />
            {/* While the rail is folded the field's row slides under the section's own bar and the purposes stay; while somebody is looking for
                a piece, both rows stay, below that bar */}
            <div
                className={cn(
                    'sticky top-[calc(var(--header-h)-0.1875rem)] z-20 -mx-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-b bg-card min-[90rem]:gap-x-5 px-4 py-2.5 sm:-mx-6 sm:px-6 md:-mx-10 md:px-10 lg:top-[var(--header-h)]',
                    searching && 'max-lg:top-[calc(var(--header-h)+2.8125rem)]',
                )}
            >
                <SearchField
                    label="Find a piece"
                    value={query}
                    onChange={search}
                    className="md:w-40 lg:w-52 xl:w-40 min-[90rem]:w-52"
                />
                <nav
                    ref={purposes}
                    aria-label="Purposes"
                    className="relative isolate order-last -mx-2 flex min-w-0 basis-full overflow-x-auto [scrollbar-width:none] xl:order-none xl:flex-1 xl:basis-0"
                >
                    <GlideMarker />
                    {KIT.map((group) => (
                        <a
                            key={group.id}
                            href={`#${group.id}`}
                            data-glide-item=""
                            aria-current={!searching && current === group.id ? 'true' : undefined}
                            onClick={(event) => {
                                event.preventDefault();
                                go(group.id);
                            }}
                            className="flex h-8 shrink-0 items-center rounded-md px-2.5 text-sm font-medium text-muted-foreground transition xl:max-[90rem]:px-2 duration-fast ease-theme hover:text-foreground aria-[current]:text-accent-foreground"
                        >
                            {group.name}
                        </a>
                    ))}
                </nav>
                <div className="ml-auto hidden items-center gap-2 md:flex">
                    <Toggle size="sm" title="Name parts" pressed={naming} onPressedChange={setNaming}>
                        <ScanSearch />
                        <span className="md:max-lg:sr-only xl:max-[90rem]:sr-only">Name parts</span>
                    </Toggle>
                    <ToggleGroup
                        type="single"
                        size="sm"
                        value={hold}
                        onValueChange={(value) => value && setHold(value as Hold)}
                        aria-label="Hold every control in one state"
                    >
                        {HOLDS.map((option) => (
                            <ToggleGroupItem key={option.value} value={option.value}>
                                {option.label}
                            </ToggleGroupItem>
                        ))}
                    </ToggleGroup>
                </div>
            </div>

            {!searching && <Index onGo={go} />}

            {/* Tall while searching, so a short answer still starts right under the bar */}
            <div data-hold={hold === 'rest' ? undefined : hold} className={cn(searching && 'min-h-dvh max-md:pt-11')}>
                {KIT.map((group) => (
                    <section
                        key={group.id}
                        id={group.id}
                        data-kit-group=""
                        aria-labelledby={`${group.id}-group`}
                        hidden={!group.exhibits.some((exhibit) => found.has(exhibit.id))}
                        className={cn('scroll-mt-6 pt-20 xl:scroll-mt-0 [&[hidden]]:hidden', searching && 'pt-0')}
                    >
                        <div className={cn('flex flex-col gap-2 pb-7', searching && 'sr-only')}>
                            <h2
                                id={`${group.id}-group`}
                                className="text-4xl font-semibold leading-none tracking-[-0.05em] sm:text-5xl"
                            >
                                {group.name}
                            </h2>
                            <p className="text-lg text-muted-foreground">{group.line}</p>
                        </div>
                        {group.exhibits.map((exhibit) => (
                            <ExhibitRow
                                key={exhibit.id}
                                exhibit={exhibit}
                                hidden={!found.has(exhibit.id)}
                                naming={naming}
                            />
                        ))}
                    </section>
                ))}
                {searching && found.size === 0 && (
                    <Empty variant="plain" className="py-24">
                        <EmptyTitle>Nothing is called “{query.trim()}”</EmptyTitle>
                        <EmptyDescription>Try what it does: “modal”, “prefix”, “loading”.</EmptyDescription>
                        <EmptyContent>
                            <Button variant="outline" onClick={() => setQuery('')}>
                                Show every piece
                            </Button>
                        </EmptyContent>
                    </Empty>
                )}
            </div>

            <p role="status" className="sr-only">
                {searching && `${found.size} ${found.size === 1 ? 'piece' : 'pieces'} found`}
            </p>
        </div>
    );
}

/** Every name on one sheet, by what it is for. */
function Index({ onGo }: { onGo: (id: string) => void }) {
    return (
        <nav aria-label="Every piece" className="flex flex-col pt-6">
            {KIT.map((group) => (
                <div
                    key={group.id}
                    className="grid gap-x-10 gap-y-2 border-b py-4 last:border-b-0 lg:grid-cols-[13rem_minmax(0,1fr)]"
                >
                    <h2 className="font-heading text-lg font-semibold leading-7 tracking-[-0.03em]">{group.name}</h2>
                    <ul className="flex flex-wrap gap-x-6 gap-y-1">
                        {group.exhibits.map((exhibit) => (
                            <li key={exhibit.id}>
                                <a
                                    href={`#${exhibit.id}`}
                                    onClick={(event) => {
                                        event.preventDefault();
                                        onGo(exhibit.id);
                                    }}
                                    className="link-line inline-flex min-h-7 items-center text-[0.9375rem] text-muted-foreground transition duration-fast ease-theme hover:text-foreground"
                                >
                                    {exhibit.name}
                                </a>
                            </li>
                        ))}
                    </ul>
                </div>
            ))}
        </nav>
    );
}
