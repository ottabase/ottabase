import { GOOGLE_FONTS, buildGoogleFontUrl, fontToTypography } from '@ottabase/brand-engine/fonts';
import { injectFont } from '@ottabase/brand-engine/dom';
import type { TokenTypography } from '@ottabase/brand-engine';
import {
    Command,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
    NativeSelect,
    NativeSelectOption,
    Popover,
    PopoverContent,
    PopoverTrigger,
    Slider,
    cn,
} from '@ottabase/ui';
import { Check, ChevronsUpDown } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
    faceName,
    isDisabled,
    isSplit,
    lineHeightOf,
    readCategory,
    setDisabled,
    setSplit,
    seeded,
    trackingOf,
    weightOf,
    writeOver,
    type EditScope,
} from '../tokens';
import type { Studio } from '../studio';
import { More, Origin, SchemeSwitch, SwitchRow } from './bits';

type Role = 'heading' | 'body' | 'handwriting' | 'mono';

const ROLES: Array<{
    role: Role;
    label: string;
    sample: string;
    kinds: string[];
    generic: string;
    size: string;
    leading: string;
    weight: string;
}> = [
    {
        role: 'heading',
        label: 'Headings',
        sample: 'Bread that was dough this morning',
        kinds: ['sans-serif', 'serif', 'display'],
        generic: 'sans-serif',
        size: '1.5rem',
        leading: '1.2',
        weight: '700',
    },
    {
        role: 'body',
        label: 'Reading',
        sample: 'Order before nine and it is at your door by noon, still warm, with the baker’s name on the bag.',
        kinds: ['sans-serif', 'serif', 'display'],
        generic: 'sans-serif',
        size: '0.9375rem',
        leading: '1.5',
        weight: '400',
    },
    {
        role: 'handwriting',
        label: 'Handwriting',
        sample: 'Still warm, most days',
        kinds: ['handwriting'],
        generic: 'cursive',
        size: '1.5rem',
        leading: '1.3',
        weight: '400',
    },
    {
        role: 'mono',
        label: 'Code and ids',
        sample: 'ORDER-2041  $18.40',
        kinds: ['monospace'],
        generic: 'monospace',
        size: '0.9375rem',
        leading: '1.5',
        weight: '400',
    },
];

const KIND_LABELS: Record<string, string> = {
    'sans-serif': 'Sans',
    serif: 'Serif',
    display: 'Display',
    handwriting: 'Handwriting',
    monospace: 'Mono',
};

type Typography = Partial<Record<Role, Partial<TokenTypography>>>;

export function TypePanel({ studio }: { studio: Studio }) {
    const split = isSplit(studio.tokens, 'typography');
    const scope: EditScope = split ? studio.scheme : 'both';
    const off = isDisabled(studio.tokens, 'fonts');
    const typography = readCategory<Typography>(studio.effective, 'typography', studio.scheme) ?? {};

    return (
        <div className="flex flex-col gap-6">
            <SwitchRow
                label="Web fonts"
                hint={
                    off
                        ? 'Off: the app uses the fonts on each device.'
                        : 'Off, nothing is downloaded and each device uses its own.'
                }
                checked={!off}
                onChange={(on) => studio.edit((tokens) => setDisabled(tokens, 'fonts', !on))}
            />
            <fieldset disabled={off} className={cn('flex flex-col gap-6', off && 'pointer-events-none opacity-50')}>
                {split && <SchemeSwitch studio={studio} />}
                <div className="flex flex-col divide-y border-y">
                    {ROLES.map((spec) => (
                        <RoleEditor
                            key={spec.role}
                            spec={spec}
                            value={{ ...studio.themes[studio.scheme].typography[spec.role], ...typography[spec.role] }}
                            onChange={(patch) =>
                                studio.write('typography', scope, {
                                    [spec.role]: { ...typography[spec.role], ...patch },
                                })
                            }
                            onTry={(family) =>
                                studio.tryOn(
                                    family === null
                                        ? null
                                        : writeOver(studio.effective, null, 'typography', scope, {
                                              [spec.role]: {
                                                  ...typography[spec.role],
                                                  ...faceTokens(family, spec.role),
                                              },
                                          }),
                                )
                            }
                        />
                    ))}
                </div>
                <SwitchRow
                    label="Different in the dark"
                    hint="Light text on a dark page looks heavier. Give it its own faces and weights."
                    checked={split}
                    onChange={(on) =>
                        studio.edit((tokens) =>
                            setSplit(seeded(tokens, studio.preset.id, 'typography'), 'typography', on),
                        )
                    }
                />
            </fieldset>
            <Origin studio={studio} part="type" />
        </div>
    );
}

