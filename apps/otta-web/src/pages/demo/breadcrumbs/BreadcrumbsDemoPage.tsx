import { AppMark } from '@/components/AppMark';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { toPath } from '@/pages/admin/appearance/layouts/routes';
import { PretendRoute, titleOf } from '@/pages/admin/appearance/menus/PretendRoute';
import { Input, Slider, Switch, ToggleGroup, ToggleGroupItem } from '@ottabase/ui';
import { ChevronRight, Slash } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage, StageControl } from '../Stage';

const EXAMPLES: Array<[path: string, about: string]> = [
    ['/demo/cloudflare/rate-limiting', 'In the navigation'],
    ['/shop/bread/two-day_sourdough', 'Not in it'],
    ['/docs/guides/hosting/regions/europe/frankfurt', 'Long'],
    ['/', 'The top'],
];
const SEPARATORS = {
    chevron: { node: undefined, code: '' },
    slash: { node: <Slash className="size-3 -rotate-12" />, code: 'separator={<Slash />}' },
    word: { node: <span className="text-xs">in</span>, code: 'separator={<span>in</span>}' },
} as const;
type Separator = keyof typeof SEPARATORS;

export function BreadcrumbsDemoPage() {
    const [typed, setTyped] = useState(EXAMPLES[0][0]);
    const [path, setPath] = useState(typed);
    const [homeIcon, setHomeIcon] = useState(false);
    const [limit, setLimit] = useState(7);
    const [separator, setSeparator] = useState<Separator>('chevron');
    const inputId = useId();
    const iconId = useId();
    const maxItems = limit > 6 ? 0 : limit;

    // Every key is an address on the way to the one meant, so the trail waits until the typing rests
    useEffect(() => {
        const timer = setTimeout(() => setPath(toPath(typed)), 160);
        return () => clearTimeout(timer);
    }, [typed]);
    const go = (next: string) => {
        setTyped(next);
        setPath(next);
    };

    const options = [
        homeIcon && 'homeIcon',
        maxItems > 0 && `maxItems={${maxItems}}`,
        SEPARATORS[separator].code,
    ].filter(Boolean);

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="The way back, worked out from the address. Nobody has to write it for each page." />

            <Stage
                title="Type any address"
                description="Then walk back up the trail: the steps are links."
                bleed
                code={`import { Breadcrumbs } from '@/components/Breadcrumbs';\n\n<Breadcrumbs${options.length ? ` ${options.join(' ')}` : ''} />`}
                controls={
                    <>
                        <StageControl label="At most" className="[&>label]:whitespace-nowrap">
                            <Slider
                                value={[limit]}
                                onValueChange={([value]) => setLimit(value)}
                                min={3}
                                max={7}
                                step={1}
                                aria-label="Most steps to show"
                                className="w-28"
                            />
                            <span className="w-14 shrink-0 text-xs tabular-nums text-muted-foreground">
                                {maxItems ? `${maxItems} steps` : 'all steps'}
                            </span>
                        </StageControl>
                        <StageControl label="Between">
                            <ToggleGroup
                                type="single"
                                value={separator}
                                onValueChange={(value) => value && setSeparator(value as Separator)}
                                aria-label="Between the steps"
                            >
                                <ToggleGroupItem value="chevron" aria-label="Chevron">
                                    <ChevronRight className="draw-line" />
                                </ToggleGroupItem>
                                <ToggleGroupItem value="slash" aria-label="Slash">
                                    <Slash className="draw-line" />
                                </ToggleGroupItem>
                                <ToggleGroupItem value="word">in</ToggleGroupItem>
                            </ToggleGroup>
                        </StageControl>
                        <div className="flex h-9 items-center gap-2.5 text-sm">
                            <Switch id={iconId} checked={homeIcon} onCheckedChange={setHomeIcon} />
                            <label htmlFor={iconId} className="font-medium text-muted-foreground">
                                Home as an icon
                            </label>
                        </div>
                    </>
                }
            >
                <div className="flex flex-col gap-6 p-5 sm:p-8">
                    <div className="flex flex-col gap-3">
                        <label htmlFor={inputId} className="text-sm font-medium">
                            Address
                        </label>
                        <Input
                            id={inputId}
                            value={typed}
                            onChange={(event) => setTyped(event.target.value)}
                            onBlur={() => go(toPath(typed))}
                            spellCheck={false}
                            autoCapitalize="none"
                            autoComplete="off"
                            className="h-12 bg-card font-mono text-base"
                        />
                        <div role="group" aria-label="Addresses to try" className="flex flex-wrap gap-1.5">
                            {EXAMPLES.map(([example, about]) => (
                                <button
                                    key={example}
                                    type="button"
                                    aria-pressed={path === example}
                                    title={example}
                                    onClick={() => go(example)}
                                    className="h-8 rounded-full border bg-card px-3 text-[0.8125rem] text-subtle-foreground transition duration-fast ease-theme hover:border-input hover:text-foreground aria-pressed:border-accent-line aria-pressed:bg-accent aria-pressed:text-accent-foreground"
                                >
                                    {about}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="overflow-hidden rounded-xl border bg-card shadow-md">
                        <PretendRoute path={path} onGo={go}>
                            <div className="flex min-h-14 items-center gap-4 border-b bg-background px-4 py-3 sm:px-5">
                                <AppMark className="size-5 shrink-0" />
                                <Breadcrumbs
                                    homeIcon={homeIcon}
                                    maxItems={maxItems}
                                    separator={SEPARATORS[separator].node}
                                    className="min-w-0"
                                />
                            </div>
                        </PretendRoute>
                        <div className="flex flex-col gap-4 px-6 pb-12 pt-9 sm:px-10">
                            <p
                                key={path}
                                className="break-words text-3xl font-semibold tracking-[-0.04em] duration-slow ease-theme animate-in fade-in-0"
                            >
                                {titleOf(path)}
                            </p>
                            <span aria-hidden="true" className="flex flex-col gap-2.5">
                                {['w-3/4', 'w-4/5', 'w-2/5'].map((width) => (
                                    <span key={width} className={`h-2 rounded-full bg-secondary ${width}`} />
                                ))}
                            </span>
                        </div>
                    </div>
                </div>
            </Stage>

            <Facts
                items={[
                    {
                        title: 'Words from addresses',
                        text: 'Dashes and underscores become spaces, and short names like KV and i18n are spelled as they should be.',
                    },
                    {
                        title: 'Name the ones that matter',
                        text: 'A page in the navigation is called the same here. ROUTE_LABELS names the rest, if you want to.',
                    },
                    {
                        title: 'A long trail stays on one idea',
                        text: 'With a limit, the first step and the last ones stay. The middle folds into the dots: press them.',
                    },
                ]}
            />
        </div>
    );
}
