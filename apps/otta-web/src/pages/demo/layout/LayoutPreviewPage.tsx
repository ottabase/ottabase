import { FrameDrawing } from '@/pages/admin/appearance/layouts/FrameDrawing';
import { BUILT_IN_FRAMES, builtIn, isPreset, sayFrame } from '@/pages/admin/appearance/layouts/frame';
import { mergeLayoutConfig, type LayoutPresetId } from '@ottabase/ottalayout';
import { useLayoutMeta } from '@ottabase/ottalayout/react';
import { Button, GlideMarker, useGlide } from '@ottabase/ui';
import { Link, useParams, useSearch } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

// Plain string like DemoLayout's links: /demo children are built via addChildren and aren't in the typed route union.
const LAYOUT_DEMO_PATH: string = '/demo/layout';

/**
 * /layout-preview/$preset: each URL pins one built-in preset for itself via useLayoutMeta, so moving between preview
 * URLs swaps the whole app shell, and leaving the preview restores the route's normal layout. The search may change
 * single settings (`?footer=false`), which is how the demo opens a frame someone put together. Page-level only: no
 * layout rules are written, nothing else changes.
 */
export function LayoutPreviewPage() {
    const { preset } = useParams({ strict: false }) as { preset?: string };
    const search = useSearch({ strict: false }) as Record<string, unknown>;
    const id: LayoutPresetId = isPreset(preset) ? preset : 'app-shell';
    const frame = builtIn(id)!;
    // Every field is set, also the ones a preset leaves out: page meta is merged over the route's own layout, so an
    // unset field would come from whatever the rules say. Unknown values in the search fall back to the preset's.
    const config = mergeLayoutConfig(search, frame.config);
    const flat = config.containerPadding === 'none';
    const custom = JSON.stringify(config) !== JSON.stringify(frame.config);
    useLayoutMeta(config);

    const glide = useGlide<HTMLElement>();

    return (
        <div className={flat ? 'flex w-full flex-col gap-10 p-4 sm:p-6' : 'flex w-full min-w-0 flex-col gap-10'}>
            {/* In the page, not fixed over it: always reachable (minimal and fullscreen have no header) and never in the
                way of the footer. */}
            <div className="flex min-w-0 items-center gap-2">
                <Button asChild variant="outline" size="sm" className="shrink-0">
                    <Link to={LAYOUT_DEMO_PATH}>
                        <ArrowLeft className="draw-line" />
                        Demo
                    </Link>
                </Button>
                <nav
                    ref={glide}
                    aria-label="Frames"
                    className="relative isolate flex min-w-0 items-center gap-0.5 overflow-x-auto [scrollbar-width:none]"
                >
                    <GlideMarker variant="pill" />
                    {BUILT_IN_FRAMES.map((item) => (
                        <Link
                            key={item.id}
                            to="/layout-preview/$preset"
                            params={{ preset: item.id as never }}
                            aria-current={item.id === id ? 'page' : undefined}
                            data-glide-item=""
                            className="flex h-8 shrink-0 items-center rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors duration-fast ease-theme hover:text-foreground aria-[current=page]:text-accent-foreground"
                        >
                            {item.name}
                        </Link>
                    ))}
                </nav>
            </div>

            <header className="@container">
                <div className="grid items-end gap-x-10 gap-y-6 @2xl:grid-cols-[minmax(0,1fr)_14rem]">
                    <div className="flex flex-col gap-3">
                        <h1 className="text-4xl font-semibold leading-[1.08] tracking-[-0.045em] sm:text-5xl">
                            {frame.name}
                        </h1>
                        <p className="max-w-[52ch] text-[1.0625rem] leading-relaxed text-muted-foreground">
                            You are standing in it. {sayFrame(config)}
                            {custom ? ', with your changes' : ''}.
                        </p>
                        {!isPreset(preset) && (
                            <p className="text-sm text-warning-text">
                                There is no frame called {preset}, so this is the app shell.
                            </p>
                        )}
                    </div>
                    <FrameDrawing config={config} scrolls className="hidden @2xl:block" />
                </div>
            </header>

            <Ruler />

            <div className="@container">
                <div className="grid gap-x-10 gap-y-7 @2xl:grid-cols-3">
                    {[
                        ['Scroll', 'The header stays or goes, as the frame says. The side stays with you.'],
                        ['Make the window narrow', 'Links move behind a button and the side becomes a strip.'],
                        ['Go to another', 'Only the frame changes. The page inside is the same one.'],
                    ].map(([title, text]) => (
                        <div key={title} className="flex flex-col gap-1.5 border-t border-input pt-3">
                            <h2 className="text-[0.9375rem] font-semibold tracking-[-0.02em]">{title}</h2>
                            <p className="text-sm leading-relaxed text-muted-foreground">{text}</p>
                        </div>
                    ))}
                </div>
            </div>

            {/* A page long enough to scroll */}
            <article className="flex max-w-[68ch] flex-col gap-5 text-[1.0625rem] leading-relaxed">
                <h2 className="text-2xl font-semibold tracking-[-0.035em]">Bread that was dough this morning</h2>
                <p>
                    The oven goes on at four. By six the first loaves are out and the shop smells of them, and by nine
                    the rye is gone. What is left goes on the van.
                </p>
                <p>
                    Sourdough takes two days: one to rise slowly in the cold, one to be shaped, proved and baked. Buns
                    are quicker, and they do not wait for anyone.
                </p>
                <div aria-hidden="true" className="h-64 rounded-xl border bg-card" />
                <p>
                    Order before nine and it is at your door by noon. Order after nine and it is tomorrow’s, which is
                    the better loaf anyway.
                </p>
                <div aria-hidden="true" className="h-40 rounded-xl border bg-card" />
            </article>
        </div>
    );
}

/** The page's own width, measured: it changes as you go from frame to frame. */
function Ruler() {
    const line = useRef<HTMLDivElement>(null);
    const [width, setWidth] = useState(0);
    useEffect(() => {
        const node = line.current;
        if (!node || typeof ResizeObserver === 'undefined') return;
        const watch = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
        watch.observe(node);
        return () => watch.disconnect();
    }, []);
    return (
        <div ref={line} className="flex items-center gap-3 font-mono text-xs text-muted-foreground">
            <span aria-hidden="true" className="h-3 w-px bg-input" />
            <span aria-hidden="true" className="-ml-3 h-px flex-1 bg-input" />
            <span className="tabular-nums text-foreground">{width} px for the page</span>
            <span aria-hidden="true" className="-mr-3 h-px flex-1 bg-input" />
            <span aria-hidden="true" className="h-3 w-px bg-input" />
        </div>
    );
}