const faceTokens = (family: string, role: Role) => fontToTypography(family, role === 'mono' ? undefined : role);

function RoleEditor({
    spec,
    value,
    onChange,
    onTry,
}: {
    spec: (typeof ROLES)[number];
    value: Partial<TokenTypography>;
    onChange: (patch: Partial<TokenTypography>) => void;
    onTry: (family: string | null) => void;
}) {
    const face = faceName(value.fontFamily);
    const weight = weightOf(value.fontWeight, spec.weight);
    const leading = lineHeightOf(value.lineHeight, spec.leading);
    const tracking = trackingOf(value.letterSpacing);
    const weights = GOOGLE_FONTS.find((font) => font.family === face)?.weights ?? [400, 500, 600, 700];
    const specimen: CSSProperties = {
        fontFamily: value.fontFamily?.includes(',') ? value.fontFamily : `"${face}", ${spec.generic}`,
        fontWeight: weight,
        lineHeight: leading,
        letterSpacing: `${tracking}em`,
        fontSize: spec.size,
    };

    return (
        <div className="flex flex-col gap-1.5 pb-1.5 pt-3">
            <FacePicker
                spec={spec}
                face={face}
                onTry={onTry}
                onChoose={(family) => onChange(faceTokens(family, spec.role))}
            />
            <p className="break-words" style={specimen}>
                {spec.sample}
            </p>
            <More plain label="Weight and spacing">
                <label className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-3 text-[0.8125rem] text-muted-foreground">
                    Weight
                    <NativeSelect
                        value={weight}
                        onChange={(event) => onChange({ fontWeight: event.target.value })}
                        wrapperClassName="w-full"
                    >
                        {[...new Set([...weights.map(String), weight])].sort().map((option) => (
                            <NativeSelectOption key={option} value={option}>
                                {option}
                            </NativeSelectOption>
                        ))}
                    </NativeSelect>
                </label>
                <SliderRow
                    label="Line height"
                    value={leading}
                    shown={leading.toFixed(2)}
                    min={0.9}
                    max={2.2}
                    step={0.05}
                    onChange={(next) => onChange({ lineHeight: String(Math.round(next * 100) / 100) })}
                />
                <SliderRow
                    label="Letters"
                    value={tracking}
                    shown={`${tracking > 0 ? '+' : ''}${tracking.toFixed(3)}`}
                    min={-0.08}
                    max={0.12}
                    step={0.005}
                    onChange={(next) => onChange({ letterSpacing: `${Math.round(next * 1000) / 1000}em` })}
                />
                <p className="text-xs leading-snug text-muted-foreground">
                    Letter spacing reaches every heading. Weight and line height are there for your own styles, as{' '}
                    <code className="font-mono">--typography-{spec.role}-weight</code>.
                </p>
            </More>
        </div>
    );
}

export function SliderRow({
    label,
    shown,
    value,
    onChange,
    ...range
}: {
    label: string;
    shown: string;
    value: number;
    min: number;
    max: number;
    step: number;
    onChange: (value: number) => void;
}) {
    return (
        <div className="grid grid-cols-[5.5rem_minmax(0,1fr)_3.5rem] items-center gap-3 text-[0.8125rem] text-muted-foreground">
            <span>{label}</span>
            <Slider aria-label={label} value={[value]} onValueChange={([next]) => onChange(next)} {...range} />
            <span className="text-right font-mono text-xs tabular-nums text-foreground">{shown}</span>
        </div>
    );
}

