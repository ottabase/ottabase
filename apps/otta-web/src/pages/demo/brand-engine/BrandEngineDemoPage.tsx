import { KitScope } from '@/pages/admin/appearance/brand/KitScope';
import { brandConfigApi } from '@/pages/admin/appearance/brand/brandApi';
import { channelsToHex, cssColor, effectiveTokens, faceName, themeOf } from '@/pages/admin/appearance/brand/tokens';
import { FrameDrawing } from '@/pages/admin/appearance/layouts/FrameDrawing';
import { AddressField, RuleList } from '@/pages/admin/appearance/layouts/RuleList';
import { builtIn, sayFrame } from '@/pages/admin/appearance/layouts/frame';
import { explain, judge, rulesOf, toPath, type RouteRule } from '@/pages/admin/appearance/layouts/routes';
import { resolveConfigForPath, useBrand, type FullBrandConfig } from '@ottabase/brand-engine-react';
import { mergeLayoutConfig } from '@ottabase/ottalayout';
import {
    Button,
    CopyButton,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    Skeleton,
    ToggleGroup,
    ToggleGroupItem,
} from '@ottabase/ui';
import { CodeBlock } from '@ottabase/ui-code-highlight';
import { useQuery } from '@tanstack/react-query';
import { RotateCw, Route } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useMemo, useState } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage, StageControl } from '../Stage';

function sampleKit(brandName: string, themePresetId: string, defaultColorScheme = 'system') {
    const tokens = effectiveTokens({ themePresetId, tokensJson: null });
    return {
        brandName,
        logos: {},
        theme: themeOf(tokens, 'light', themePresetId),
        darkTheme: themeOf(tokens, 'dark', themePresetId),
        defaultColorScheme,
        allowDarkModeToggle: true,
        hideOttabaseBranding: false,
    };
}

/** An app with more going on than a fresh install: a shop, its winter sale, docs and a night-time launch page. */
const BAKERY = {
    brandKitsMap: {
        main: sampleKit('Kiln & Crumb', 'verdant'),
        shop: sampleKit('Kiln & Crumb, shop', 'rose'),
        docs: sampleKit('Fieldnotes', 'crisp'),
        launch: sampleKit('Nightshift', 'midnight', 'dark'),
    },
    routeMappings: [
        { pathPattern: '/launch', layoutTemplateId: 'fullscreen', brandKitId: 'launch', priority: 50 },
        {
            pathPattern: '/shop/winter',
            layoutTemplateId: 'landing',
            brandKitId: 'shop',
            priority: 30,
            tokenOverridesJson: '{"colors":{"primary":"212 72% 42%"}}',
        },
        { pathPattern: '/shop/**', layoutTemplateId: 'landing', brandKitId: 'shop', priority: 20 },
        { pathPattern: '/docs/**', layoutTemplateId: 'docs', brandKitId: 'docs', priority: 20 },
        { pathPattern: '/**', layoutTemplateId: 'app-shell', brandKitId: 'main', priority: 0 },
    ],
    layoutTemplatesMap: {},
} as unknown as FullBrandConfig;

