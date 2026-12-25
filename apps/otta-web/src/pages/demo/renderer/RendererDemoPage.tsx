import { MediaLightboxProvider } from '@ottabase/medialibrary/react';
import { HtmlRenderer, OttaRenderer } from '@ottabase/ottarenderer';
import '@ottabase/ottarenderer/styles';
import {
    GlideMarker,
    NativeSelect,
    NativeSelectOptGroup,
    NativeSelectOption,
    ToggleGroup,
    ToggleGroupItem,
    useGlide,
} from '@ottabase/ui';
import { useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage, StageControl } from '../Stage';
import { ARTICLE, BLOCK_GROUPS, HTML_SAMPLE, type BlockSample } from './rendererSamples';

const SAMPLES = BLOCK_GROUPS.flatMap((group) => group.samples);

/** What the host hands the renderer, printed the way you would type it. */
const usage = (blocks: unknown[]) =>
    `<OttaRenderer\n    data={{\n        blocks: ${JSON.stringify(blocks, null, 4).replace(/\n/g, '\n        ')},\n    }}\n/>`;

function BlockList({ current, onPick }: { current: string; onPick: (id: string) => void }) {
    const glide = useGlide<HTMLDivElement>();
    // Up and down walk the list, so every block can be flicked through without the pointer
    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
        event.preventDefault();
        const at = SAMPLES.findIndex((sample) => sample.id === current);
        const next = SAMPLES[(at + (event.key === 'ArrowDown' ? 1 : -1) + SAMPLES.length) % SAMPLES.length];
        onPick(next.id);
        event.currentTarget.querySelector<HTMLElement>(`[data-block-id="${next.id}"]`)?.focus();
    };
    return (
        <div ref={glide} className="relative isolate flex flex-col gap-px" onKeyDown={onKeyDown}>
            <GlideMarker variant="rail" />
            {BLOCK_GROUPS.map((group) => (
                <div key={group.label} role="group" aria-label={group.label} className="flex flex-col gap-px">
                    <span className="px-3 pb-1 pt-3 font-heading text-[0.8125rem] font-semibold tracking-[-0.01em]">
                        {group.label}
                    </span>
                    {group.samples.map((sample) => (
                        <button
                            key={sample.id}
                            type="button"
                            data-block-id={sample.id}
                            data-glide-item=""
                            aria-current={sample.id === current ? 'true' : undefined}
                            onClick={() => onPick(sample.id)}
                            className="flex h-8 items-center rounded-md px-3 text-left text-sm font-medium text-muted-foreground transition duration-fast ease-theme hover:text-foreground aria-[current=true]:text-accent-foreground"
                        >
                            {sample.label}
                        </button>
                    ))}
                </div>
            ))}
        </div>
    );
}

const WIDTHS = { phone: '22rem', column: '46rem' } as const;

