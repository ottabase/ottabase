import { GlideMarker, Input, cn, useGlide } from '@ottabase/ui';
import { Check, TriangleAlert } from 'lucide-react';
import { useId } from 'react';
import { exampleOf, inOrder, judge, sayCover, toPath, type RouteRule, type RuleState } from './routes';

/** Type or paste an address; the addresses the rules are about are one press away. */
export function AddressField({
    value,
    onChange,
    rules,
    label = 'Address',
}: {
    value: string;
    onChange: (value: string) => void;
    rules: RouteRule[];
    label?: string;
}) {
    const id = useId();
    const path = toPath(value);
    const examples = [...new Set(inOrder(rules).map((rule) => exampleOf(rule.pathPattern)))].slice(0, 5);
    return (
        <div className="flex flex-col gap-3">
            <label htmlFor={id} className="text-sm font-medium">
                {label}
            </label>
            <Input
                id={id}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                onBlur={() => onChange(path)}
                placeholder="/blog/a-post"
                spellCheck={false}
                autoCapitalize="none"
                autoComplete="off"
                className="h-12 font-mono text-base"
            />
            {examples.length > 1 && (
                <div role="group" aria-label="Addresses to try" className="flex flex-wrap gap-1.5">
                    {examples.map((example) => (
                        <button
                            key={example}
                            type="button"
                            aria-pressed={path === example}
                            onClick={() => onChange(example)}
                            className="h-8 max-w-full truncate rounded-full border px-3 font-mono text-xs text-subtle-foreground transition duration-fast ease-theme hover:border-input hover:text-foreground aria-pressed:border-accent-line aria-pressed:bg-accent aria-pressed:text-accent-foreground"
                        >
                            {example}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}

const SAID: Record<RuleState, string> = {
    wins: 'Wins',
    tied: 'Tied',
    outranked: 'Matches, outranked',
    silent: '',
};

export interface RuleRow<R extends RouteRule> {
    rule: R;
    key: string;
    frame: string;
    kit?: string;
    /** The kit's brand colour, as CSS. */
    swatch?: string;
    /** Something wrong with it, in a few words. */
    problem?: string;
    /** It changes values of its kit. */
    changed?: boolean;
}

/**
 * The rules in the order the app tries them, with the marker on the one that decides for `address`. Type another address
 * and the marker travels to the rule that takes over. With `onOpen` a row opens its rule.
 */
export function RuleList<R extends RouteRule>({
    rows,
    address,
    onOpen,
}: {
    rows: RuleRow<R>[];
    address: string;
    onOpen?: (key: string) => void;
}) {
    const glide = useGlide<HTMLOListElement>({ hover: false });
    const { states } = judge(
        toPath(address),
        rows.map((row) => row.rule),
    );
    const ordered = inOrder(rows.map((row) => row.rule)).map((rule) => rows.find((row) => row.rule === rule)!);
    const withKit = rows.some((row) => row.kit);
    const columns = withKit
        ? 'sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_3.5rem]'
        : 'sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_3.5rem]';

    return (
        <div className="flex flex-col">
            <div
                aria-hidden="true"
                className={cn(
                    'hidden gap-x-5 border-b px-4 pb-2 text-xs font-medium text-muted-foreground sm:grid',
                    columns,
                )}
            >
                <span>Address</span>
                <span>Frame</span>
                {withKit && <span>Kit</span>}
                <span className="text-right">Priority</span>
            </div>
            <ol ref={glide} className="relative isolate flex flex-col">
                <GlideMarker variant="rail" />
                {ordered.map((row) => {
                    const state = states.get(row.rule) ?? 'silent';
                    const decides = state === 'wins' || state === 'tied';
                    return (
                        <li
                            key={row.key}
                            data-glide-item=""
                            aria-current={state === 'wins' ? 'true' : undefined}
                            className={cn(
                                'relative grid min-h-16 grid-cols-6 items-center gap-x-5 gap-y-1 rounded-md px-4 py-3 text-sm transition-colors duration-normal ease-theme',
                                columns,
                                state === 'silent' ? 'text-muted-foreground' : 'text-foreground',
                                onOpen && 'hover:text-foreground',
                            )}
                        >
                            <span className="flex min-w-0 flex-col gap-1 max-sm:col-span-5">
                                <span className="flex min-w-0 flex-wrap items-center gap-x-2.5">
                                    {onOpen ? (
                                        <button
                                            type="button"
                                            onClick={() => onOpen(row.key)}
                                            className="min-w-0 truncate font-mono text-[0.8125rem] font-medium outline-hidden after:absolute after:inset-0 after:rounded-md after:content-[''] hover:underline hover:underline-offset-4 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring"
                                        >
                                            {row.rule.pathPattern || 'No address yet'}
                                        </button>
                                    ) : (
                                        <span className="min-w-0 truncate font-mono text-[0.8125rem] font-medium">
                                            {row.rule.pathPattern}
                                        </span>
                                    )}
                                    {SAID[state] && (
                                        <span
                                            className={cn(
                                                'inline-flex shrink-0 items-center gap-1 text-xs font-medium',
                                                state === 'wins'
                                                    ? 'text-accent-foreground'
                                                    : state === 'tied'
                                                      ? 'text-warning-text'
                                                      : 'text-muted-foreground',
                                            )}
                                        >
                                            {state === 'wins' && <Check className="draw-in size-3.5" />}
                                            {state === 'tied' && <TriangleAlert className="size-3.5" />}
                                            {SAID[state]}
                                        </span>
                                    )}
                                </span>
                                <span
                                    className={cn(
                                        'text-xs',
                                        row.problem ? 'text-warning-text' : 'truncate text-muted-foreground',
                                    )}
                                >
                                    {row.problem ?? sayCover(row.rule.pathPattern)}
                                </span>
                            </span>
                            <span
                                className={cn(
                                    'min-w-0 truncate max-sm:order-3 max-sm:col-span-3',
                                    decides && 'font-medium',
                                )}
                            >
                                {row.frame}
                            </span>
                            {withKit && (
                                <span className="flex min-w-0 items-center gap-2 max-sm:order-4 max-sm:col-span-3 max-sm:justify-end">
                                    <span
                                        className="size-3 shrink-0 rounded-full shadow-[inset_0_0_0_1px_hsl(var(--foreground)/0.15)]"
                                        style={{ backgroundColor: row.swatch }}
                                    />
                                    <span className="min-w-0 truncate">
                                        {row.kit}
                                        {row.changed && <span className="text-muted-foreground">, changed here</span>}
                                    </span>
                                </span>
                            )}
                            <span className="text-right font-mono text-[0.8125rem] tabular-nums max-sm:order-2">
                                {row.rule.priority ?? 0}
                            </span>
                        </li>
                    );
                })}
            </ol>
        </div>
    );
}