export function BrandEngineDemoPage() {
    const mode = useTheme().resolvedTheme === 'dark' ? 'dark' : 'light';
    const { config: here, error, refresh } = useBrand();
    const live = useQuery<FullBrandConfig>({
        queryKey: ['demo', 'brand-config'],
        queryFn: () => brandConfigApi.get() as Promise<FullBrandConfig>,
        staleTime: 60_000,
    });
    const [source, setSource] = useState<'bakery' | 'app'>('bakery');
    const [typed, setTyped] = useState('/shop/winter');
    const path = toPath(typed);

    const full = source === 'bakery' ? BAKERY : live.data;
    const rules = useMemo<RouteRule[]>(() => (full ? rulesOf(full as never) : []), [full]);
    const answer = useMemo(() => {
        if (!full) return null;
        const pick = (address: string) => (judge(address, rules).winners[0] as never) ?? null;
        return resolveConfigForPath(full, path, pick, mode, rules as never);
    }, [full, rules, path, mode]);

    const frameOf = (id: string) => {
        const own = full?.layoutTemplatesMap?.[id] as { config?: Record<string, unknown> } | undefined;
        const base = builtIn(id) ?? builtIn('homepage')!;
        if (!own?.config) return base;
        return { name: builtIn(id)?.name ?? 'One of your own', config: mergeLayoutConfig(own.config, base.config) };
    };
    const frame = answer && frameOf(answer.layoutTemplateId);
    const winner = judge(path, rules).winners[0];
    const theme = answer?.theme;

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="One request brings every kit, frame and rule. The browser works out what each page gets, so moving around asks for nothing more." />

            <Stage
                title="Ask a route what it gets"
                bleed
                code={`import { useBrand } from '@ottabase/brand-engine-react';\n\n// On ${path}\nconst { config } = useBrand();\n\nconfig.brandName; // '${answer?.brandName ?? ''}'\nconfig.layoutTemplateId; // '${answer?.layoutTemplateId ?? ''}'\nconfig.theme.colors.primary; // '${theme?.colors.primary ?? ''}'`}
                controls={
                    <StageControl label="Rules of">
                        <ToggleGroup
                            type="single"
                            value={source}
                            onValueChange={(value) => {
                                if (!value) return;
                                setSource(value as typeof source);
                                setTyped(value === 'bakery' ? '/shop/winter' : '/demo/brand-engine');
                            }}
                            aria-label="Whose rules"
                        >
                            <ToggleGroupItem value="bakery">A bakery</ToggleGroupItem>
                            <ToggleGroupItem value="app">This app</ToggleGroupItem>
                        </ToggleGroup>
                    </StageControl>
                }
            >
                {full && answer && theme && frame ? (
                    <div className="grid gap-x-10 gap-y-8 bg-card p-5 sm:p-8 lg:grid-cols-2">
                        <div className="flex min-w-0 flex-col gap-6">
                            <AddressField value={typed} onChange={setTyped} rules={rules} />
                            <p className="text-sm leading-relaxed text-subtle-foreground" aria-live="polite">
                                {explain(path, rules)}
                                {winner?.tokenOverridesJson && ' It also changes a value of its kit.'}
                            </p>
                            <dl className="flex flex-col divide-y text-sm">
                                <Got name="Brand" value={answer.brandName} />
                                <Got name="Frame" value={frame.name} aside={sayFrame(frame.config)} />
                                <Got
                                    name="Colour"
                                    value={channelsToHex(theme.colors.primary)}
                                    copy
                                    swatch={cssColor(theme.colors.primary)}
                                />
                                <Got
                                    name="Type"
                                    value={faceName(theme.typography.heading?.fontFamily)}
                                    aside={`with ${faceName(theme.typography.body?.fontFamily)}`}
                                />
                                <Got
                                    name="Opens in"
                                    value={
                                        { light: 'Light', dark: 'Dark', system: 'What the device says' }[
                                            answer.defaultColorScheme
                                        ]
                                    }
                                />
                            </dl>
                        </div>
                        <div className="flex min-w-0 flex-col gap-5 lg:pt-7">
                            <KitScope theme={theme} scheme={mode} className="rounded-xl">
                                <FrameDrawing config={frame.config} scrolls className="rounded-xl" />
                            </KitScope>
                        </div>
                        <div className="lg:col-span-2">
                            <RuleList
                                address={typed}
                                rows={rules.map((rule) => {
                                    const kit = full.brandKitsMap[rule.brandKitId ?? ''];
                                    return {
                                        rule,
                                        key: `${rule.pathPattern}-${rule.priority}`,
                                        frame: frameOf(rule.layoutTemplateId).name,
                                        kit: kit?.brandName ?? 'Default',
                                        swatch: cssColor(kit?.theme.colors.primary),
                                    };
                                })}
                            />
                        </div>
                    </div>
                ) : live.isError ? (
                    <div className="bg-card p-5 sm:p-8">
                        <Empty tone="red" variant="plain">
                            <EmptyIcon>
                                <Route />
                            </EmptyIcon>
                            <EmptyTitle>The app’s rules did not load</EmptyTitle>
                            <EmptyDescription>The bakery’s are built in, so those still work.</EmptyDescription>
                            <EmptyContent>
                                <Button variant="outline" onClick={() => live.refetch()}>
                                    Try again
                                </Button>
                            </EmptyContent>
                        </Empty>
                    </div>
                ) : (
                    <div className="grid gap-10 bg-card p-5 sm:p-8 lg:grid-cols-2" aria-busy="true">
                        <span className="sr-only">Loading the app’s rules</span>
                        <Skeleton className="h-64 rounded-lg" />
                        <Skeleton className="aspect-[1440/900] rounded-xl" />
                    </div>
                )}
            </Stage>

            <Stage
                title="What this page got"
                description="The same answer, from the hook, for the page you are reading."
                bleed
                code={`import { useBrand } from '@ottabase/brand-engine-react';\n\nexport function Logo() {\n    const { config } = useBrand();\n    return <span>{config?.brandName}</span>;\n}`}
                controls={
                    <Button variant="outline" onClick={() => void refresh()}>
                        <RotateCw className="draw-line" />
                        Ask the server again
                    </Button>
                }
            >
                {error && !here ? (
                    <p className="bg-card p-6 text-sm text-destructive-text">
                        The brand did not load, so the app wears its built-in look. Ask again below.
                    </p>
                ) : here ? (
                    <div className="[&_[data-slot=code-block]]:rounded-none [&_[data-slot=code-block]]:border-0">
                        <CodeBlock
                            language="json"
                            code={JSON.stringify(
                                {
                                    brandName: here.brandName,
                                    layoutTemplateId: here.layoutTemplateId,
                                    defaultColorScheme: here.defaultColorScheme,
                                    allowDarkModeToggle: here.allowDarkModeToggle,
                                    theme: {
                                        colors: {
                                            primary: here.theme.colors.primary,
                                            accent: here.theme.colors.accent,
                                        },
                                        typography: {
                                            heading: { fontFamily: here.theme.typography.heading?.fontFamily },
                                        },
                                    },
                                    routeMappings: here.routeMappings?.length ?? 0,
                                    menuSlots: Object.keys(here.menuSlots ?? {}),
                                },
                                null,
                                4,
                            )}
                        />
                    </div>
                ) : (
                    <div className="bg-card p-6">
                        <Skeleton className="h-40 rounded-lg" />
                    </div>
                )}
            </Stage>

            <Facts
                items={[
                    {
                        title: 'The first paint is right',
                        text: 'The server works out the first page’s kit and writes its colours into the HTML, before any script runs.',
                    },
                    {
                        title: 'Light and dark at once',
                        text: 'Both palettes come with the kit, so switching costs one class on the page.',
                    },
                    {
                        title: 'It keeps standing',
                        text: 'A rule whose kit was deleted falls back to the default one. A server that is busy is asked again.',
                    },
                ]}
            />
        </div>
    );
}

