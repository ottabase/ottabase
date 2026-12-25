import { useAreaTitle } from '@/components/SEOHead';
import { SlotContent, useLayoutMeta } from '@ottabase/ottalayout/react';
import {
    Button,
    cn,
    GlideMarker,
    SearchField,
    Sheet,
    SheetContent,
    SheetTitle,
    SheetTrigger,
    useGlide,
} from '@ottabase/ui';
import { Link, useLocation } from '@tanstack/react-router';
import { ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState, type ElementType, type ReactNode } from 'react';

/*
 * The frame of every area that has pages of its own: admin, studio, the demo gallery, the person's settings.
 *
 * One rail and one sheet. The rail sits on the tinted frame with the header and holds the only navigation on screen (the
 * app's public links move to the header, or make way for the trail). The work is on the sheet, a clean surface with one
 * rounded corner tucked under them. On a phone or an upright tablet the rail folds
 * into a bar that names the page you are on, so a page has the width that its breakpoints count on.
 */

export interface Crumb {
    label: string;
    /** Left out for the page you are on. */
    to?: string;
}

export interface SectionShellProps {
    /** The area's name: labels the navigation and titles the phone menu. */
    label: string;
    /** The rail's content. `onNavigate` closes the phone menu. */
    rail: (onNavigate?: () => void) => ReactNode;
    /** The page you are on, for the phone bar and the browser's tab. */
    current: string;
    /** Where you are, shown in the app header in place of the public links. Leave out to keep the links. */
    trail?: Crumb[];
    /** `wide` for tables and dashboards, `text` for forms and reading, `full` when the page sets its own measure. */
    width?: 'wide' | 'text' | 'full';
    children: ReactNode;
}

const MEASURE = {
    wide: 'mx-auto max-w-[76rem] px-4 py-8 sm:px-6 md:px-10 md:py-10',
    text: 'mx-auto max-w-3xl px-4 py-8 sm:px-6 md:px-10 md:py-10',
    full: '',
};

export function SectionShell({ label, rail, current, trail, width = 'wide', children }: SectionShellProps) {
    const { pathname } = useLocation();
    const [open, setOpen] = useState(false);
    const pageRef = useRef<HTMLDivElement>(null);
    useAreaTitle(current);
    useLayoutMeta({ navigation: 'topbar', contentWidth: 'full', containerPadding: 'none', footer: false });

    // The one entrance: the page settles in once per navigation. Web Animations rather than a keyed remount, so a page
    // keeps its state across nested routes.
    useEffect(() => {
        const el = pageRef.current;
        if (!el || typeof el.animate !== 'function') return;
        if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
        el.animate([{ opacity: 0, translate: '0 8px' }, { opacity: 1 }], {
            duration: 360,
            easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
        });
    }, [pathname]);

    return (
        <div
            data-slot="section"
            // Where the page starts under what stays: the header, and the bar while the rail is folded
            className="flex min-w-0 flex-col [--page-top:calc(var(--header-h)+2.8125rem)] lg:flex-row lg:[--page-top:var(--header-h)]"
        >
            {trail && (
                <SlotContent name="breadcrumbs">
                    <Trail crumbs={trail} />
                </SlotContent>
            )}

            <aside
                data-slot="section-rail"
                className="sticky top-[var(--header-h)] hidden h-[calc(100dvh-var(--header-h))] w-[15.5rem] shrink-0 lg:block"
            >
                <nav aria-label={label} className="flex h-full flex-col">
                    {rail()}
                </nav>
            </aside>

            <div className="sticky top-[var(--header-h)] z-30 border-b bg-background px-2 md:px-8 lg:hidden">
                <Sheet open={open} onOpenChange={setOpen}>
                    <SheetTrigger asChild>
                        <Button variant="ghost" className="h-11 w-full justify-start gap-2 px-2 text-sm">
                            <span className="text-muted-foreground">{label}</span>
                            <span aria-hidden="true" className="h-3.5 w-px rotate-[18deg] bg-input" />
                            <span className="truncate font-semibold">{current}</span>
                            <ChevronDown className="ml-auto size-4 text-faint-foreground" />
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
                        className="w-80 max-w-[calc(100vw-1.5rem)] gap-0 bg-background p-0 sm:max-w-xs"
                    >
                        <SheetTitle className="px-5 pb-2 pt-4">{label}</SheetTitle>
                        <nav aria-label={label} className="flex min-h-0 flex-1 flex-col">
                            {rail(() => setOpen(false))}
                        </nav>
                    </SheetContent>
                </Sheet>
            </div>

            <div
                data-slot="section-sheet"
                className="min-h-[calc(100dvh-var(--page-top))] min-w-0 flex-1 bg-card outline-none lg:rounded-tl-2xl lg:border-l lg:border-t"
            >
                <div ref={pageRef} className={cn('w-full', MEASURE[width])}>
                    {children}
                </div>
            </div>
        </div>
    );
}