/** Every face, each set in itself. Moving through the list tries each one on in the preview. */
function FacePicker({
    spec,
    face,
    onTry,
    onChoose,
}: {
    spec: (typeof ROLES)[number];
    face: string;
    onTry: (family: string | null) => void;
    onChoose: (family: string) => void;
}) {
    const [open, setOpen] = useState(false);
    // cmdk reports the row it is on only to a list that controls it
    const [at, setAt] = useState(face);
    const groups = useMemo(() => {
        const listed = GOOGLE_FONTS.filter((font) => spec.kinds.includes(font.category));
        const own = listed.some((font) => font.family === face) ? [] : [{ title: 'In use', families: [face] }];
        return [
            ...own,
            ...spec.kinds.map((kind) => ({
                title: KIND_LABELS[kind],
                families: listed.filter((font) => font.category === kind).map((font) => font.family),
            })),
        ];
    }, [face, spec.kinds]);

    const change = (next: boolean) => {
        setOpen(next);
        if (next) setAt(face);
        else onTry(null);
    };

    return (
        <Popover open={open} onOpenChange={change}>
            <div className="flex items-center justify-between gap-3">
                <span className="text-[0.8125rem] font-medium text-subtle-foreground">{spec.label}</span>
                <PopoverTrigger asChild>
                    <button
                        type="button"
                        aria-label={`${spec.label}: ${face}. Change the face`}
                        className="-mr-2 flex h-8 min-w-0 items-center gap-1.5 rounded-md px-2 text-sm font-medium transition duration-fast ease-theme hover:bg-muted"
                    >
                        <span className="truncate">{face}</span>
                        <ChevronsUpDown className="size-3.5 shrink-0 text-muted-foreground" />
                    </button>
                </PopoverTrigger>
            </div>
            <PopoverContent align="end" className="w-72 p-0">
                <Command
                    value={at}
                    onValueChange={(value) => {
                        setAt(value);
                        const family = GOOGLE_FONTS.find((font) => font.family.toLowerCase() === value.toLowerCase());
                        if (open && family) onTry(family.family);
                    }}
                >
                    <CommandInput placeholder="Search the faces" />
                    <CommandList className="max-h-80">
                        <CommandEmpty>No face by that name.</CommandEmpty>
                        {groups.map((group) => (
                            <CommandGroup key={group.title} heading={group.title}>
                                {group.families.map((family) => (
                                    <CommandItem
                                        key={family}
                                        value={family}
                                        onSelect={() => {
                                            onChoose(family);
                                            change(false);
                                        }}
                                    >
                                        <Face family={family} generic={spec.generic} />
                                        {family === face && <Check className="draw-in ml-auto text-primary" />}
                                    </CommandItem>
                                ))}
                            </CommandGroup>
                        ))}
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover>
    );
}

/** A name set in its own face, downloaded only once the row is on screen. */
function Face({ family, generic }: { family: string; generic: string }) {
    const ref = useRef<HTMLSpanElement>(null);
    useEffect(() => {
        const row = ref.current;
        const known = GOOGLE_FONTS.find((font) => font.family === family);
        if (!row || !known || typeof IntersectionObserver === 'undefined') return;
        const seen = new IntersectionObserver((entries) => {
            if (!entries.some((entry) => entry.isIntersecting)) return;
            injectFont(buildGoogleFontUrl(family, [known.weights[0]]));
            seen.disconnect();
        });
        seen.observe(row);
        return () => seen.disconnect();
    }, [family]);
    return (
        <span ref={ref} className="truncate text-base leading-7" style={{ fontFamily: `"${family}", ${generic}` }}>
            {family}
        </span>
    );
}

/** The panel's row when it is closed: the heading face, written in itself. */
export function TypeSummary({ studio }: { studio: Studio }) {
    const family = studio.themes[studio.scheme].typography.heading?.fontFamily;
    return (
        <span
            className="truncate text-sm text-muted-foreground"
            style={{ fontFamily: family?.includes(',') ? family : `"${family}", sans-serif` }}
        >
            {faceName(family)}
        </span>
    );
}
