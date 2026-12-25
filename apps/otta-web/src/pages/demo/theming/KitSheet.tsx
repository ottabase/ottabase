import { KitScope } from '@/pages/admin/appearance/brand/KitScope';
import { curvePath } from '@/pages/admin/appearance/brand/panels/MotionPanel';
import { channelsToHex, faceName, solidColours, type Scheme } from '@/pages/admin/appearance/brand/tokens';
import type { ResolvedBrandTheme } from '@ottabase/brand-engine';
import { cn, useClipboard } from '@ottabase/ui';
import { Check } from 'lucide-react';
import { useState } from 'react';

export type SheetPart = 'colour' | 'type' | 'shape' | 'motion';

/** Colours that belong together, as one strip each. A token no family claims gets a strip of its own at the end. */
const FAMILIES: Array<[title: string, names: string[]]> = [
    ['primary', ['primary', 'primary-hover', 'primary-active', 'primary-foreground']],
    ['accent', ['accent', 'accent-line', 'accent-foreground']],
    ['secondary', ['secondary', 'secondary-foreground']],
    ['background', ['background', 'card', 'popover', 'muted']],
    ['foreground', ['foreground', 'subtle-foreground', 'muted-foreground', 'faint-foreground']],
    ['border', ['border', 'input', 'ring']],
    ...['success', 'warning', 'destructive', 'info', 'smoke', 'neutral'].map((tone): [string, string[]] => [
        tone,
        [tone, `${tone}-foreground`, `${tone}-text`, `${tone}-line`, `${tone}-soft`],
    ]),
    ['chart-1 to 8', Array.from({ length: 8 }, (_, index) => `chart-${index + 1}`)],
    ['chart-grid', ['chart-grid', 'chart-axis', 'chart-label']],
    [
        'sidebar',
        ['background', 'foreground', 'border', 'accent', 'accent-foreground', 'ring'].map((name) => `sidebar-${name}`),
    ],
];
const CLAIMED = new Set([...FAMILIES.flatMap(([, names]) => names), 'card-foreground', 'popover-foreground']);

/** A kit's own specification: every value it resolves to, set in itself. Press a colour to copy it. */
export function KitSheet({ theme, scheme, part }: { theme: ResolvedBrandTheme; scheme: Scheme; part: SheetPart }) {
    return (
        <KitScope theme={theme} scheme={scheme} className="@container bg-card p-6 sm:p-8">
            {part === 'colour' && <Colours colours={solidColours(theme.colors)} />}
            {part === 'type' && <Faces theme={theme} />}
            {part === 'shape' && <Shapes theme={theme} />}
            {part === 'motion' && <Moves theme={theme} />}
        </KitScope>
    );
}

function Colours({ colours }: { colours: Record<string, string> }) {
    const { copy } = useClipboard();
    const [copied, setCopied] = useState<string | null>(null);
    const known = (name: string) => /^[\d.]+ [\d.]+% [\d.]+%/.test(colours[name] ?? '');
    const families: Array<[string, string[]]> = [
        ...FAMILIES.map(([title, names]): [string, string[]] => [title, names.filter(known)]),
        ...Object.keys(colours)
            .filter((name) => !CLAIMED.has(name) && known(name))
            .map((name): [string, string[]] => [name, [name]]),
    ];
    return (
        <ul className="grid grid-cols-2 gap-x-4 gap-y-6 @md:gap-x-5 @3xl:grid-cols-3">
            {families.map(([title, family]) => (
                <li key={title} className="flex min-w-0 flex-col gap-2">
                    <span className="flex h-14 overflow-hidden rounded-md shadow-[inset_0_0_0_1px_hsl(var(--border))]">
                        {family.map((name) => {
                            const hex = channelsToHex(colours[name]);
                            return (
                                <button
                                    key={name}
                                    type="button"
                                    title={`${name}, ${hex}`}
                                    aria-label={`Copy ${name}, ${hex}`}
                                    onClick={() => {
                                        void copy(hex);
                                        setCopied(name);
                                    }}
                                    onPointerLeave={() => setCopied(null)}
                                    className="group/chip flex min-w-0 flex-1 items-center justify-center shadow-[inset_0_0_0_1px_hsl(var(--border)/0.6)] transition-[flex-grow] duration-normal ease-theme hover:grow-[2.2] focus-visible:relative focus-visible:z-10 focus-visible:grow-[2.2]"
                                    style={{ backgroundColor: hex }}
                                >
                                    <span className="rounded-full bg-card px-1.5 py-0.5 font-mono text-[0.6875rem] text-foreground opacity-0 shadow-sm transition-opacity duration-fast group-hover/chip:opacity-100 group-focus-visible/chip:opacity-100">
                                        {copied === name ? <Check className="draw-in size-3.5" /> : hex}
                                    </span>
                                </button>
                            );
                        })}
                    </span>
                    <span className="flex items-baseline justify-between gap-2 font-mono text-xs">
                        <span className="truncate">{title}</span>
                        <span className="shrink-0 text-muted-foreground">{channelsToHex(colours[family[0]])}</span>
                    </span>
                </li>
            ))}
        </ul>
    );
}

const SAMPLES: Record<string, string> = {
    heading: 'Bread that was dough this morning',
    body: 'Order before nine and it is at your door by noon, still warm.',
    handwriting: 'Still warm, most days',
    mono: 'ORDER-2041  $18.40',
};