/** The way back, in the app header: each step but the last is a link. The bar of a folded rail says it instead. */
function Trail({ crumbs }: { crumbs: Crumb[] }) {
    return (
        <nav aria-label="Breadcrumb" className="hidden min-w-0 lg:block">
            <ol className="flex min-w-0 items-center text-sm">
                {crumbs.map((crumb, index) => {
                    const last = index === crumbs.length - 1;
                    return (
                        <li key={`${crumb.to ?? ''}${crumb.label}`} className="flex min-w-0 items-center">
                            <span aria-hidden="true" className="mx-1 h-4 w-px shrink-0 rotate-[18deg] bg-input" />
                            {crumb.to ? (
                                <Link
                                    to={crumb.to as never}
                                    className="truncate rounded-md px-2 py-1 text-muted-foreground transition duration-fast ease-theme hover:bg-secondary hover:text-foreground"
                                >
                                    {crumb.label}
                                </Link>
                            ) : (
                                <span
                                    aria-current={last ? 'page' : undefined}
                                    title={last ? crumb.label : undefined}
                                    className={cn('truncate px-2 py-1', last ? 'font-medium' : 'text-muted-foreground')}
                                >
                                    {crumb.label}
                                </span>
                            )}
                        </li>
                    );
                })}
            </ol>
        </nav>
    );
}

/** The list in a rail: one marker for all of it, and the current page is always in view. */
export function RailList({ children, className }: { children: ReactNode; className?: string }) {
    const glide = useGlide<HTMLDivElement>();
    const scroller = useRef<HTMLDivElement>(null);
    const { pathname } = useLocation();

    useEffect(() => {
        const box = scroller.current;
        const item = box?.querySelector<HTMLElement>('[aria-current="page"]');
        if (!box || !item) return;
        const frame = box.getBoundingClientRect();
        const row = item.getBoundingClientRect();
        // Only when it is out of sight: a rail that moves under the pointer is worse than one that does not
        if (row.top < frame.top + 24 || row.bottom > frame.bottom - 24) {
            box.scrollTop += row.top - frame.top - frame.height / 2 + row.height / 2;
        }
    }, [pathname]);

    return (
        <div
            ref={scroller}
            className={cn('rail-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-8 pt-2', className)}
        >
            <div ref={glide} className="relative isolate flex flex-col gap-px">
                <GlideMarker variant="rail" />
                {children}
            </div>
        </div>
    );
}

const RAIL_ROW =
    'flex h-8 w-full items-center gap-2.5 rounded-md px-3 text-left text-sm font-medium text-muted-foreground transition duration-fast ease-theme hover:text-foreground aria-[current=page]:text-accent-foreground';

export interface RailLinkProps {
    to: string;
    current: boolean;
    /** A stroke icon: its line is redrawn when the row is touched. */
    icon?: ElementType<{ className?: string }>;
    onNavigate?: () => void;
    className?: string;
    children: ReactNode;
    /** A mark or a count at the end of the row. */
    end?: ReactNode;
}

export function RailLink({ to, current, icon: Icon, onNavigate, className, children, end }: RailLinkProps) {
    return (
        <Link
            to={to as never}
            // The router marks a parent current on every page under it unless the match is exact
            activeOptions={{ exact: true }}
            aria-current={current ? 'page' : undefined}
            data-glide-item=""
            onClick={onNavigate}
            className={cn(RAIL_ROW, className)}
        >
            {Icon && <Icon className="draw-line size-4 shrink-0" />}
            <span className="truncate">{children}</span>
            {end && <span className="ml-auto flex shrink-0 items-center">{end}</span>}
        </Link>
    );
}

/** A row that opens a group, in the same measure as a link. */
export const railRowClass = RAIL_ROW;

export function RailHeading({ children }: { children: ReactNode }) {
    return (
        <div className="px-3 pb-1 pt-4 font-heading text-[0.8125rem] font-semibold tracking-[-0.01em] text-foreground">
            {children}
        </div>
    );
}

/** Narrows the rail as you type. Escape clears it. */
export function RailFilter({
    label,
    value,
    onChange,
}: {
    label: string;
    value: string;
    onChange: (value: string) => void;
}) {
    return (
        <div className="shrink-0 px-3 pb-1 pt-1.5">
            <SearchField
                label={label}
                value={value}
                onChange={onChange}
                className="h-8 sm:w-full [&_input]:text-[0.8125rem]"
            />
        </div>
    );
}
