import { Button, Sheet, SheetContent, SheetTitle, SheetTrigger, Skeleton, useClipboard } from '@ottabase/ui';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { DocPage, DocsConfig, DocsTheme } from '../types';
import { extractToc, findPageBySlug, listPages, resolveDocPath, similarPages, toRepoPath } from '../utils';
import { DocLink, wantsNewTab } from './DocLink';
import { DocsSidebar } from './DocsSidebar';
import type { InlineContext } from './Inline';
import { goToHeading, MarkdownRenderer, plainLinks, TableOfContents } from './MarkdownRenderer';

const STORAGE_KEY = 'ottabase.docs.theme';
const THEMES: DocsTheme[] = ['compact', 'standard', 'spacious'];

/**
 * Where the reader was on each page they left by a link, by the step of the browser's history it was. A router gives each
 * step a state of its own, so going back finds it and a new visit to the same page does not. Kept outside the component:
 * a router may mount it anew between the landing page and the others.
 */
const left = new Map<string, { slug: string; top: number }>();
const step = () => (window.history.state ? JSON.stringify(window.history.state) : undefined);

export interface DocsLayoutProps {
    /** Docs configuration with sources and pages */
    config: DocsConfig;
    /** Current active slug (controlled by parent routing) */
    activeSlug?: string;
    /** Callback when user navigates to a different page */
    onNavigate?: (slug: string) => void;
    /** A page's address. Given, every way to a page is a real link; without it, a button. */
    hrefFor?: (slug: string) => string;
    /** What stands on the sheet when no page is chosen. Without it, the first page does. */
    home?: ReactNode;
    /**
     * What stands on the sheet when no page is at the address. `suggestions` is the list of pages with a similar name, or
     * null when none is close: put it under your own words. Without it, a plain notice does.
     */
    notFound?: (at: { slug: string; suggestions: ReactNode }) => ReactNode;
    /** What the whole of it is called: names the navigation and titles the phone menu. */
    label?: string;
    /** Additional class name */
    className?: string;
}

interface Shown {
    page: DocPage;
    /** Left out when the page could not be loaded */
    content?: string;
}

/**
 * The page's text. While the next one loads the last stays on screen, and an answer that arrives late, for a page the
 * reader has already left, is dropped.
 */
function useDocContent(page: DocPage | undefined) {
    const [loaded, setLoaded] = useState<Shown | null>(null);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        if (!page || typeof page.content === 'string') {
            // Nothing to hold on to: the next page must not come in over one from before
            setLoaded(null);
            return;
        }
        let left = false;
        page.content().then(
            (mod) => {
                if (!left) setLoaded({ page, content: typeof mod === 'string' ? mod : mod.default });
            },
            (error: unknown) => {
                if (left) return;
                console.error('Failed to load markdown', error);
                setLoaded({ page });
            },
        );
        return () => {
            left = true;
        };
    }, [page, attempt]);

    const own = useMemo(
        () => (page && typeof page.content === 'string' ? { page, content: page.content } : null),
        [page],
    );
    const retry = useCallback(() => {
        setLoaded(null);
        setAttempt((count) => count + 1);
    }, []);
    const shown = page ? (own ?? loaded) : null;
    return { shown, loading: Boolean(page) && shown?.page !== page, retry };
}

/**
 * Documentation in the frame the rest of the app uses: the rail on the tinted frame, the page on a sheet with one
 * rounded corner, and beside it the page's own sections on a line that follows the reader.
 */
