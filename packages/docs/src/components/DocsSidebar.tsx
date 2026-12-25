import { GlideMarker, SearchField, useGlide } from '@ottabase/ui';
import { sanitizeUrl } from '@ottabase/utils/sanitize';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { DocsConfig, DocsSearch, DocsSearchHit, DocsTheme } from '../types';
import { findPageBySlug, headingId, listPages, organizePages } from '../utils';
import { DocLink } from './DocLink';

export interface DocsSidebarProps {
    config: DocsConfig;
    activeSlug?: string;
    searchQuery: string;
    onSearchChange: (query: string) => void;
    /** `headingId` is set when a full-text hit should open its page at that heading. */
    onNavigate: (slug: string, headingId?: string) => void;
    /** A page's address. Given, the rows are links that open in a new tab like any other; without it, buttons. */
    hrefFor?: (slug: string) => string;
    /** The name of the page that lists them all, shown first. Its slug is ''. */
    homeLabel?: string;
    currentTheme?: DocsTheme;
    onThemeChange?: (theme: DocsTheme) => void;
}

/** Each density as the page would set its lines: closer, even, further apart. */
const THEMES: { theme: DocsTheme; label: string; lines: string }[] = [
    { theme: 'compact', label: 'Compact', lines: 'M3 5h12M3 9h12M3 13h12' },
    { theme: 'standard', label: 'Standard', lines: 'M3 4h12M3 9h12M3 14h12' },
    { theme: 'spacious', label: 'Spacious', lines: 'M3 3h12M3 9h12M3 15h12' },
];

/** Full-text search is metered: wait for a real query and for typing to stop. */
const SEARCH_MIN_CHARS = 3;
const SEARCH_DEBOUNCE_MS = 400;

interface RemoteSearchState {
    status: 'idle' | 'loading' | 'done' | 'error';
    hits: DocsSearchHit[];
}

const IDLE: RemoteSearchState = { status: 'idle', hits: [] };

