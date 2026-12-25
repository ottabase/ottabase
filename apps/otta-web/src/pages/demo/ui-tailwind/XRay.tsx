import { channelsToHex, hexToChannels } from '@/pages/admin/appearance/brand/tokens';
import { Button, ColorInput, CopyButton, Slider, cn } from '@ottabase/ui';
import { ArrowUpRight, Plus, RotateCcw } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { radiusRule, readClasses, type ClassToken } from './tokens';

/** The parts of the card, each with the classes it is really drawn with. */
const PARTS = {
    card: { name: 'The card', classes: 'rounded-xl border-border bg-card text-card-foreground shadow-md' },
    title: { name: 'The title', classes: 'font-heading text-foreground' },
    line: { name: 'The line under it', classes: 'text-muted-foreground' },
    chip: { name: 'The state', classes: 'border-success-line bg-success-soft text-success-text' },
    figure: { name: 'The figure', classes: 'font-mono text-foreground' },
    bar: { name: 'The bars', classes: 'rounded-sm bg-chart-1' },
    second: { name: 'The other bars', classes: 'rounded-sm bg-chart-2' },
    field: { name: 'The field', classes: 'rounded-md border-input bg-background text-foreground' },
    button: {
        name: 'The button',
        classes:
            'rounded-md bg-primary text-primary-foreground duration-fast ease-theme hover:bg-primary-hover active:bg-primary-active',
    },
    quiet: { name: 'The quiet button', classes: 'rounded-md text-subtle-foreground hover:bg-secondary' },
} as const;
type PartId = keyof typeof PARTS;

const BARS = [
    [42, 20],
    [56, 28],
    [38, 24],
    [70, 34],
    [84, 46],
    [62, 40],
    [92, 52],
];

/**
 * A card you can see through. Pointing at a part shows its classes, the variable each one reads and what is in it, and
 * a value changed there changes everything on this stage that reads it, nothing else on the page.
 */
export function XRay() {
    const { resolvedTheme } = useTheme();
    const scope = useRef<HTMLDivElement>(null);
    // What the pointer is on; a press holds one, so the way to the controls does not lead across the others
    const [seenPart, setSeenPart] = useState<PartId>('button');
    const [held, setHeld] = useState<PartId | null>(null);
    const part = held ?? seenPart;
    const [own, setOwn] = useState<Record<string, string>>({});
    const [values, setValues] = useState<Record<string, string>>({});
    const tokens = readClasses(PARTS[part].classes);

    const read = useCallback(() => {
        if (!scope.current) return;
        const style = getComputedStyle(scope.current);
        const all = Object.values(PARTS).flatMap(({ classes }) => readClasses(classes));
        setValues(Object.fromEntries(all.map(({ variable }) => [variable, style.getPropertyValue(variable).trim()])));
    }, []);
    // The stage has a dark switch of its own, which only changes a class above this
    useLayoutEffect(() => {
        read();
        const host = scope.current?.closest('[data-slot="stage"]');
        if (!host) return;
        const watch = new MutationObserver(read);
        watch.observe(host, { subtree: true, attributes: true, attributeFilter: ['class'] });
        return () => watch.disconnect();
    }, [read, resolvedTheme, own]);

    const point = (id: PartId) => ({
        'data-part': id,
        'data-on': part === id ? (held ? 'held' : 'seen') : undefined,
        onPointerEnter: (event: React.PointerEvent) => event.pointerType === 'mouse' && setSeenPart(id),
        onFocus: () => setSeenPart(id),
        // The innermost part wins: a press on the button is not one on the card
        onClick: (event: React.MouseEvent) => {
            event.stopPropagation();
            setSeenPart(id);
            setHeld((now) => (now === id ? null : id));
        },
    });
    const seen =
        'relative cursor-default outline-1 outline-dashed outline-transparent outline-offset-4 transition-[outline-color] duration-fast ease-theme data-[on]:outline-primary data-[on=held]:outline-2 data-[on=held]:outline-solid';

    return (
        <div
            ref={scope}
            style={own as React.CSSProperties}
            className="grid w-full grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_26rem]"
        >
            <div className="flex items-center justify-center p-6 sm:p-10">
                <div
                    {...point('card')}
                    className={cn(
                        seen,
                        PARTS.card.classes,
                        'flex w-full max-w-sm flex-col gap-5 border p-6 outline-offset-[6px]',
                    )}
                >
                    <div className="flex items-start justify-between gap-4">
                        <div className="flex min-w-0 flex-col gap-1">
                            <span
                                {...point('title')}
                                className={cn(seen, PARTS.title.classes, 'text-lg font-semibold tracking-[-0.03em]')}
                            >
                                Orders this week
                            </span>
                            <span {...point('line')} className={cn(seen, PARTS.line.classes, 'text-sm')}>
                                Against the week before.
                            </span>
                        </div>
                        <span
                            {...point('chip')}
                            className={cn(
                                seen,
                                PARTS.chip.classes,
                                'inline-flex h-6 shrink-0 items-center gap-1 rounded-full border px-2 text-xs font-medium outline-offset-2',
                            )}
                        >
                            <ArrowUpRight className="size-3" />
                            18%
                        </span>
                    </div>
                    <span
                        {...point('figure')}
                        className={cn(seen, PARTS.figure.classes, 'self-start text-4xl font-medium tracking-[-0.05em]')}
                    >
                        3,820
                    </span>
                    <div className="flex h-24 items-end gap-2" aria-hidden="true">
                        {BARS.map(([now, before], index) => (
                            <span key={index} className="flex h-full flex-1 items-end gap-0.5">
                                <span
                                    {...point('second')}
                                    className={cn(
                                        PARTS.second.classes,
                                        'flex-1 transition-opacity',
                                        part === 'bar' && 'opacity-35',
                                    )}
                                    style={{ height: `${before}%` }}
                                />
                                <span
                                    {...point('bar')}
                                    className={cn(
                                        PARTS.bar.classes,
                                        'flex-1 transition-opacity',
                                        part === 'second' && 'opacity-35',
                                    )}
                                    style={{ height: `${now}%` }}
                                />
                            </span>
                        ))}
                    </div>
                    <input
                        {...point('field')}
                        aria-label="Note"
                        defaultValue="Bake more rye"
                        className={cn(
                            seen,
                            PARTS.field.classes,
                            'h-9 cursor-text border px-3 text-sm outline-offset-2',
                        )}
                    />
                    <div className="flex gap-2">
                        <button
                            type="button"
                            {...point('button')}
                            className={cn(
                                seen,
                                PARTS.button.classes,
                                'inline-flex h-9 items-center gap-1.5 px-4 text-sm font-medium transition-colors outline-offset-2',
                            )}
                        >
                            <Plus className="size-4" />
                            New order
                        </button>
                        <button
                            type="button"
                            {...point('quiet')}
                            className={cn(seen, PARTS.quiet.classes, 'h-9 px-4 text-sm font-medium outline-offset-2')}
                        >
                            See all
                        </button>
                    </div>
                </div>
            </div>

            <div className="flex flex-col gap-1 border-t bg-card p-5 sm:p-6 lg:h-[37rem] lg:overflow-y-auto lg:border-l lg:border-t-0">
                <div className="flex h-8 items-center justify-between gap-3">
                    <h3 className="font-heading text-[0.9375rem] font-semibold tracking-[-0.02em]" aria-live="polite">
                        {PARTS[part].name}
                    </h3>
                    {Object.keys(own).length > 0 && (
                        <Button variant="ghost" size="sm" onClick={() => setOwn({})}>
                            <RotateCcw className="draw-line" />
                            Put it back
                        </Button>
                    )}
                </div>
                <ul className="flex flex-col divide-y">
                    {tokens.map((token) => (
                        <TokenRow
                            key={token.className}
                            token={token}
                            value={values[token.variable] ?? ''}
                            onChange={(value) => setOwn((now) => ({ ...now, [token.variable]: value }))}
                        />
                    ))}
                </ul>
            </div>
        </div>
    );
}