function Got({
    name,
    value,
    aside,
    copy,
    swatch,
}: {
    name: string;
    value: string;
    aside?: string;
    /** An exact value: set in mono, with a button to copy it. */
    copy?: boolean;
    swatch?: string;
}) {
    return (
        <div className="group/got flex min-h-11 items-center gap-4">
            <dt className="w-20 shrink-0 text-muted-foreground">{name}</dt>
            <dd className="flex min-w-0 flex-1 items-center gap-2">
                {swatch && (
                    <span
                        className="size-3.5 shrink-0 rounded-full shadow-[inset_0_0_0_1px_hsl(var(--foreground)/0.15)] transition-colors duration-slow ease-theme"
                        style={{ backgroundColor: swatch }}
                    />
                )}
                <span className={copy ? 'truncate font-mono text-[0.8125rem] font-medium' : 'truncate font-medium'}>
                    {value}
                </span>
                {aside && <span className="truncate text-muted-foreground max-sm:hidden">{aside}</span>}
                {copy && (
                    <CopyButton
                        value={value}
                        label={name.toLowerCase()}
                        className="ml-auto size-8 opacity-0 transition-opacity duration-fast focus-visible:opacity-100 group-hover/got:opacity-100 max-sm:opacity-100"
                    />
                )}
            </dd>
        </div>
    );
}
