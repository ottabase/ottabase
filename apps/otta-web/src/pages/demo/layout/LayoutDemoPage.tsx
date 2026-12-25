import { FrameControls, HEADERS, LINKS, WIDTHS } from '@/pages/admin/appearance/layouts/FrameControls';
import { FrameDrawing, type FramePart } from '@/pages/admin/appearance/layouts/FrameDrawing';
import { AddressField, RuleList } from '@/pages/admin/appearance/layouts/RuleList';
import { BUILT_IN_FRAMES, builtIn, changedFrom, sayFrame } from '@/pages/admin/appearance/layouts/frame';
import { explain, judge, toPath, type RouteRule } from '@/pages/admin/appearance/layouts/routes';
import type { LayoutConfig } from '@ottabase/ottalayout';
import { Button, ToggleGroup, ToggleGroupItem } from '@ottabase/ui';
import { Link } from '@tanstack/react-router';
import { Check, Maximize2, Monitor, Smartphone } from 'lucide-react';
import { useState } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage, StageControl } from '../Stage';

const SHELL = builtIn('app-shell')!.config;

// Sample rules for this page only. The app's own are in the admin, under Layouts
const RULES: RouteRule[] = [
    { pathPattern: '/login', layoutTemplateId: 'auth', priority: 50 },
    { pathPattern: '/shop/checkout', layoutTemplateId: 'minimal', priority: 30 },
    { pathPattern: '/shop/**', layoutTemplateId: 'landing', priority: 20 },
    { pathPattern: '/docs/**', layoutTemplateId: 'docs', priority: 20 },
    { pathPattern: '/**', layoutTemplateId: 'app-shell', priority: 0 },
];

const next = <T extends string>(choices: Array<[T, string]>, now: T) =>
    choices[(choices.findIndex(([value]) => value === now) + 1) % choices.length];

/** What pressing a part of the drawing changes it to. */
function turn(part: FramePart, config: LayoutConfig): { config: LayoutConfig; said: string } {
    if (part === 'header') {
        const [header, name] = next(HEADERS, config.header);
        return { config: { ...config, header }, said: `Header: ${name.toLowerCase()}` };
    }
    if (part === 'links') {
        const [navigation, name] = next(LINKS, config.navigation);
        return { config: { ...config, navigation }, said: `Links: ${name.toLowerCase()}` };
    }
    if (part === 'content') {
        const [contentWidth, name] = next(WIDTHS, config.contentWidth);
        return {
            config: { ...config, contentWidth },
            said: `Content: ${name === 'Full' ? 'full width' : `${name} px`}`,
        };
    }
    return { config: { ...config, footer: !config.footer }, said: 'No footer' };
}