/** One class, followed to what it is made of. */
function TokenRow({ token, value, onChange }: { token: ClassToken; value: string; onChange: (value: string) => void }) {
    const pixels = Math.round(Number.parseFloat(value) * 16) || 0;
    return (
        <li className="group/token flex min-h-[4.25rem] items-center justify-between gap-4 py-2.5">
            <div className="flex min-w-0 flex-col gap-0.5">
                <span className="flex items-center gap-1">
                    <code className="min-w-0 truncate text-[0.8125rem] font-medium" title={token.className}>
                        {token.className}
                    </code>
                    <CopyButton
                        value={token.className}
                        label={token.className}
                        className="-my-1.5 size-8 shrink-0 opacity-0 transition-opacity duration-fast focus-visible:opacity-100 group-hover/token:opacity-100 max-lg:opacity-100"
                    />
                </span>
                <span className="truncate font-mono text-xs text-muted-foreground">
                    {token.kind === 'radius' ? radiusRule(token.className) : token.variable}
                </span>
            </div>
            {token.kind === 'colour' ? (
                <ColorInput
                    value={channelsToHex(value)}
                    onChange={(hex) => {
                        const channels = hex && hexToChannels(hex);
                        if (channels) onChange(channels);
                    }}
                    aria-label={`${token.variable} as hex`}
                    pickerLabel={`Pick ${token.variable}`}
                    className="w-[7.75rem] shrink-0"
                />
            ) : token.kind === 'radius' ? (
                <div className="flex w-[7.75rem] shrink-0 items-center gap-2.5">
                    <Slider
                        value={[pixels]}
                        onValueChange={([next]) => onChange(`${next / 16}rem`)}
                        max={24}
                        step={1}
                        aria-label="--radius in pixels"
                    />
                    <span className="w-9 shrink-0 text-right font-mono text-xs tabular-nums">{pixels}px</span>
                </div>
            ) : (
                <code className="max-w-[50%] truncate text-right text-xs" title={value}>
                    {value.replace(/['"]/g, '')}
                </code>
            )}
        </li>
    );
}
