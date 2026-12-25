import { DEFAULT_SHADOWS, DEFAULT_SPACING } from '@ottabase/brand-engine';
import { Input, ToggleGroup, ToggleGroupItem } from '@ottabase/ui';
import { useId } from 'react';
import { isSplit, readCategory, seeded, setSplit, type EditScope, type Tokens } from '../tokens';
import type { Studio } from '../studio';
import { Group, More, Origin, SchemeSwitch, SwitchRow, Tile } from './bits';

const CORNERS: Array<{ value: string; label: string }> = [
    { value: '0', label: 'Square' },
    { value: '0.125rem', label: '2' },
    { value: '0.25rem', label: '4' },
    { value: '0.5rem', label: '8' },
    { value: '0.75rem', label: '12' },
    { value: '1rem', label: '16' },
    { value: '1.5rem', label: '24' },
    { value: '9999px', label: 'Round' },
];

const HEIGHTS: Array<{ label: string; value: Record<string, string> }> = [
    { label: 'Flat', value: { xs: 'none', sm: 'none', md: 'none', lg: 'none', xl: 'none' } },
    {
        label: 'Soft',
        value: {
            xs: '0 1px 2px 0 rgb(0 0 0 / 0.05)',
            sm: '0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)',
            md: '0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)',
            lg: '0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)',
            xl: '0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)',
        },
    },
    {
        label: 'Sharp',
        value: {
            xs: '1px 1px 0px 0 rgb(0 0 0 / 0.15)',
            sm: '2px 2px 0px 0 rgb(0 0 0 / 0.15)',
            md: '4px 4px 0px 0 rgb(0 0 0 / 0.15)',
            lg: '8px 8px 0px 0 rgb(0 0 0 / 0.15)',
            xl: '12px 12px 0px 0 rgb(0 0 0 / 0.15)',
        },
    },
    {
        label: 'Deep',
        value: {
            xs: '0 4px 8px 0 rgb(0 0 0 / 0.15)',
            sm: '0 8px 16px 0 rgb(0 0 0 / 0.15)',
            md: '0 12px 24px 0 rgb(0 0 0 / 0.15)',
            lg: '0 24px 48px 0 rgb(0 0 0 / 0.15)',
            xl: '0 32px 64px 0 rgb(0 0 0 / 0.15)',
        },
    },
];

const ROOMS: Array<{ id: string; label: string; value: Record<string, string> }> = [
    { id: 'tight', label: 'Tight', value: { section: '1.5rem', card: '1rem', element: '0.375rem' } },
    { id: 'normal', label: 'Normal', value: { section: '2rem', card: '1.25rem', element: '0.5rem' } },
    { id: 'airy', label: 'Airy', value: { section: '3rem', card: '2rem', element: '0.75rem' } },
];

const STEPS = ['xs', 'sm', 'md', 'lg', 'xl'] as const;
const SPACES: Array<[key: 'section' | 'card' | 'element', label: string]> = [
    ['section', 'Between sections'],
    ['card', 'Inside a card'],
    ['element', 'Between controls'],
];

/** The kit's main corner: the value itself, or the base of a per-size scale. */
const cornerOf = (radius: unknown) =>
    typeof radius === 'string'
        ? radius
        : ((radius as Record<string, string> | undefined)?.base ??
          (radius as Record<string, string> | undefined)?.lg ??
          '0.5rem');

/** "0.75rem" as a person counts it: 12 px. */
const inPixels = (corner: string) => {
    if (corner === '9999px') return 'As round as it goes';
    const size = Number.parseFloat(corner);
    return Number.isFinite(size) ? `${corner.endsWith('rem') ? size * 16 : size} px` : corner;
};