/** The page that asks for this frame, as someone would write it. */
function codeFor(own: Partial<LayoutConfig>): string {
    if (!Object.keys(own).length) {
        return `// This is the app's own frame, so a page has nothing to ask for.\nexport function PricingPage() {\n    return <Pricing />;\n}`;
    }
    const settings = JSON.stringify(own, null, 4)
        .replace(/"(\w+)":/g, '$1:')
        .replace(/"/g, "'")
        .replace(/\n/g, '\n    ');
    return `import { useLayoutMeta } from '@ottabase/ottalayout/react';\n\nexport function PricingPage() {\n    // This page only. The rest of the app keeps its frame.\n    useLayoutMeta(${settings});\n\n    return <Pricing />;\n}`;
}

export function LayoutDemoPage() {
    const [base, setBase] = useState('app-shell');
    const [config, setConfig] = useState<LayoutConfig>(SHELL);
    const [size, setSize] = useState<'wide' | 'phone'>('wide');
    const [lit, setLit] = useState<FramePart | null>(null);
    const [address, setAddress] = useState('/shop/bread');

    const winner = judge(toPath(address), RULES).winners[0];
    const landed = builtIn(winner?.layoutTemplateId ?? 'homepage')!;
    // Only what was changed about the frame it started from travels in the link
    const extra = changedFrom(config, builtIn(base)!.config);

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="A page does not draw its own header or footer. It gets a frame, and a frame is a handful of settings." />

            <Stage
                title="Put a frame together"
                description="Start from one that ships, then change it: in the list, or by pressing a part of the drawing."
                bleed
                code={codeFor(changedFrom(config, SHELL))}
                controls={
                    <>
                        <StageControl label="Window">
                            <ToggleGroup
                                type="single"
                                value={size}
                                onValueChange={(value) => value && setSize(value as typeof size)}
                                aria-label="Window"
                            >
                                <ToggleGroupItem value="wide">
                                    <Monitor className="draw-line" />
                                    Computer
                                </ToggleGroupItem>
                                <ToggleGroupItem value="phone">
                                    <Smartphone className="draw-line" />
                                    Phone
                                </ToggleGroupItem>
                            </ToggleGroup>
                        </StageControl>
                        <Button asChild className="sm:ml-auto">
                            <Link to="/layout-preview/$preset" params={{ preset: base }} search={extra as never}>
                                <Maximize2 className="draw-line" />
                                See it full size
                            </Link>
                        </Button>
                    </>
                }
            >
                <div
                    role="group"
                    aria-label="Frames that ship"
                    className="flex gap-3 overflow-x-auto border-b px-5 pb-3 pt-4 [scrollbar-width:thin]"
                >
                    {BUILT_IN_FRAMES.map((frame) => (
                        <button
                            key={frame.id}
                            type="button"
                            aria-pressed={base === frame.id}
                            aria-label={`${frame.name}. ${sayFrame(frame.config)}`}
                            onClick={() => {
                                setBase(frame.id);
                                setConfig(frame.config);
                            }}
                            className="group/pick flex w-32 shrink-0 flex-col gap-1.5 rounded-lg text-left text-[0.8125rem] font-medium text-muted-foreground transition duration-fast ease-theme hover:text-foreground aria-pressed:text-foreground"
                        >
                            <FrameDrawing
                                config={frame.config}
                                className="pointer-events-none rounded-md group-hover/pick:border-input"
                            />
                            <span className="flex h-5 items-center gap-1">
                                {base === frame.id && <Check className="draw-in size-3.5 text-primary" />}
                                {frame.name}
                            </span>
                        </button>
                    ))}
                </div>
                <div className="grid lg:grid-cols-[minmax(0,1fr)_25rem]">
                    <div className="flex min-w-0 flex-col items-center justify-center gap-4 p-5 sm:p-8">
                        <FrameDrawing
                            config={config}
                            size={size}
                            lit={lit}
                            scrolls
                            onPart={{
                                press: (part) => setConfig(turn(part, config).config),
                                say: (part) => turn(part, config).said,
                            }}
                            className={
                                size === 'phone'
                                    ? 'h-[26rem] w-auto rounded-2xl shadow-md'
                                    : 'w-full rounded-xl shadow-md'
                            }
                        />
                        <p className="text-sm text-muted-foreground" aria-live="polite">
                            {sayFrame(config)}
                        </p>
                    </div>
                    <div className="border-t bg-card p-5 sm:p-6 lg:border-l lg:border-t-0">
                        <FrameControls config={config} onChange={setConfig} onTouch={setLit} />
                    </div>
                </div>
            </Stage>

            <Stage
                title="Which page gets which"
                description="Rules match on the address. Type one and see the rule that decides."
                bleed
                code={`import { resolveLayoutForPath } from '@ottabase/ottalayout';\n\nresolveLayoutForPath('${toPath(address)}', rules); // '${landed.id}'`}
            >
                <div className="grid gap-x-10 gap-y-8 bg-card p-5 sm:p-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
                    <div className="flex min-w-0 flex-col gap-6">
                        <AddressField value={address} onChange={setAddress} rules={RULES} />
                        <RuleList
                            address={address}
                            rows={RULES.map((rule) => ({
                                rule,
                                key: rule.pathPattern,
                                frame: builtIn(rule.layoutTemplateId)!.name,
                            }))}
                        />
                    </div>
                    <div className="flex flex-col gap-3">
                        <FrameDrawing config={landed.config} scrolls />
                        <p className="text-sm font-medium">{landed.name}</p>
                        <p className="text-sm leading-relaxed text-muted-foreground" aria-live="polite">
                            {explain(toPath(address), RULES)}
                        </p>
                    </div>
                </div>
            </Stage>

            <Facts
                items={[
                    {
                        title: 'One shell, not ten',
                        text: 'Every frame is the same component with other settings, so going from page to page never starts the app over.',
                    },
                    {
                        title: 'A page can ask',
                        text: 'useLayoutMeta changes the frame for one page while it is open. Leave, and the rule decides again.',
                    },
                    {
                        title: 'Rules are data',
                        text: (
                            <>
                                Change them in{' '}
                                <Link to="/admin/appearance/layouts" className="link-line text-foreground">
                                    the admin
                                </Link>{' '}
                                and every page follows on its next load. No deploy.
                            </>
                        ),
                    },
                ]}
            />
        </div>
    );
}
