import { PRESET_MAP } from '@ottabase/brand-engine';
import { Button, ColorInput, StatusChip, cn, type Tone } from '@ottabase/ui';
import { Droplets, Pipette, Wand2 } from 'lucide-react';
import { useState } from 'react';
import {
    NEUTRAL_KEYS,
    applyBrandColour,
    channelsToHex,
    cssColor,
    darkFrom,
    hexToChannels,
    labelOn,
    parseChannels,
    readableChecks,
    solidColours,
    seeded,
    tintNeutrals,
    toChannels,
    type Verdict,
} from '../tokens';
import type { Studio } from '../studio';
import { Group, More, Origin, SchemeSwitch, SwitchRow } from './bits';

/** The steps worked out from the brand colour, by what a person sees them on. */
const STEPS: Array<{ key: string; label: string; where: string }> = [
    { key: 'primary', label: 'Fill', where: 'Buttons, switches, the marker' },
    { key: 'primary-hover', label: 'Hover', where: 'A button under the pointer' },
    { key: 'primary-active', label: 'Pressed', where: 'A button being pressed' },
    { key: 'accent', label: 'Soft', where: 'A selected row' },
    { key: 'accent-line', label: 'Line', where: 'The edge of a soft fill' },
    { key: 'accent-foreground', label: 'Text', where: 'Links and selected words' },
    { key: 'ring', label: 'Focus', where: 'The ring around the focused control' },
];

const VERDICTS: Record<Verdict, { tone: Tone; label: string }> = {
    all: { tone: 'green', label: 'Any text' },
    large: { tone: 'amber', label: 'Large text only' },
    none: { tone: 'red', label: 'Not for text' },
};

/** Every colour token, in groups, with where it is used. Status tones keep their meaning in every theme. */
const EVERY_COLOUR: Array<{ title: string; tokens: Array<[key: string, where: string]> }> = [
    {
        title: 'Surfaces',
        tokens: [
            ['background', 'The page'],
            ['card', 'Cards and the work sheet'],
            ['popover', 'Menus and tooltips'],
            ['muted', 'A row under the pointer'],
            ['secondary', 'Quiet buttons and tracks'],
            ['sidebar-background', 'Sidebar'],
        ],
    },
    {
        title: 'Text',
        tokens: [
            ['foreground', 'Main text'],
            ['subtle-foreground', 'Secondary text'],
            ['muted-foreground', 'Captions and hints'],
            ['faint-foreground', 'Placeholders'],
            ['card-foreground', 'Text on cards'],
            ['popover-foreground', 'Text in menus'],
            ['secondary-foreground', 'Text on quiet buttons'],
            ['primary-foreground', 'Text on the brand colour'],
        ],
    },
    {
        title: 'Lines',
        tokens: [
            ['border', 'Hairlines and card edges'],
            ['input', 'Field edges'],
        ],
    },
    {
        title: 'States',
        tokens: [
            ['success', 'Healthy, done'],
            ['warning', 'Waiting'],
            ['destructive', 'Failed, delete'],
            ['destructive-foreground', 'Text on delete'],
            ['info', 'Running'],
        ],
    },
    {
        title: 'Charts',
        tokens: Array.from({ length: 8 }, (_, index) => [`chart-${index + 1}`, `Series ${index + 1}`]),
    },
];

/** A colour well: the native picker lies invisibly over the colour it changes. */
export function Well({
    hex,
    label,
    onPick,
    className,
}: {
    hex: string;
    label: string;
    onPick: (hex: string) => void;
    className?: string;
}) {
    return (
        <span
            className={cn(
                'relative block shrink-0 overflow-hidden rounded-sm shadow-[inset_0_0_0_1px_rgb(0_0_0/0.12)] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring dark:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.16)]',
                className,
            )}
            style={{ backgroundColor: hex }}
        >
            <input
                type="color"
                aria-label={label}
                value={hex}
                onChange={(event) => onPick(event.target.value)}
                className="absolute inset-0 size-full cursor-pointer opacity-0"
            />
        </span>
    );
}

