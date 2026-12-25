import type { TokenCursors } from '@ottabase/brand-engine';
import { CURSOR_SVG_REGISTRY, getCursorSvg, resolveCursor } from '@ottabase/brand-engine';
import {
    Button,
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    Field,
    FieldError,
    FieldLabel,
    Input,
    Popover,
    PopoverContent,
    PopoverTrigger,
    Textarea,
    cn,
} from '@ottabase/ui';
import {
    Ban,
    CircleHelp,
    Crosshair,
    Grab,
    GripVertical,
    Hand,
    LoaderCircle,
    MousePointer2,
    Move,
    Pointer,
    RotateCcw,
    TextCursor,
    type LucideIcon,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
    dropCategories,
    isDisabled,
    isSplit,
    readCategory,
    seeded,
    setDisabled,
    setSplit,
    type EditScope,
} from '../tokens';
import type { Studio } from '../studio';
import { SchemeSwitch, SwitchRow } from './bits';

const svgToCursor = (svg: string) => `url("data:image/svg+xml;utf8,${encodeURIComponent(svg.trim())}"), auto`;
const svgSrc = (svg: string) => `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;

/** The drawing inside a stored value: `svg:` markup or a data address. */
function svgInside(value: string): string {
    const text = value.trim();
    if (text.toLowerCase().startsWith('svg:')) return text.slice(4).trim();
    const match = text.match(/url\s*\(\s*["']?data:image\/svg\+xml(?:;(?:utf8|charset=utf-8))?,([^"')]+)["']?\s*\)/i);
    if (!match) return '';
    try {
        return decodeURIComponent(match[1].replace(/"/g, ''));
    } catch {
        return '';
    }
}

/** Anything in a drawing that could run or load something. */
const UNSAFE: Array<{ pattern: RegExp; what: string }> = [
    { pattern: /<script[\s>]/i, what: 'a script' },
    { pattern: /javascript\s*:/i, what: 'a javascript: address' },
    { pattern: /vbscript\s*:/i, what: 'a vbscript: address' },
    { pattern: /data\s*:\s*text\s*\/\s*html/i, what: 'an embedded page' },
    { pattern: /\bon\w+\s*=/i, what: 'an event handler such as onload' },
    { pattern: /<\s*foreignObject/i, what: 'a foreignObject' },
    { pattern: /<\s*object[\s>]/i, what: 'an object tag' },
    { pattern: /<\s*embed[\s>]/i, what: 'an embed tag' },
    { pattern: /<\s*iframe/i, what: 'an iframe' },
    { pattern: /<\s*\?xml/i, what: 'an XML declaration' },
];

/** Why a drawing cannot be used, or null when it can. */
export function svgProblem(svg: string): string | null {
    if (!/<svg[\s>]/i.test(svg)) return 'Paste the whole drawing, from <svg to </svg>.';
    const found = UNSAFE.find(({ pattern }) => pattern.test(svg));
    return found ? `This drawing holds ${found.what}. Take it out and paste again.` : null;
}

const STATES = [
    { key: 'default', icon: MousePointer2, label: 'Everywhere', role: 'default' },
    { key: 'pointer', icon: Pointer, label: 'On a link or button', role: 'pointer' },
    { key: 'text', icon: TextCursor, label: 'On text', role: 'text' },
    { key: 'grab', icon: Hand, label: 'Can be picked up' },
    { key: 'grabbing', icon: Grab, label: 'Being carried' },
    { key: 'move', icon: Move, label: 'Can be moved' },
    { key: 'crosshair', icon: Crosshair, label: 'Precise', role: 'crosshair' },
    { key: 'not-allowed', icon: Ban, label: 'Not allowed' },
    { key: 'help', icon: CircleHelp, label: 'Explains itself' },
    { key: 'wait', icon: LoaderCircle, label: 'Busy' },
] as const;
type CursorKey = (typeof STATES)[number]['key'];

interface Shown {
    /** What the browser is told to use. */
    css: string;
    /** Where it comes from: a cursor from the set, a drawing, or the browser's own. */
    label: string;
    svg: string | null;
    themed: boolean;
}

/** Resolve a stored value the way the running app does, with something to show for it. */
export function cursorShown(state: CursorKey, value: string | undefined): Shown {
    const raw = (value ?? '').trim();
    const native = state === 'default' ? 'auto' : state;
    if (!raw || raw === native) return { css: native, label: 'The browser’s own', svg: null, themed: false };
    if (raw.startsWith('registry:')) {
        const key = raw.slice(9);
        return { css: resolveCursor(raw), label: key, svg: getCursorSvg(key) ?? null, themed: true };
    }
    const svg = svgInside(raw);
    return { css: resolveCursor(raw), label: svg ? 'Own drawing' : raw, svg: svg || null, themed: true };
}

export function PointerPanel({ studio }: { studio: Studio }) {
    const { scheme, tokens } = studio;
    const split = isSplit(tokens, 'cursors');
    const scope: EditScope = split ? scheme : 'both';
    const off = isDisabled(tokens, 'cursors');
    const cursors = readCategory<Partial<TokenCursors>>(studio.effective, 'cursors', scheme) ?? {};
    const [drawing, setDrawing] = useState<{ state: CursorKey; svg: string } | null>(null);
    const set = (state: CursorKey, value: string) =>
        // The browser's own is written out by name: a key left out would come back from a parent kit
        studio.write('cursors', scope, { [state]: value || (state === 'default' ? 'auto' : state) });
    const themed = STATES.filter(({ key }) => cursorShown(key, cursors[key]).themed).length;
    const problem = drawing?.svg.trim() ? svgProblem(drawing.svg) : null;

    return (
        <div className="flex flex-col gap-6">
            <SwitchRow
                label="Own cursors"
                hint={
                    off
                        ? 'Off: the browser’s own cursors are used.'
                        : 'A cursor from the set, or a drawing of your own.'
                }
                checked={!off}
                onChange={(on) => studio.edit((current) => setDisabled(current, 'cursors', !on))}
            />
            <fieldset disabled={off} className={cn('flex flex-col gap-6', off && 'pointer-events-none opacity-50')}>
                {split && <SchemeSwitch studio={studio} />}
                <TryPad cursors={cursors} dark={scheme === 'dark'} />
                <ul className="flex flex-col divide-y border-y">
                    {STATES.map((state) => {
                        const shown = cursorShown(state.key, cursors[state.key]);
                        return (
                            <li key={state.key} className="flex items-center gap-3 py-2">
                                <CursorImage shown={shown} icon={state.icon} />
                                <span className="flex min-w-0 flex-1 flex-col">
                                    <span className="truncate text-[0.8125rem] font-medium">{state.label}</span>
                                    <span className="truncate text-xs text-muted-foreground">{shown.label}</span>
                                </span>
                                <CursorPicker
                                    state={state}
                                    value={cursors[state.key] ?? ''}
                                    onPick={(value) => set(state.key, value)}
                                    onDraw={() =>
                                        setDrawing({ state: state.key, svg: svgInside(cursors[state.key] ?? '') })
                                    }
                                />
                            </li>
                        );
                    })}
                </ul>
                <SwitchRow
                    label="Different in the dark"
                    hint="A dark drawing disappears on a dark page."
                    checked={split}
                    onChange={(on) =>
                        studio.edit((current) => setSplit(seeded(current, studio.preset.id, 'cursors'), 'cursors', on))
                    }
                />
                {themed > 0 && (
                    <Button
                        variant="ghost"
                        size="sm"
                        className="self-start"
                        onClick={() =>
                            studio.edit((current) => ({
                                ...dropCategories(current, 'cursors'),
                                cursors: Object.fromEntries(
                                    STATES.map(({ key }) => [key, key === 'default' ? 'auto' : key]),
                                ),
                            }))
                        }
                    >
                        <RotateCcw className="draw-line" />
                        Use the browser’s for all
                    </Button>
                )}
            </fieldset>

            <Dialog open={drawing !== null} onOpenChange={(open) => !open && setDrawing(null)}>
                <DialogContent className="max-w-xl">
                    <DialogHeader>
                        <DialogTitle>Draw your own cursor</DialogTitle>
                        <DialogDescription>
                            Paste an SVG of 24 by 24 or 32 by 32. The tip is its top left corner.
                        </DialogDescription>
                    </DialogHeader>
                    <Field data-invalid={problem ? true : undefined}>
                        <FieldLabel htmlFor="cursor-svg">SVG</FieldLabel>
                        <Textarea
                            id="cursor-svg"
                            value={drawing?.svg ?? ''}
                            spellCheck={false}
                            rows={8}
                            aria-invalid={problem ? true : undefined}
                            placeholder={'<svg width="24" height="24" viewBox="0 0 24 24">…</svg>'}
                            className="font-mono text-[0.8125rem]"
                            onChange={(event) =>
                                setDrawing((current) => current && { ...current, svg: event.target.value })
                            }
                        />
                        <FieldError>{problem}</FieldError>
                    </Field>
                    {drawing?.svg && !problem && (
                        <div
                            className="flex h-24 items-center justify-center gap-3 rounded-lg border bg-muted text-sm text-muted-foreground"
                            style={{ cursor: svgToCursor(drawing.svg) }}
                        >
                            <img src={svgSrc(drawing.svg)} alt="" className="size-8" />
                            Move here to try it
                        </div>
                    )}
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setDrawing(null)}>
                            Cancel
                        </Button>
                        <Button
                            disabled={!drawing?.svg.trim() || problem !== null}
                            onClick={() => {
                                if (drawing) set(drawing.state, svgToCursor(drawing.svg));
                                setDrawing(null);
                            }}
                        >
                            Use this drawing
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}

function CursorImage({ shown, icon: Icon }: { shown: Shown; icon: LucideIcon }) {
    const safe = !shown.svg || !svgProblem(shown.svg);
    return (
        <span
            className="flex size-9 shrink-0 items-center justify-center rounded-sm bg-muted"
            style={{ cursor: safe ? shown.css : undefined }}
            title={safe ? undefined : 'This drawing is not safe to show'}
        >
            {shown.svg && safe ? (
                <img src={svgSrc(shown.svg)} alt="" className="size-6" />
            ) : (
                <Icon aria-hidden="true" className="size-4 text-muted-foreground" />
            )}
        </span>
    );
}

/** The built-in set for one state: hands first for links, arrows first for everywhere. Moving over one is trying it. */
function CursorPicker({
    state,
    value,
    onPick,
    onDraw,
}: {
    state: (typeof STATES)[number];
    value: string;
    onPick: (value: string) => void;
    onDraw: () => void;
}) {
    const [open, setOpen] = useState(false);
    const [typed, setTyped] = useState<string | null>(null);
    const role = 'role' in state ? state.role : undefined;
    const cursors = useMemo(() => {
        const all = Object.entries(CURSOR_SVG_REGISTRY);
        return role
            ? [...all.filter(([, def]) => def.fallback === role), ...all.filter(([, def]) => def.fallback !== role)]
            : all;
    }, [role]);
    const pick = (next: string) => {
        onPick(next);
        setOpen(false);
    };
    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button variant="ghost" size="sm" aria-label={`Change the cursor: ${state.label}`}>
                    Change
                </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="flex w-72 flex-col gap-3 p-3">
                <div className="grid grid-cols-6 gap-1">
                    {cursors.map(([key, def]) => (
                        <button
                            key={key}
                            type="button"
                            aria-label={key}
                            aria-pressed={value.trim() === `registry:${key}`}
                            title={key}
                            onClick={() => pick(`registry:${key}`)}
                            className="flex aspect-square items-center justify-center rounded-md transition duration-fast ease-theme hover:bg-muted aria-pressed:bg-accent aria-pressed:shadow-[inset_0_0_0_1px_hsl(var(--primary))]"
                            style={{ cursor: resolveCursor(`registry:${key}`) }}
                        >
                            <img src={svgSrc(def.svg)} alt="" className="size-6" />
                        </button>
                    ))}
                </div>
                <Input
                    value={typed ?? value}
                    aria-label={`CSS value: ${state.label}`}
                    placeholder={state.key === 'default' ? 'auto' : state.key}
                    spellCheck={false}
                    onChange={(event) => {
                        setTyped(event.target.value);
                        if (event.target.value.trim()) onPick(event.target.value.trim());
                    }}
                    onBlur={() => {
                        if (typed !== null && !typed.trim()) onPick('');
                        setTyped(null);
                    }}
                    className="h-8 font-mono text-xs"
                />
                <div className="flex justify-between gap-2">
                    <Button variant="ghost" size="sm" onClick={() => pick('')}>
                        Browser’s own
                    </Button>
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                            setOpen(false);
                            onDraw();
                        }}
                    >
                        Own drawing
                    </Button>
                </div>
            </PopoverContent>
        </Popover>
    );
}

/** A patch of page to feel them on: each target is the kind of thing its cursor belongs to. */
function TryPad({ cursors, dark }: { cursors: Partial<TokenCursors>; dark: boolean }) {
    const [over, setOver] = useState<CursorKey | null>(null);
    const [held, setHeld] = useState(false);
    const state = over === 'grab' && held ? 'grabbing' : over;
    const css = (key: CursorKey) => cursorShown(key, cursors[key]).css;
    const on = (key: CursorKey) => ({
        onPointerEnter: () => setOver(key),
        onPointerLeave: () => setOver('default'),
        style: { cursor: key === 'grab' && held ? css('grabbing') : css(key) },
    });
    const now = state ? STATES.find(({ key }) => key === state) : undefined;
    return (
        <div
            role="group"
            aria-label="Try the cursors"
            className={cn(
                'flex select-none flex-col gap-3 rounded-lg border bg-background p-4 text-foreground',
                dark && 'dark',
            )}
            style={{ cursor: css('default') }}
            onPointerEnter={() => setOver('default')}
            onPointerLeave={() => {
                setOver(null);
                setHeld(false);
            }}
        >
            <div className="flex flex-wrap items-center gap-2">
                <span
                    {...on('pointer')}
                    className="inline-flex h-8 items-center rounded-md bg-primary px-3 text-[0.8125rem] font-medium text-primary-foreground"
                >
                    Press
                </span>
                <span
                    {...on('grab')}
                    onPointerDown={() => setHeld(true)}
                    onPointerUp={() => setHeld(false)}
                    data-testid="grab"
                    className="inline-flex h-8 items-center gap-1 rounded-md border bg-card pl-1.5 pr-3 text-[0.8125rem]"
                >
                    <GripVertical className="size-4 text-muted-foreground" />
                    Hold me
                </span>
                <span
                    {...on('not-allowed')}
                    className="inline-flex h-8 items-center rounded-md border px-3 text-[0.8125rem] text-faint-foreground"
                >
                    Closed
                </span>
                <span
                    {...on('help')}
                    className="inline-flex h-8 items-center px-1 text-[0.8125rem] underline decoration-dotted underline-offset-4"
                >
                    Why?
                </span>
            </div>
            <p {...on('text')} className="text-[0.8125rem] leading-relaxed text-muted-foreground">
                Move over anything here. This line is text, so it takes the text cursor.
            </p>
            <p className="text-xs text-muted-foreground" aria-live="polite">
                {now ? `${now.label}: ${cursorShown(now.key, cursors[now.key]).label}` : 'Move in to try them'}
            </p>
        </div>
    );
}

/** The panel's row when it is closed: the arrow. */
export function PointerSummary({ studio }: { studio: Studio }) {
    if (isDisabled(studio.tokens, 'cursors')) return <span className="text-sm text-muted-foreground">Off</span>;
    const cursors = readCategory<Partial<TokenCursors>>(studio.effective, 'cursors', studio.scheme) ?? {};
    const shown = cursorShown('default', cursors.default);
    return shown.svg && !svgProblem(shown.svg) ? (
        <img src={svgSrc(shown.svg)} alt="" className="size-5" />
    ) : (
        <span className="text-sm text-muted-foreground">Browser’s own</span>
    );
}