function Faces({ theme }: { theme: ResolvedBrandTheme }) {
    return (
        <dl className="flex flex-col divide-y">
            {Object.entries(theme.typography).map(([role, face]) => (
                <div
                    key={role}
                    className="grid gap-x-8 gap-y-2 py-6 first:pt-0 last:pb-0 @2xl:grid-cols-[11rem_minmax(0,1fr)]"
                >
                    <dt className="flex flex-col gap-1">
                        <span className="text-sm font-medium">{faceName(face.fontFamily)}</span>
                        <span className="font-mono text-xs text-muted-foreground">--font-{role}</span>
                    </dt>
                    <dd
                        className={cn(
                            'min-w-0 break-words',
                            role === 'heading' ? 'text-4xl' : role === 'handwriting' ? 'text-3xl' : 'text-lg',
                        )}
                        style={{
                            fontFamily: `var(--font-${role})`,
                            fontWeight: `var(--typography-${role}-weight)`,
                            lineHeight: `var(--typography-${role}-line-height)`,
                            letterSpacing: `var(--typography-${role}-spacing)`,
                        }}
                    >
                        {SAMPLES[role] ?? SAMPLES.body}
                    </dd>
                </div>
            ))}
        </dl>
    );
}

function Shapes({ theme }: { theme: ResolvedBrandTheme }) {
    return (
        <div className="flex flex-col gap-8">
            <div className="grid grid-cols-2 gap-5 @lg:grid-cols-5">
                {(['sm', 'md', 'lg', 'xl', 'full'] as const).map((size) => (
                    <div key={size} className="flex flex-col gap-2">
                        <span
                            className={cn(
                                'h-20 border bg-accent',
                                {
                                    sm: 'rounded-sm',
                                    md: 'rounded-md',
                                    lg: 'rounded-lg',
                                    xl: 'rounded-xl',
                                    full: 'rounded-full',
                                }[size],
                            )}
                        />
                        <span className="font-mono text-xs text-muted-foreground">rounded-{size}</span>
                    </div>
                ))}
            </div>
            <div className="grid grid-cols-2 gap-5 @lg:grid-cols-5">
                {['xs', 'sm', 'md', 'lg', 'xl'].map((size) => (
                    <div key={size} className="flex flex-col gap-2">
                        <span
                            className="h-20 rounded-lg border bg-card"
                            style={{ boxShadow: `var(--shadow-${size})` }}
                        />
                        <span className="font-mono text-xs text-muted-foreground">shadow-{size}</span>
                    </div>
                ))}
            </div>
            <dl className="grid gap-x-8 gap-y-3 border-t pt-5 @lg:grid-cols-3">
                {Object.entries(theme.spacing).map(([name, value]) => (
                    <div key={name} className="flex items-center gap-3">
                        <span className="h-4 shrink-0 bg-primary" style={{ width: value }} />
                        <dt className="font-mono text-xs text-muted-foreground">--spacing-{name}</dt>
                        <dd className="ml-auto font-mono text-xs">{value}</dd>
                    </div>
                ))}
            </dl>
        </div>
    );
}

function Moves({ theme }: { theme: ResolvedBrandTheme }) {
    const { motion } = theme;
    const [run, setRun] = useState(0);
    const rows = [
        { name: 'fast', value: motion.durationFast, on: 'Hovers and switches' },
        { name: 'normal', value: motion.durationNormal, on: 'Menus, tabs, messages' },
        { name: 'slow', value: motion.durationSlow, on: 'Panels, pages, charts' },
    ];
    return (
        <div className="grid items-center gap-8 @2xl:grid-cols-[minmax(0,1fr)_12rem]">
            <button
                type="button"
                onPointerEnter={() => setRun((count) => count + 1)}
                onClick={() => setRun((count) => count + 1)}
                aria-label="Run the three speeds again"
                className="flex flex-col gap-6 rounded-lg text-left"
            >
                <style>{`@keyframes sheet-run{from{left:0}to{left:calc(100% - 1.25rem)}}`}</style>
                {rows.map((row) => (
                    <span key={row.name} className="flex flex-col gap-2">
                        <span className="flex items-baseline justify-between gap-3 text-sm">
                            <span className="font-medium">{row.on}</span>
                            <span className="font-mono text-xs text-muted-foreground">
                                duration-{row.name} {row.value}
                            </span>
                        </span>
                        <span className="relative block h-5">
                            <span className="absolute inset-x-0 top-1/2 h-px bg-input" />
                            <span
                                key={run}
                                className="absolute top-0 size-5 rounded-full bg-primary"
                                style={{ animation: `sheet-run var(--duration-${row.name}) var(--ease) forwards` }}
                            />
                        </span>
                    </span>
                ))}
            </button>
            <figure className="flex flex-col gap-3">
                <svg viewBox="-6 -30 112 140" className="w-full overflow-visible text-primary" aria-hidden="true">
                    <path d="M0 100H100V0" fill="none" stroke="hsl(var(--border))" strokeWidth="1" />
                    <path
                        d={curvePath(motion.easing)}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="3.5"
                        strokeLinecap="round"
                    />
                </svg>
                <figcaption className="break-words font-mono text-xs text-muted-foreground">{motion.easing}</figcaption>
            </figure>
        </div>
    );
}