/** One dimension of a colour, drawn as the colours it leads to. */
function Track({
    label,
    value,
    max,
    onChange,
    gradient,
}: {
    label: string;
    value: number;
    max: number;
    onChange: (value: number) => void;
    gradient: string;
}) {
    return (
        <label className="grid grid-cols-[4.25rem_minmax(0,1fr)] items-center gap-3 text-[0.8125rem] text-muted-foreground">
            {label}
            <input
                type="range"
                min={0}
                max={max}
                value={Math.round(value)}
                onChange={(event) => onChange(Number(event.target.value))}
                className="h-3 w-full cursor-pointer appearance-none rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.1)] [&::-moz-range-thumb]:size-5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-[3px] [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:bg-transparent [&::-moz-range-thumb]:shadow-md [&::-webkit-slider-thumb]:size-5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-[3px] [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-transparent [&::-webkit-slider-thumb]:shadow-[0_0_0_1px_rgb(0_0_0/0.25),0_2px_5px_rgb(0_0_0/0.3)]"
                style={{ backgroundImage: gradient }}
            />
        </label>
    );
}

export function ColourPanel({ studio }: { studio: Studio }) {
    const { scheme } = studio;
    const colours = solidColours(studio.themes[scheme].colors);
    const light = studio.themes.light.colors as Record<string, string>;
    const dark = studio.themes.dark.colors as Record<string, string>;
    const primary = colours.primary;
    const hsl = parseChannels(primary) ?? { h: 0, s: 0, l: 50 };
    const hex = channelsToHex(primary);

    // A dark colour somebody chose by hand is left alone; one that was worked out, or came with the preset, follows.
    const [follow, setFollow] = useState(() => {
        const preset = studio.preset.id ? PRESET_MAP[studio.preset.id]?.colors.dark.primary : undefined;
        return dark.primary === preset || dark.primary === darkFrom(light.primary) || !studio.tokens.color;
    });

    const pick = (next: string) => {
        if (scheme === 'dark') setFollow(false);
        studio.edit((tokens) =>
            applyBrandColour(
                seeded(tokens, studio.preset.id, 'color'),
                next,
                scheme === 'dark' ? 'dark' : follow ? 'both' : 'light',
            ),
        );
    };
    const pickHex = (value: string | null) => {
        const channels = value && hexToChannels(value);
        if (channels) pick(channels);
    };
    const set = (key: string, channels: string) => studio.write('color', scheme, { [key]: channels });
    const setHex = (key: string) => (value: string) => {
        const channels = hexToChannels(value);
        if (channels) set(key, channels);
    };

    const checks = readableChecks(colours);
    const hue = (h: number) => `hsl(${h} ${Math.max(hsl.s, 40)}% ${Math.min(Math.max(hsl.l, 35), 65)}%)`;
    const greysTurned = NEUTRAL_KEYS.every((key) => {
        const grey = parseChannels(light[key]);
        return !grey || grey.s === 0 || Math.abs(grey.h - (parseChannels(light.primary)?.h ?? 0)) < 1.5;
    });

    return (
        <div className="flex flex-col gap-6">
            <SchemeSwitch studio={studio} />

            <div className="flex flex-col gap-4">
                <label
                    className="group/brand relative flex h-24 cursor-pointer items-end justify-between overflow-hidden rounded-lg p-3.5 shadow-[inset_0_0_0_1px_rgb(0_0_0/0.08)] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring"
                    style={{ backgroundColor: cssColor(primary), color: cssColor(colours['primary-foreground']) }}
                    data-draw-host
                >
                    <span className="flex flex-col gap-0.5">
                        <span className="text-[0.8125rem] opacity-85">Brand colour, {scheme}</span>
                        <span className="font-mono text-lg font-medium leading-tight">{hex}</span>
                    </span>
                    <Pipette className="draw-line size-5" aria-hidden="true" />
                    <input
                        type="color"
                        aria-label="Brand colour"
                        value={hex}
                        onChange={(event) => pickHex(event.target.value)}
                        className="absolute inset-0 size-full cursor-pointer opacity-0"
                    />
                </label>
                <div className="flex flex-col gap-3">
                    <Track
                        label="Hue"
                        value={hsl.h}
                        max={360}
                        onChange={(h) => pick(toChannels({ ...hsl, h }))}
                        gradient={`linear-gradient(to right, ${[0, 60, 120, 180, 240, 300, 360].map(hue).join(',')})`}
                    />
                    <Track
                        label="Strength"
                        value={hsl.s}
                        max={100}
                        onChange={(s) => pick(toChannels({ ...hsl, s }))}
                        gradient={`linear-gradient(to right, hsl(${hsl.h} 0% ${hsl.l}%), hsl(${hsl.h} 100% ${hsl.l}%))`}
                    />
                    <Track
                        label="Lightness"
                        value={hsl.l}
                        max={100}
                        onChange={(l) => pick(toChannels({ ...hsl, l }))}
                        gradient={`linear-gradient(to right, hsl(${hsl.h} ${hsl.s}% 4%), hsl(${hsl.h} ${hsl.s}% 50%), hsl(${hsl.h} ${hsl.s}% 96%))`}
                    />
                </div>
                <ColorInput
                    value={hex}
                    onChange={pickHex}
                    aria-label="Brand colour as hex"
                    pickerLabel="Pick a brand colour"
                />
            </div>

            <Group title="Worked out from it" aside="Press one to change it">
                <div className="flex overflow-hidden rounded-md">
                    {STEPS.map((step) => {
                        const value = colours[step.key];
                        return (
                            <span key={step.key} className="group/step flex min-w-0 flex-1 flex-col" title={step.where}>
                                <Well
                                    hex={channelsToHex(value)}
                                    label={`${step.label}: ${step.where}`}
                                    onPick={step.key === 'primary' ? pickHex : setHex(step.key)}
                                    className="h-11 w-full rounded-none transition-[flex-grow] duration-normal ease-theme"
                                />
                                <span className="truncate pt-1.5 text-center text-[0.6875rem] text-muted-foreground">
                                    {step.label}
                                </span>
                            </span>
                        );
                    })}
                </div>
            </Group>

            <Group title="Can it be read?">
                <ul className="flex flex-col divide-y border-y">
                    {checks.map((check) => (
                        <li key={check.id} className="flex flex-col gap-2 py-2.5">
                            <div className="flex items-center gap-3">
                                <span
                                    aria-hidden="true"
                                    className="flex h-8 w-11 shrink-0 items-center justify-center rounded-sm border text-sm font-semibold"
                                    style={{ backgroundColor: cssColor(check.surface), color: cssColor(check.text) }}
                                >
                                    Aa
                                </span>
                                <span className="flex min-w-0 flex-1 flex-col">
                                    <span className="truncate text-[0.8125rem] font-medium">{check.label}</span>
                                    <span className="text-xs tabular-nums text-muted-foreground">
                                        {check.ratio.toFixed(1)} to 1
                                    </span>
                                </span>
                                <StatusChip tone={VERDICTS[check.verdict].tone}>
                                    {VERDICTS[check.verdict].label}
                                </StatusChip>
                            </div>
                            {check.fix && (
                                <Button
                                    variant="outline"
                                    size="sm"
                                    className="self-start"
                                    onClick={() => {
                                        const { key, value } = check.fix!;
                                        if (key === 'primary') pick(value);
                                        else set(key, value);
                                    }}
                                >
                                    <span
                                        aria-hidden="true"
                                        className="size-3.5 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.15)]"
                                        style={{ backgroundColor: cssColor(check.fix.value) }}
                                    />
                                    Use {channelsToHex(check.fix.value)}
                                </Button>
                            )}
                            {check.id === 'button' && check.verdict !== 'all' && labelOn(primary) !== check.text && (
                                <Button
                                    variant="outline"
                                    size="sm"
                                    className="self-start"
                                    onClick={() => set('primary-foreground', labelOn(primary))}
                                >
                                    <Wand2 className="draw-line" />
                                    Keep the colour, change the label
                                </Button>
                            )}
                        </li>
                    ))}
                </ul>
            </Group>

            <div className="flex flex-col gap-4">
                <SwitchRow
                    label="The dark one follows"
                    hint="Picking a light brand colour works out a brighter one for the dark."
                    checked={follow}
                    onChange={(on) => {
                        setFollow(on);
                        if (on) {
                            studio.edit((tokens) =>
                                applyBrandColour(
                                    seeded(tokens, studio.preset.id, 'color'),
                                    darkFrom(light.primary),
                                    'dark',
                                ),
                            );
                        }
                    }}
                />
                <Button
                    variant="outline"
                    size="sm"
                    className="self-start"
                    disabled={greysTurned}
                    onClick={() =>
                        studio.edit((tokens) =>
                            tintNeutrals(
                                seeded(tokens, studio.preset.id, 'color'),
                                parseChannels(light.primary)?.h ?? 0,
                            ),
                        )
                    }
                >
                    <Droplets className="draw-line" />
                    {greysTurned ? 'The greys lean this way' : 'Lean the greys this way'}
                </Button>
            </div>

            <More label="Every colour">
                {EVERY_COLOUR.map((group) => (
                    <Group key={group.title} title={group.title}>
                        <ul className="flex flex-col gap-1">
                            {group.tokens.map(([key, where]) =>
                                colours[key] ? (
                                    <li key={key} className="flex items-center gap-2.5">
                                        <Well
                                            hex={channelsToHex(colours[key])}
                                            label={`${where} (${key})`}
                                            onPick={setHex(key)}
                                            className="size-8"
                                        />
                                        <span className="flex min-w-0 flex-1 flex-col">
                                            <span className="truncate text-[0.8125rem]">{where}</span>
                                            <code className="truncate font-mono text-[0.6875rem] text-muted-foreground">
                                                {key}
                                            </code>
                                        </span>
                                        <HexField
                                            value={channelsToHex(colours[key])}
                                            label={`${where}, hex`}
                                            onCommit={setHex(key)}
                                        />
                                    </li>
                                ) : null,
                            )}
                        </ul>
                    </Group>
                ))}
            </More>

            <Origin studio={studio} part="colour" />
        </div>
    );
}

