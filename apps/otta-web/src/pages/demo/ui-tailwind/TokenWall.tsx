import { channelsToHex } from '@/pages/admin/appearance/brand/tokens';
import { ToggleGroup, ToggleGroupItem, cn, useClipboard } from '@ottabase/ui';
import { Check } from 'lucide-react';
import { useTheme } from 'next-themes';
import { toast } from 'sonner';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
    ANIMATIONS,
    CURVES,
    FACES,
    FAMILIES,
    RADII,
    SHADOWS,
    SIZES,
    SPACES,
    SPEEDS,
    resolveCss,
    type Token,
} from './tokens';

export type CopyAs = 'class' | 'variable' | 'value';
export type WallPart = 'colour' | 'shape' | 'type' | 'motion';

/** Every token as the thing it is. Pressing one copies it, in the form you chose. */
export function TokenWall({ part, copyAs }: { part: WallPart; copyAs: CopyAs }) {
    const { resolvedTheme } = useTheme();
    const root = useRef<HTMLDivElement>(null);
    const [read, setRead] = useState<(variable: string) => string>(() => () => '');
    const [last, setLast] = useState<string | null>(null);
    const { copy, copied: fresh, error } = useClipboard();
    const copied = fresh ? last : null;

    useLayoutEffect(() => {
        if (!root.current) return;
        const take = () => {
            const style = getComputedStyle(root.current!);
            const values = new Map<string, string>();
            setRead(() => (variable: string) => {
                if (!values.has(variable)) values.set(variable, style.getPropertyValue(variable).trim());
                return values.get(variable)!;
            });
        };
        take();
        const watch = new MutationObserver(take);
        const host = root.current.closest('[data-slot="stage"]');
        if (host) watch.observe(host, { subtree: true, attributes: true, attributeFilter: ['class'] });
        return () => watch.disconnect();
    }, [resolvedTheme]);

    const valueOf = useCallback(
        ({ css }: Token) =>
            css.startsWith('hsl(') ? channelsToHex(read(css.slice('hsl(var('.length, -2))) : resolveCss(css, read),
        [read],
    );
    const take = (token: Token) => {
        setLast(token.className);
        void copy({ class: token.className, variable: token.css, value: valueOf(token) }[copyAs]);
    };
    useEffect(() => {
        if (error) toast.error('It was not copied', { description: 'The browser did not allow it.' });
    }, [error]);
    const props = { valueOf, copied, take };

    return (
        <div ref={root} className="@container w-full bg-card p-5 sm:p-8">
            <span role="status" className="sr-only">
                {copied && 'Copied'}
            </span>
            {part === 'colour' && (
                <ul className="grid gap-x-6 gap-y-7 @lg:grid-cols-2 @4xl:grid-cols-3">
                    {FAMILIES.map(([title, tokens]) => (
                        <Family key={title} title={title} tokens={tokens} {...props} />
                    ))}
                </ul>
            )}
            {part === 'shape' && (
                <div className="flex flex-col gap-10">
                    <Row>
                        {RADII.map((token) => (
                            <Piece key={token.className} token={token} {...props}>
                                <span
                                    className={cn(
                                        'block h-20 w-full border border-input bg-background',
                                        token.className,
                                    )}
                                />
                            </Piece>
                        ))}
                    </Row>
                    <Row>
                        {SHADOWS.map((token) => (
                            <Piece key={token.className} token={token} {...props}>
                                <span className={cn('block h-20 w-full rounded-lg border bg-card', token.className)} />
                            </Piece>
                        ))}
                    </Row>
                    <Row>
                        {SPACES.map((token) => (
                            <Piece key={token.className} token={token} {...props}>
                                <span className={cn('flex rounded-lg bg-accent', token.className)}>
                                    <span className="h-12 w-full rounded-sm border bg-card" />
                                </span>
                            </Piece>
                        ))}
                    </Row>
                </div>
            )}
            {part === 'type' && (
                <div className="flex flex-col gap-10">
                    <div className="grid gap-6 @xl:grid-cols-2">
                        {FACES.map((token) => (
                            <Piece key={token.className} token={token} {...props}>
                                <span className={cn('block truncate text-3xl leading-snug', token.className)}>
                                    Bread that was dough
                                </span>
                            </Piece>
                        ))}
                    </div>
                    <div className="flex flex-wrap items-end gap-x-7 gap-y-6">
                        {SIZES.map((token) => (
                            <Piece key={token.className} token={token} narrow {...props}>
                                <span
                                    className={cn(
                                        'block font-heading font-semibold tracking-[-0.04em]',
                                        token.className,
                                    )}
                                >
                                    Aa
                                </span>
                            </Piece>
                        ))}
                    </div>
                </div>
            )}
            {part === 'motion' && (
                <div className="flex flex-col gap-10">
                    <div className="flex flex-col gap-6">
                        {SPEEDS.map((token) => (
                            <Piece key={token.className} token={token} {...props}>
                                <Runner className={cn(token.className, 'ease-theme')} />
                            </Piece>
                        ))}
                    </div>
                    <div className="grid gap-6 @xl:grid-cols-2">
                        {CURVES.map((token) => (
                            <Piece key={token.className} token={token} {...props}>
                                <Runner className={cn(token.className, 'duration-700')} />
                            </Piece>
                        ))}
                    </div>
                    <div className="grid grid-cols-2 gap-x-5 gap-y-6 @lg:grid-cols-3">
                        {ANIMATIONS.map((token) => (
                            <Piece key={token.className} token={token} {...props}>
                                <span
                                    aria-hidden="true"
                                    className="flex h-20 w-full items-center justify-center overflow-hidden rounded-lg border bg-background p-3"
                                >
                                    {MOVES[token.className]}
                                </span>
                            </Piece>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}

interface Hands {
    valueOf: (token: Token) => string;
    copied: string | null;
    take: (token: Token) => void;
}

/** The thing each animation was made for. It runs while the pointer is there. */
const MOVES: Record<string, ReactNode> = {
    'animate-page-in': (
        <span className="flex w-4/5 flex-col gap-1.5 group-hover/piece:animate-page-in group-focus-visible/piece:animate-page-in">
            <span className="h-2.5 w-1/2 rounded-full bg-primary" />
            <span className="h-1.5 rounded-full bg-secondary" />
            <span className="h-1.5 w-3/4 rounded-full bg-secondary" />
        </span>
    ),
    'animate-accordion-down': (
        <Fold className="group-hover/piece:animate-accordion-down group-focus-visible/piece:animate-accordion-down" />
    ),
    'animate-accordion-up': (
        <Fold className="group-hover/piece:animate-accordion-up group-focus-visible/piece:animate-accordion-up" />
    ),
    'animate-shimmer': (
        <span className="h-3 w-4/5 rounded-full bg-[linear-gradient(90deg,hsl(var(--secondary))_0%,hsl(var(--card))_50%,hsl(var(--secondary))_100%)] bg-[length:200%_100%] group-hover/piece:animate-shimmer group-focus-visible/piece:animate-shimmer" />
    ),
    'animate-live': (
        <span className="size-2.5 rounded-full bg-success text-success group-hover/piece:animate-live group-focus-visible/piece:animate-live" />
    ),
    'animate-caret-blink': (
        <span className="flex items-center gap-1 font-mono text-sm">
            4 2
            <span className="h-4 w-px bg-foreground group-hover/piece:animate-caret-blink group-focus-visible/piece:animate-caret-blink" />
        </span>
    ),
};

function Fold({ className }: { className: string }) {
    return (
        <span className="flex w-4/5 flex-col gap-1.5 self-start">
            <span className="h-2 w-1/2 rounded-full bg-primary" />
            <span
                className={cn('flex h-9 flex-col gap-1.5 overflow-hidden', className)}
                style={{ '--radix-accordion-content-height': '2.25rem' } as React.CSSProperties}
            >
                <span className="h-1.5 shrink-0 rounded-full bg-secondary" />
                <span className="h-1.5 w-3/4 shrink-0 rounded-full bg-secondary" />
                <span className="h-1.5 w-1/2 shrink-0 rounded-full bg-secondary" />
            </span>
        </span>
    );
}

const Row = ({ children }: { children: ReactNode }) => (
    <div className="grid grid-cols-2 gap-x-5 gap-y-6 @lg:grid-cols-3 @3xl:grid-cols-6">{children}</div>
);

/** A track with something on it that runs to the other end while the pointer is there. */
const Runner = ({ className }: { className: string }) => (
    <span className="relative block h-8 overflow-hidden rounded-full border bg-background">
        <span
            className={cn(
                'absolute inset-y-1 left-1 w-6 rounded-full bg-primary transition-[left] group-hover/piece:left-[calc(100%-1.75rem)] group-focus-visible/piece:left-[calc(100%-1.75rem)]',
                className,
            )}
        />
    </span>
);

function Piece({
    token,
    narrow,
    children,
    valueOf,
    copied,
    take,
}: Hands & { token: Token; narrow?: boolean; children: ReactNode }) {
    const { className } = token;
    return (
        <button
            type="button"
            onClick={() => take(token)}
            title={valueOf(token) || undefined}
            aria-label={`Copy ${className}`}
            className={cn('group/piece flex min-w-0 flex-col gap-2 rounded-md text-left', narrow && 'items-start')}
        >
            {children}
            <span className="flex h-5 max-w-full items-center gap-1 font-mono text-xs text-muted-foreground transition-colors duration-fast group-hover/piece:text-foreground">
                {copied === className && <Check className="draw-in size-3.5 shrink-0 text-primary" />}
                <span className="truncate">{copied === className ? 'Copied' : className}</span>
            </span>
        </button>
    );
}

/** Colours that belong together as one strip. Its caption says which one the pointer is on. */
function Family({ title, tokens, valueOf, copied, take }: Hands & { title: string; tokens: Token[] }) {
    const [on, setOn] = useState<Token>(tokens[0]);
    return (
        <li className="flex min-w-0 flex-col gap-2" onPointerLeave={() => setOn(tokens[0])}>
            <span className="text-[0.8125rem] font-medium">{title.charAt(0).toUpperCase() + title.slice(1)}</span>
            <span className="flex h-16 divide-x overflow-hidden rounded-md border">
                {tokens.map((token) => (
                    <button
                        key={token.className}
                        type="button"
                        aria-label={`Copy ${token.className}`}
                        onPointerEnter={() => setOn(token)}
                        onFocus={() => setOn(token)}
                        // A finger has already left by the time it counts as a press
                        onClick={() => {
                            setOn(token);
                            take(token);
                        }}
                        className="min-w-0 flex-1 transition-[flex-grow] duration-normal ease-theme hover:grow-[1.8] focus-visible:relative focus-visible:z-10 focus-visible:grow-[1.8] focus-visible:-outline-offset-2"
                        style={{ backgroundColor: token.css }}
                    />
                ))}
            </span>
            <span className="flex h-5 items-center justify-between gap-3 font-mono text-xs">
                <span className="flex min-w-0 items-center gap-1">
                    {copied === on.className && <Check className="draw-in size-3.5 shrink-0 text-primary" />}
                    <span className="truncate">{copied === on.className ? 'Copied' : on.className}</span>
                </span>
                <span className="shrink-0 text-muted-foreground">{valueOf(on)}</span>
            </span>
        </li>
    );
}

/** What pressing a token copies. */
export function CopyAsControl({ value, onChange }: { value: CopyAs; onChange: (value: CopyAs) => void }) {
    return (
        <ToggleGroup
            type="single"
            value={value}
            onValueChange={(next) => next && onChange(next as CopyAs)}
            aria-label="Copy as"
        >
            <ToggleGroupItem value="class">Class</ToggleGroupItem>
            <ToggleGroupItem value="variable">Variable</ToggleGroupItem>
            <ToggleGroupItem value="value">Value</ToggleGroupItem>
        </ToggleGroup>
    );
}