export function DocsLayout({
    config,
    activeSlug,
    onNavigate,
    hrefFor,
    home,
    notFound,
    label = 'Docs',
    className = '',
}: DocsLayoutProps) {
    const { sources, sourceUrl, resolveImage } = config;
    const [searchQuery, setSearchQuery] = useState('');
    const [menuOpen, setMenuOpen] = useState(false);
    const [theme, setTheme] = useState<DocsTheme | null>(null);
    const sheet = useRef<HTMLDivElement>(null);
    // A full-text hit's heading, or a link's, scrolled to once its page is rendered.
    const [pending, setPending] = useState<{ page: DocPage; id: string; here: boolean } | null>(null);

    useEffect(() => {
        const stored = window.localStorage.getItem(STORAGE_KEY) as DocsTheme | null;
        if (stored && THEMES.includes(stored)) setTheme(stored);
    }, []);

    const handleThemeChange = useCallback((next: DocsTheme) => {
        setTheme(next);
        window.localStorage.setItem(STORAGE_KEY, next);
    }, []);

    const pages = useMemo(() => listPages(sources), [sources]);
    const activePage = useMemo(() => {
        if (activeSlug) return findPageBySlug(sources, activeSlug);
        return home ? undefined : pages[0]?.page;
    }, [sources, activeSlug, home, pages]);
    const { shown, loading, retry } = useDocContent(activePage);
    const shownPage = shown?.page;

    const place = useRef('');
    place.current = activeSlug ?? '';
    const handleNavigate = useCallback(
        (slug: string, heading?: string) => {
            setMenuOpen(false);
            const target = heading ? findPageBySlug(sources, slug) : undefined;
            setPending(target && heading ? { page: target, id: heading, here: target === shownPage } : null);
            onNavigate?.(slug);
        },
        [onNavigate, sources, shownPage],
    );

    // A new page starts at its top, or at the heading its address names; one the reader goes back to, where it was left.
    // Only once the page is on screen: the one before it may have a heading with the same id.
    const arrived = useRef(false);
    const linked = Boolean(hrefFor);
    useLayoutEffect(() => {
        if (!shownPage && !home) return;
        // Where pages have no address of their own, a hash belongs to the page the visitor came in on
        const hash = linked || !arrived.current ? window.location.hash : '';
        arrived.current = true;
        const was = left.get(step() ?? '');
        const before = was?.slug === place.current ? was.top : 0;
        if (!(hash && shownPage && goToHeading(hash, false))) {
            window.scrollTo({ top: before, behavior: 'instant' });
        }
        const el = sheet.current;
        if (!el || typeof el.animate !== 'function') return;
        if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
        el.animate([{ opacity: 0, translate: '0 8px' }, { opacity: 1 }], {
            duration: 360,
            easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
        });
    }, [shownPage, home, linked]);

    // Repeated headings land on the first.
    useEffect(() => {
        if (!pending || shownPage !== pending.page) return;
        // Travels there on the page being read, and opens at it on any other
        goToHeading(pending.id, pending.here);
        setPending(null);
    }, [pending, shownPage]);

    // The address moved to another heading of the page that is already here (back, forward, an edited address)
    useEffect(() => {
        const follow = () => {
            if (window.location.hash) goToHeading(window.location.hash);
        };
        window.addEventListener('hashchange', follow);
        return () => window.removeEventListener('hashchange', follow);
    }, []);

    const links = useMemo<InlineContext | undefined>(() => {
        if (!shownPage) return undefined;
        return {
            link: (href) => {
                const found = resolveDocPath(sources, shownPage, href);
                if (!found) return plainLinks.link(href);
                if (found.slug !== undefined) {
                    const { slug, hash } = found;
                    return {
                        href: `${hrefFor?.(slug) ?? ''}${hash}` || '#',
                        onClick: (event) => {
                            if (hrefFor && wantsNewTab(event)) return;
                            event.preventDefault();
                            handleNavigate(slug, hash ? decodeURIComponent(hash.slice(1)) : undefined);
                        },
                    };
                }
                return { href: sourceUrl && `${sourceUrl}/${found.path}${found.hash}`, external: true };
            },
            image: (src) => {
                const found = resolveDocPath(sources, shownPage, src);
                return found ? resolveImage?.(found.path) : src;
            },
        };
    }, [sources, shownPage, hrefFor, handleNavigate, sourceUrl, resolveImage]);

    const at = pages.findIndex((entry) => entry.page === activePage);
    const previous = at > 0 ? pages[at - 1] : undefined;
    const next = at >= 0 ? pages[at + 1] : undefined;
    const density = theme ?? config.theme ?? 'standard';
    const content = shown?.content;
    const headings = useMemo(() => (content ? extractToc(content).length : 0), [content]);

    const rail = (
        <DocsSidebar
            config={config}
            activeSlug={activeSlug ?? (home ? undefined : pages[0]?.slug)}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            onNavigate={handleNavigate}
            hrefFor={hrefFor}
            homeLabel={home ? `All ${label.toLowerCase()}` : undefined}
            currentTheme={density}
            onThemeChange={handleThemeChange}
        />
    );
    const similar = activeSlug && !activePage ? similarPages(sources, activeSlug) : [];
    const suggestions =
        similar.length > 0 ? <Suggestions pages={similar} hrefFor={hrefFor} onNavigate={handleNavigate} /> : null;
    const aside = (goTo?: (id: string) => void) =>
        shown && content ? (
            <>
                {headings > 1 && <TableOfContents content={content} onItemClick={goTo} />}
                <PageTools page={shown.page} content={content} sourceUrl={sourceUrl} />
            </>
        ) : null;

    return (
        <div
            className={`otta-docs-layout otta-docs-theme-${density} ${className}`.trim()}
            onClickCapture={() => {
                const here = step();
                if (here) left.set(here, { slug: place.current, top: window.scrollY });
            }}
        >
            <aside className="otta-docs-sidebar">
                <nav aria-label={label}>{rail}</nav>
            </aside>

            <div className="otta-docs-bar">
                <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
                    <SheetTrigger asChild>
                        <Button variant="ghost" className="otta-docs-bar-menu h-11 justify-start gap-2 px-2 text-sm">
                            <span className="otta-docs-bar-label">{label}</span>
                            <span aria-hidden="true" className="otta-docs-bar-stroke" />
                            <span className="otta-docs-bar-current">
                                {activePage?.title ?? (activeSlug ? 'No such page' : 'All pages')}
                            </span>
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                                <path d="m6 9 6 6 6-6" />
                            </svg>
                        </Button>
                    </SheetTrigger>
                    <SheetContent
                        side="left"
                        aria-describedby={undefined}
                        // Escape empties a filter that has text in it, and only then closes the panel
                        onEscapeKeyDown={(event) => {
                            const field = document.activeElement;
                            if (field instanceof HTMLInputElement && field.value) event.preventDefault();
                        }}
                        className={`otta-docs-drawer otta-docs-theme-${density} w-80 max-w-[calc(100vw-1.5rem)] gap-0 bg-background p-0 sm:max-w-xs`}
                    >
                        <SheetTitle className="px-5 pb-2 pt-4">{label}</SheetTitle>
                        <nav aria-label={label}>{rail}</nav>
                    </SheetContent>
                </Sheet>
                {headings > 1 && <ContentsButton density={density}>{aside}</ContentsButton>}
            </div>

            {/* Not a <main>: the app's own frame is one, and a page has one */}
            <div data-slot="docs-sheet" className="otta-docs-main" aria-busy={loading || undefined}>
                <div ref={sheet} className="otta-docs-page">
                    {!activePage && !activeSlug && home}

                    {!activePage && activeSlug && notFound?.({ slug: activeSlug, suggestions })}

                    {!activePage && activeSlug && !notFound && (
                        <Notice title="There is no page at this address" text={<code>{activeSlug}</code>}>
                            {suggestions}
                            {home && (
                                <Button asChild variant="outline">
                                    <DocLink slug="" hrefFor={hrefFor} onNavigate={handleNavigate}>
                                        See every page
                                    </DocLink>
                                </Button>
                            )}
                        </Notice>
                    )}

                    {activePage && !shown && (
                        <div className="otta-docs-article" role="status" aria-label="Loading the page">
                            <Skeleton className="mb-8 h-12 w-3/5" />
                            {[92, 100, 74, 0, 96, 88, 40].map((width, index) =>
                                width ? (
                                    <Skeleton key={index} className="mb-3 h-4" style={{ width: `${width}%` }} />
                                ) : (
                                    <div key={index} className="h-10" />
                                ),
                            )}
                        </div>
                    )}

                    {activePage && shown && content === undefined && (
                        <Notice
                            title="This page did not load"
                            text="The connection may have dropped. Nothing is wrong with the page itself."
                        >
                            <Button onClick={retry}>Try again</Button>
                        </Notice>
                    )}

                    {activePage && shown && content !== undefined && (
                        <>
                            <article className="otta-docs-article" data-stale={loading || undefined}>
                                {headings > 1 && (
                                    <div className="otta-docs-article-contents">
                                        <ContentsButton density={density}>{aside}</ContentsButton>
                                    </div>
                                )}
                                {content.trim() ? (
                                    <MarkdownRenderer
                                        content={content}
                                        codeRenderMode={config.codeRenderMode ?? 'ui-code-highlight'}
                                        links={links}
                                    />
                                ) : (
                                    <p className="otta-docs-p">This page is empty.</p>
                                )}

                                {(previous || next) && (
                                    <nav aria-label="More pages" className="otta-docs-pagination">
                                        {previous ? (
                                            <DocLink
                                                slug={previous.slug}
                                                hrefFor={hrefFor}
                                                onNavigate={handleNavigate}
                                                className="otta-docs-pagination-prev"
                                            >
                                                <span>
                                                    <Arrow d="M19 12H5m7-7-7 7 7 7" />
                                                    Previous
                                                </span>
                                                <strong>{previous.page.title}</strong>
                                            </DocLink>
                                        ) : (
                                            <span />
                                        )}
                                        {next && (
                                            <DocLink
                                                slug={next.slug}
                                                hrefFor={hrefFor}
                                                onNavigate={handleNavigate}
                                                className="otta-docs-pagination-next"
                                            >
                                                <span>
                                                    Next
                                                    <Arrow d="M5 12h14m-7-7 7 7-7 7" />
                                                </span>
                                                <strong>{next.page.title}</strong>
                                            </DocLink>
                                        )}
                                    </nav>
                                )}
                            </article>
                            <div className="otta-docs-aside">{aside()}</div>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}

const Arrow = ({ d }: { d: string }) => (
    <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={d} />
    </svg>
);

/** The page's sections where there is no room for them beside it. */
function ContentsButton({
    density,
    children,
}: {
    density: DocsTheme;
    children: (goTo: (id: string) => void) => ReactNode;
}) {
    const [open, setOpen] = useState(false);
    const chosen = useRef('');
    return (
        <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
                <Button variant="ghost" className="otta-docs-contents-button h-11 gap-2 px-2.5 text-sm md:h-8">
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M4 6h16M8 12h12M8 18h8" />
                    </svg>
                    <span>On this page</span>
                </Button>
            </SheetTrigger>
            <SheetContent
                side="right"
                aria-describedby={undefined}
                // The page cannot move while the drawer holds it, and closing gives the focus back to the button, which
                // may be far above. So the way to the section starts here.
                onCloseAutoFocus={(event) => {
                    const id = chosen.current;
                    if (!id) return;
                    event.preventDefault();
                    chosen.current = '';
                    goToHeading(id);
                }}
                className={`otta-docs-drawer otta-docs-theme-${density} w-80 max-w-[calc(100vw-1.5rem)] gap-0 bg-background p-0 sm:max-w-xs`}
            >
                <SheetTitle className="px-5 pb-2 pt-4">On this page</SheetTitle>
                <div className="otta-docs-drawer-contents">
                    {children((id) => {
                        chosen.current = id;
                        setOpen(false);
                    })}
                </div>
            </SheetContent>
        </Sheet>
    );
}

function PageTools({ page, content, sourceUrl }: { page: DocPage; content: string; sourceUrl?: string }) {
    const { copy, copied } = useClipboard({ timeout: 1800 });
    return (
        <div className="otta-docs-tools">
            <button type="button" onClick={() => void copy(content)}>
                {copied ? 'Copied' : 'Copy as Markdown'}
            </button>
            {sourceUrl && page.sourcePath && (
                <a href={`${sourceUrl}/${toRepoPath(page.sourcePath)}`} target="_blank" rel="noopener noreferrer">
                    See the source
                </a>
            )}
        </div>
    );
}

function Notice({ title, text, children }: { title: string; text: ReactNode; children?: ReactNode }) {
    return (
        <div className="otta-docs-notice">
            <h1>{title}</h1>
            <p>{text}</p>
            {children}
        </div>
    );
}

function Suggestions({
    pages,
    hrefFor,
    onNavigate,
}: {
    pages: { slug: string; page: DocPage }[];
    hrefFor?: (slug: string) => string;
    onNavigate: (slug: string) => void;
}) {
    return (
        <div className="otta-docs-suggestions">
            <p>These are close</p>
            <ul>
                {pages.map(({ slug, page }) => (
                    <li key={slug}>
                        <DocLink slug={slug} hrefFor={hrefFor} onNavigate={onNavigate}>
                            <strong>{page.title}</strong>
                            {page.description && <span>{page.description}</span>}
                        </DocLink>
                    </li>
                ))}
            </ul>
        </div>
    );
}