/** A small hex you can type over. It commits when it is a colour and goes back to the old one when it is not. */
function HexField({ value, label, onCommit }: { value: string; label: string; onCommit: (hex: string) => void }) {
    const [draft, setDraft] = useState<string | null>(null);
    return (
        <input
            aria-label={label}
            value={draft ?? value}
            spellCheck={false}
            onChange={(event) => {
                setDraft(event.target.value);
                if (/^#[0-9a-f]{6}$/i.test(event.target.value.trim())) onCommit(event.target.value.trim());
            }}
            onBlur={() => setDraft(null)}
            className="h-8 w-[5.25rem] rounded-sm border border-transparent bg-transparent px-2 text-right font-mono text-xs text-subtle-foreground transition duration-fast ease-theme hover:border-input focus:border-ring focus:text-foreground focus:outline-hidden"
        />
    );
}

/** The panel's row when it is closed: the brand and its neighbours. */
export function ColourSummary({ studio }: { studio: Studio }) {
    const colours = solidColours(studio.themes[studio.scheme].colors);
    return (
        <span aria-hidden="true" className="flex -space-x-1.5">
            {['primary', 'accent', 'secondary', 'foreground'].map((key) => (
                <span
                    key={key}
                    className="size-5 rounded-full ring-2 ring-card transition-colors duration-normal ease-theme"
                    style={{ backgroundColor: cssColor(colours[key]) }}
                />
            ))}
        </span>
    );
}