export function ShapePanel({ studio }: { studio: Studio }) {
    const id = useId();
    const { tokens, scheme } = studio;
    // A preset may set its shadows per scheme on its own. The switch is about the person's choice, so it reads the
    // other two; each category is still written the way it is stored.
    const split = isSplit(tokens, 'radius') || isSplit(tokens, 'spacing');
    const scope: EditScope = split ? scheme : 'both';
    const theme = studio.themes[scheme];
    const corner = cornerOf(readCategory(studio.effective, 'radius', scheme) ?? theme.radius);
    const shadows = theme.shadows as Record<string, string>;
    const spacing = theme.spacing as unknown as Record<string, string>;
    const chosenShadow = HEIGHTS.find((height) => STEPS.every((step) => shadows[step] === height.value[step]));
    const chosenRoom = ROOMS.find((room) => SPACES.every(([key]) => spacing[key] === room.value[key]));

    return (
        <div className="flex flex-col gap-6">
            {split && <SchemeSwitch studio={studio} />}

            <Group title="Corners" aside={inPixels(corner)}>
                <div role="radiogroup" aria-label="Corners" className="grid grid-cols-4 gap-2">
                    {CORNERS.map(({ value, label }) => (
                        <Tile
                            key={value}
                            label={label}
                            chosen={corner === value || (value === '0' && corner === '0px')}
                            onChoose={() => studio.write('radius', scope, value)}
                        >
                            {/* One corner of a card, large enough to compare */}
                            <span aria-hidden="true" className="h-9 w-full overflow-hidden rounded-[3px] bg-muted">
                                <span
                                    className="ml-2 mt-2 block size-24 border-2 border-foreground bg-card transition-[border-radius] duration-normal ease-theme group-aria-checked/tile:border-primary"
                                    style={{ borderRadius: value === '9999px' ? '2.5rem' : value }}
                                />
                            </span>
                        </Tile>
                    ))}
                </div>
            </Group>

            <Group title="Shadows" aside={chosenShadow ? undefined : 'Its own'}>
                <div role="radiogroup" aria-label="Shadows" className="grid grid-cols-4 gap-2">
                    {HEIGHTS.map(({ label, value }) => (
                        <Tile
                            key={label}
                            label={label}
                            chosen={chosenShadow?.label === label}
                            onChoose={() => studio.write('shadow', scope, value)}
                        >
                            <span
                                aria-hidden="true"
                                className="flex h-14 w-full items-center justify-center rounded-[3px] bg-muted"
                            >
                                <span
                                    className="size-7 rounded-sm bg-card transition-transform duration-normal ease-theme group-hover/tile:-translate-y-0.5"
                                    style={{
                                        boxShadow: value.md === 'none' ? '0 0 0 1px hsl(var(--border))' : value.md,
                                    }}
                                />
                            </span>
                        </Tile>
                    ))}
                </div>
            </Group>

            <Group title="Room" aside={chosenRoom ? undefined : 'Its own'}>
                <ToggleGroup
                    type="single"
                    value={chosenRoom?.id ?? ''}
                    onValueChange={(value) => {
                        const room = ROOMS.find((option) => option.id === value);
                        if (room) studio.write('spacing', scope, room.value);
                    }}
                    aria-label="Room"
                    className="grid w-full grid-cols-3"
                >
                    {ROOMS.map((room) => (
                        <ToggleGroupItem key={room.id} value={room.id}>
                            {room.label}
                        </ToggleGroupItem>
                    ))}
                </ToggleGroup>
            </Group>

            <SwitchRow
                label="Different in the dark"
                hint="A shadow needs more strength to show on a dark page."
                checked={split}
                onChange={(on) =>
                    studio.edit((current) =>
                        ['radius', 'spacing', 'shadow'].reduce<Tokens>((next, key) => {
                            const full = seeded(next, studio.preset.id, key);
                            // Nothing set anywhere: start both schemes from what the engine uses
                            const start =
                                full[key] === undefined
                                    ? {
                                          ...full,
                                          [key]:
                                              key === 'radius'
                                                  ? corner
                                                  : { ...(key === 'spacing' ? spacing : shadows) },
                                      }
                                    : full;
                            return setSplit(start, key, on);
                        }, current),
                    )
                }
            />

            <More label="Exact values">
                <ExactRow
                    id={`${id}-radius`}
                    label="Corner"
                    value={corner}
                    placeholder="0.5rem"
                    onCommit={(value) => studio.write('radius', scope, value)}
                />
                {SPACES.map(([key, label]) => (
                    <ExactRow
                        key={key}
                        id={`${id}-${key}`}
                        label={label}
                        value={spacing[key] ?? ''}
                        placeholder={DEFAULT_SPACING[key]}
                        onCommit={(value) => studio.write('spacing', scope, { [key]: value })}
                    />
                ))}
                {STEPS.map((step) => (
                    <ExactRow
                        key={step}
                        id={`${id}-shadow-${step}`}
                        label={`Shadow ${step}`}
                        value={shadows[step] ?? ''}
                        placeholder={DEFAULT_SHADOWS[step]}
                        onCommit={(value) => studio.write('shadow', scope, { [step]: value })}
                    />
                ))}
            </More>

            <Origin studio={studio} part="shape" />
        </div>
    );
}

/** A CSS value as text. Emptying it puts the engine's own value back. */
function ExactRow({
    id,
    label,
    value,
    placeholder,
    onCommit,
}: {
    id: string;
    label: string;
    value: string;
    placeholder: string;
    onCommit: (value: string) => void;
}) {
    return (
        <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-3">
            <label htmlFor={id} className="text-[0.8125rem] text-muted-foreground">
                {label}
            </label>
            <Input
                id={id}
                value={value}
                placeholder={placeholder}
                spellCheck={false}
                onChange={(event) => onCommit(event.target.value)}
                onBlur={(event) => event.target.value.trim() === '' && onCommit(placeholder)}
                className="h-8 font-mono text-xs"
            />
        </div>
    );
}

/** The panel's row when it is closed: one corner with its shadow. */
export function ShapeSummary({ studio }: { studio: Studio }) {
    const theme = studio.themes[studio.scheme];
    return (
        <span
            aria-hidden="true"
            className="block h-5 w-8 border-2 border-muted-foreground bg-card transition-[border-radius] duration-normal ease-theme"
            style={{ borderRadius: `min(${cornerOf(theme.radius)}, 0.625rem)` }}
        />
    );
}