/** Debounced `config.search`: one call per pause in typing, the previous one aborted. */
function useRemoteSearch(search: DocsSearch | undefined, query: string): RemoteSearchState {
    const [state, setState] = useState<RemoteSearchState>(IDLE);
    // Held in a ref so a config rebuilt on every render does not re-fire the (metered) search.
    const searchRef = useRef(search);
    searchRef.current = search;
    const enabled = Boolean(search);

    useEffect(() => {
        if (!enabled || query.length < SEARCH_MIN_CHARS) {
            setState(IDLE);
            return;
        }
        // Keep the previous hits on screen while the next query settles, so the list does not flicker.
        setState((prev) => ({ status: 'loading', hits: prev.hits }));
        const controller = new AbortController();
        const timer = setTimeout(() => {
            const run = searchRef.current;
            if (!run) return;
            run(query, controller.signal).then(
                (hits) => {
                    if (!controller.signal.aborted) setState({ status: 'done', hits });
                },
                () => {
                    // An aborted call is a superseded query, not a failure.
                    if (!controller.signal.aborted) setState({ status: 'error', hits: [] });
                },
            );
        }, SEARCH_DEBOUNCE_MS);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [enabled, query]);

    return state;
}

/** The rail: a filter, every page under its group with one marker travelling between them, and the reading size. */
export const DocsSidebar = memo(function DocsSidebar({
    config,
    activeSlug,
    searchQuery,
    onSearchChange,
    onNavigate,
    hrefFor,
    homeLabel,
    currentTheme,
    onThemeChange,
}: DocsSidebarProps) {
    const query = searchQuery.trim().toLowerCase();
    const slugs = useMemo(
        () => new Map(listPages(config.sources).map(({ page, slug }) => [page, slug])),
        [config.sources],
    );
    const activePage = useMemo(
        () => (activeSlug ? findPageBySlug(config.sources, activeSlug) : undefined),
        [config.sources, activeSlug],
    );
    const groups = useMemo(() => {
        const all = organizePages(config.sources);
        if (!query) return all;
        const words = query.split(/\s+/);
        return all
            .map((group) => ({
                ...group,
                pages: group.pages.filter((page) => {
                    const text = `${page.title} ${page.slug} ${page.description ?? ''}`.toLowerCase();
                    return words.every((word) => text.includes(word));
                }),
            }))
            .filter((group) => group.pages.length > 0);
    }, [config.sources, query]);

    const remote = useRemoteSearch(config.search, searchQuery.trim());
    const showRemote = remote.status !== 'idle';
    const remoteHits = remote.hits.filter((hit) => hit.slug || hit.href);

    const glide = useGlide<HTMLDivElement>();
    const scroller = useRef<HTMLDivElement>(null);

    // The current page is always in view, moved only when it is out of sight
    useEffect(() => {
        const box = scroller.current;
        const item = box?.querySelector<HTMLElement>('[aria-current="page"]');
        if (!box || !item) return;
        const frame = box.getBoundingClientRect();
        const row = item.getBoundingClientRect();
        if (row.top < frame.top + 24 || row.bottom > frame.bottom - 24) {
            box.scrollTop += row.top - frame.top - frame.height / 2 + row.height / 2;
        }
    }, [activePage]);

    // A new query starts at the top of its answers
    useEffect(() => {
        if (query && scroller.current) scroller.current.scrollTop = 0;
    }, [query]);

    return (
        <div className="otta-docs-rail">
            <div
                className="otta-docs-rail-search"
                onKeyDown={(event) => {
                    // Enter in the field opens the first match
                    if (event.key !== 'Enter' || !query || !(event.target instanceof HTMLInputElement)) return;
                    event.preventDefault();
                    scroller.current?.querySelector<HTMLElement>('[data-glide-item]')?.click();
                }}
            >
                <SearchField
                    label="Search documentation"
                    placeholder="Find a page"
                    value={searchQuery}
                    onChange={onSearchChange}
                    className="h-8 sm:w-full [&_input]:text-[0.8125rem]"
                />
            </div>

            <div ref={scroller} className="otta-docs-rail-list">
                <div ref={glide} className="otta-docs-rail-rows">
                    <GlideMarker variant="rail" />
                    {homeLabel && !query && (
                        <DocLink
                            slug=""
                            hrefFor={hrefFor}
                            onNavigate={onNavigate}
                            className="otta-docs-nav-link"
                            aria-current={activeSlug ? undefined : 'page'}
                            data-glide-item=""
                        >
                            {homeLabel}
                        </DocLink>
                    )}
                    {groups.map((group) => (
                        <section key={group.label} aria-label={group.label}>
                            <p className="otta-docs-nav-group-label">{group.label}</p>
                            <ul>
                                {group.pages.map((page) => {
                                    const slug = slugs.get(page)!;
                                    return (
                                        <li key={slug}>
                                            <DocLink
                                                slug={slug}
                                                hrefFor={hrefFor}
                                                onNavigate={onNavigate}
                                                className="otta-docs-nav-link"
                                                aria-current={page === activePage ? 'page' : undefined}
                                                data-glide-item=""
                                            >
                                                {page.title}
                                            </DocLink>
                                        </li>
                                    );
                                })}
                            </ul>
                        </section>
                    ))}

                    {groups.length === 0 && !showRemote && (
                        <p className="otta-docs-search-status">No page is called “{searchQuery.trim()}”.</p>
                    )}

                    {/* Full-text hits (config.search), under the title matches */}
                    {showRemote && (
                        <div
                            className="otta-docs-search-results"
                            aria-live="polite"
                            aria-busy={remote.status === 'loading'}
                        >
                            <p className="otta-docs-nav-group-label">Found in the text</p>
                            {remoteHits.length > 0 ? (
                                <ul>
                                    {remoteHits.map((hit, i) => {
                                        const label = (
                                            <>
                                                <span className="otta-docs-search-hit-title">
                                                    {hit.title}
                                                    {hit.heading && hit.heading !== hit.title
                                                        ? ` › ${hit.heading}`
                                                        : ''}
                                                </span>
                                                {hit.excerpt && (
                                                    <span className="otta-docs-search-hit-excerpt">{hit.excerpt}</span>
                                                )}
                                            </>
                                        );
                                        return (
                                            <li key={`${hit.slug ?? hit.href}-${i}`}>
                                                {hit.slug ? (
                                                    <DocLink
                                                        slug={hit.slug}
                                                        heading={hit.heading ? headingId(hit.heading) : undefined}
                                                        hrefFor={hrefFor}
                                                        onNavigate={onNavigate}
                                                        className="otta-docs-nav-link otta-docs-search-hit"
                                                        data-glide-item=""
                                                    >
                                                        {label}
                                                    </DocLink>
                                                ) : (
                                                    <a
                                                        href={sanitizeUrl(hit.href)}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="otta-docs-nav-link otta-docs-search-hit"
                                                        data-glide-item=""
                                                    >
                                                        {label}
                                                    </a>
                                                )}
                                            </li>
                                        );
                                    })}
                                </ul>
                            ) : (
                                <p className="otta-docs-search-status">
                                    {remote.status === 'loading'
                                        ? 'Searching…'
                                        : remote.status === 'error'
                                          ? 'Text search is unavailable right now.'
                                          : 'No matches in the text.'}
                                </p>
                            )}
                        </div>
                    )}
                </div>
            </div>

            {currentTheme != null && onThemeChange && (
                <div className="otta-docs-rail-foot">
                    <span aria-hidden="true">Reading size</span>
                    <div className="otta-docs-theme-switcher" role="group" aria-label="Layout density">
                        {THEMES.map(({ theme, label, lines }) => (
                            <button
                                key={theme}
                                type="button"
                                title={label}
                                aria-label={label}
                                aria-pressed={currentTheme === theme}
                                onClick={() => onThemeChange(theme)}
                            >
                                <svg viewBox="0 0 18 18" aria-hidden="true">
                                    <path d={lines} />
                                </svg>
                            </button>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
});