export function RendererDemoPage() {
    const [id, setId] = useState('quote');
    const [version, setVersion] = useState<Record<string, string>>({});
    const [width, setWidth] = useState<keyof typeof WIDTHS>('column');
    const [html, setHtml] = useState(HTML_SAMPLE);
    const canvas = useRef<HTMLDivElement>(null);

    const sample = SAMPLES.find((item) => item.id === id) as BlockSample;
    const shown = sample.versions.find((item) => item.label === version[id]) ?? sample.versions[0];
    const data = useMemo(() => ({ blocks: shown.blocks }), [shown]);
    const article = useMemo(() => ({ blocks: ARTICLE }), []);

    const pick = (next: string) => {
        setId(next);
        canvas.current?.scrollTo({ top: 0 });
    };

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="Draws what the editor saves. Every block has its own design, follows your brand, and is cleaned on the way out." />

            <Stage
                title="Pick a block"
                bleed
                code={usage(shown.blocks)}
                controls={
                    <>
                        <StageControl label="Block" htmlFor="renderer-block" className="lg:hidden">
                            <NativeSelect id="renderer-block" value={id} onChange={(event) => pick(event.target.value)}>
                                {BLOCK_GROUPS.map((group) => (
                                    <NativeSelectOptGroup key={group.label} label={group.label}>
                                        {group.samples.map((item) => (
                                            <NativeSelectOption key={item.id} value={item.id}>
                                                {item.label}
                                            </NativeSelectOption>
                                        ))}
                                    </NativeSelectOptGroup>
                                ))}
                            </NativeSelect>
                        </StageControl>
                        {sample.versions.length > 1 && (
                            <StageControl label="Version" className="max-w-full">
                                <ToggleGroup
                                    key={id}
                                    type="single"
                                    value={shown.label}
                                    onValueChange={(value) =>
                                        value && setVersion((previous) => ({ ...previous, [id]: value }))
                                    }
                                    aria-label="Version"
                                    className="max-w-full overflow-x-auto [scrollbar-width:none]"
                                >
                                    {sample.versions.map((item) => (
                                        <ToggleGroupItem key={item.label} value={item.label}>
                                            {item.label}
                                        </ToggleGroupItem>
                                    ))}
                                </ToggleGroup>
                            </StageControl>
                        )}
                        <StageControl label="Width" className="hidden md:flex">
                            <ToggleGroup
                                type="single"
                                value={width}
                                onValueChange={(value) => value && setWidth(value as keyof typeof WIDTHS)}
                                aria-label="Width"
                            >
                                <ToggleGroupItem value="column">Article</ToggleGroupItem>
                                <ToggleGroupItem value="phone">Phone</ToggleGroupItem>
                            </ToggleGroup>
                        </StageControl>
                    </>
                }
            >
                <div className="flex lg:h-[40rem]">
                    <div className="hidden w-52 shrink-0 overflow-y-auto border-r px-2 pb-4 [scrollbar-width:thin] lg:block">
                        <BlockList current={id} onPick={pick} />
                    </div>
                    <div ref={canvas} className="min-w-0 flex-1 overflow-y-auto bg-card px-5 py-12 sm:px-10 sm:py-16">
                        <div
                            className="mx-auto transition-[max-width] duration-slow ease-theme"
                            style={{ maxWidth: WIDTHS[width], '--otta-surface': 'var(--card)' } as CSSProperties}
                        >
                            <MediaLightboxProvider variant="immersive">
                                <OttaRenderer key={`${id}-${shown.label}`} data={data} />
                            </MediaLightboxProvider>
                        </div>
                    </div>
                </div>
            </Stage>

            <Stage
                title="As an article"
                description="The larger setting, with the text held to a comfortable measure and pictures free to pass it."
                bleed
                code={
                    "<div style={{ maxWidth: '46rem', '--otta-measure': '38rem' }}>\n    <OttaRenderer className=\"ottarenderer--lg\" data={post.content} />\n</div>"
                }
            >
                <div className="bg-card px-5 py-14 sm:px-10 sm:py-20">
                    <div className="mx-auto max-w-[46rem]" style={{ '--otta-measure': '38rem' } as CSSProperties}>
                        <MediaLightboxProvider variant="immersive">
                            <OttaRenderer className="ottarenderer--lg" data={article} />
                        </MediaLightboxProvider>
                    </div>
                </div>
            </Stage>

            <Stage
                title="Plain HTML, cleaned"
                description="For an imported post or a field from another system. Type anything on the left: scripts, handlers and bad links never arrive."
                bleed
                code="<HtmlRenderer content={html} />"
            >
                <div className="grid lg:grid-cols-2">
                    <div data-brand-scope="terminal" className="bg-background text-foreground">
                        <textarea
                            aria-label="HTML to render"
                            value={html}
                            onChange={(event) => setHtml(event.target.value)}
                            spellCheck={false}
                            className="block h-72 w-full resize-none bg-transparent p-5 font-mono text-[0.8125rem] leading-relaxed outline-hidden [font-variant-ligatures:none] lg:h-full lg:min-h-96"
                        />
                    </div>
                    <div className="min-w-0 bg-card px-5 py-8 sm:px-8">
                        <HtmlRenderer content={html} />
                    </div>
                </div>
            </Stage>

            <Facts
                items={[
                    {
                        title: 'Bring your own block',
                        text: (
                            <>
                                <code>renderers</code> takes a component for each block type. Spread{' '}
                                <code>blockRenderers</code> and replace the one you want.
                            </>
                        ),
                    },
                    {
                        title: 'Put something between blocks',
                        text: (
                            <>
                                <code>injections</code> places a component before any block: a sign-up box after the
                                third paragraph, say.
                            </>
                        ),
                    },
                    {
                        title: 'Links from strangers',
                        text: (
                            <>
                                <code>ugc</code> marks every link in the content as written by a user, so search engines
                                do not take it as your word.
                            </>
                        ),
                    },
                    {
                        title: 'The host sets the width',
                        text: (
                            <>
                                Words run to <code>--otta-measure</code>, and stretched pictures pass the column by{' '}
                                <code>--otta-bleed</code>. Unset, both stay inside.
                            </>
                        ),
                    },
                    {
                        title: 'Drawn as it is read',
                        text: 'Steps, checks and highlights are drawn once as they come into view. With reduced motion they are just there.',
                    },
                    {
                        title: 'Runs in a Worker',
                        text: 'Nothing here needs a browser to render, so the same content can be sent as finished HTML.',
                    },
                ]}
            />
        </div>
    );
}
