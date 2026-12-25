import type { TokenMotion } from '@ottabase/brand-engine';
import { Button, ToggleGroup, ToggleGroupItem, cn } from '@ottabase/ui';
import { Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
    isDisabled,
    isSplit,
    readCategory,
    seeded,
    setDisabled,
    setSplit,
    writeCategory,
    type EditScope,
} from '../tokens';
import type { Studio } from '../studio';
import { Group, Origin, SchemeSwitch, SwitchRow, Tile } from './bits';
import { SliderRow } from './TypePanel';

const CURVES = [
    { value: 'cubic-bezier(0.4, 0, 0.2, 1)', label: 'Even' },
    { value: 'cubic-bezier(0, 0, 0.2, 1)', label: 'Settle' },
    { value: 'cubic-bezier(0.4, 0, 1, 1)', label: 'Leave' },
    { value: 'linear', label: 'Straight' },
    { value: 'cubic-bezier(0.34, 1.56, 0.64, 1)', label: 'Spring' },
];

const SPEEDS = [
    { key: 'durationFast', label: 'Quick', on: 'Hovers and switches', min: 50, max: 500 },
    { key: 'durationNormal', label: 'Normal', on: 'Menus, tabs, messages', min: 100, max: 1000 },
    { key: 'durationSlow', label: 'Slow', on: 'Panels, pages, charts', min: 200, max: 2000 },
] as const;

const EASINGS = [
    { key: 'easing', label: 'Moving' },
    { key: 'easingEnter', label: 'Arriving' },
    { key: 'easingExit', label: 'Leaving' },
] as const;
type EasingKey = (typeof EASINGS)[number]['key'];

/** `left`, not a transform: the runner stops exactly at the end of its line at any width. */
const KEYFRAMES = `
@keyframes motion-run { from { left: 0; } to { left: calc(100% - 0.75rem); } }
@keyframes motion-x { from { transform: translateX(0); } to { transform: translateX(100%); } }
@keyframes motion-y { from { transform: translateY(100%); } to { transform: translateY(0); } }
`;

/** "120ms" or "0.12s", as milliseconds. */
export const ms = (value: string | undefined, fallback: number) => {
    const number = Number.parseFloat(value ?? '');
    if (!Number.isFinite(number)) return fallback;
    return Math.round(/\ds\s*$/.test(value ?? '') && !/ms\s*$/.test(value ?? '') ? number * 1000 : number);
};

/** Control points of a cubic-bezier; null for a word like `linear`. */
function controlPoints(value: string): number[] | null {
    const parts = /cubic-bezier\(([^)]+)\)/i
        .exec(value)?.[1]
        .split(',')
        .map((part) => Number.parseFloat(part));
    return parts?.length === 4 && parts.every(Number.isFinite) ? parts : null;
}

/** A curve in a unit square: across is time, up is distance. Steep is fast. */
export function curvePath(value: string): string {
    const points = controlPoints(value);
    if (!points) return 'M0 100 L100 0';
    const [x1, y1, x2, y2] = points.map((point) => Math.round(point * 100));
    return `M0 100 C ${x1} ${100 - y1} ${x2} ${100 - y2} 100 0`;
}

function Curve({ value, className }: { value: string; className?: string }) {
    return (
        <svg viewBox="-6 -40 112 150" className={cn('overflow-visible', className)} aria-hidden="true">
            <path d={curvePath(value)} fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
        </svg>
    );
}

/** The curve, and under the pointer a dot that travels it: across at an even pace, up at the curve's. */
function CurveTile({
    value,
    label,
    chosen,
    onChoose,
}: {
    value: string;
    label: string;
    chosen: boolean;
    onChoose: () => void;
}) {
    return (
        <Tile label={label} chosen={chosen} onChoose={onChoose} className="px-1.5">
            <span className="relative block h-11 w-9">
                <Curve
                    value={value}
                    className="h-full w-full text-muted-foreground group-aria-checked/tile:text-primary"
                />
                <span
                    aria-hidden="true"
                    className="absolute inset-x-[5%] bottom-[7%] top-[27%] hidden group-hover/tile:block group-focus-visible/tile:block motion-reduce:!hidden"
                    style={{ animation: 'motion-x 900ms linear infinite' }}
                >
                    <span className="absolute inset-0" style={{ animation: `motion-y 900ms ${value} infinite` }}>
                        <span className="absolute -left-1 -top-1 size-2 rounded-full bg-primary" />
                    </span>
                </span>
            </span>
        </Tile>
    );
}

export function MotionPanel({ studio }: { studio: Studio }) {
    const { scheme, tokens } = studio;
    const [role, setRole] = useState<EasingKey>('easing');
    const split = isSplit(tokens, 'motion');
    const scope: EditScope = split ? scheme : 'both';
    const motion = {
        ...studio.themes[scheme].motion,
        ...readCategory<Partial<TokenMotion>>(studio.effective, 'motion', scheme),
    } as Partial<TokenMotion>;
    const off = isDisabled(tokens, 'motion') || motion.disableAnimations === true;
    const speeds = SPEEDS.map((speed, index) => ms(motion[speed.key], [100, 200, 400][index]));
    const easing = motion.easing ?? CURVES[0].value;
    const chosen = motion[role] ?? easing;

    // Every change plays again, so a slider is felt while it is dragged
    const [run, setRun] = useState(0);
    const signature = [...speeds, motion.easing, motion.easingEnter, motion.easingExit, off].join();
    const first = useRef(true);
    useEffect(() => {
        if (first.current) first.current = false;
        else setRun((count) => count + 1);
    }, [signature]);

    return (
        <div className="flex flex-col gap-6">
            <style>{KEYFRAMES}</style>
            <SwitchRow
                label="Let things move"
                hint={
                    off
                        ? 'Off: everything arrives where it is going at once.'
                        : 'People who ask their device for less motion always get less.'
                }
                checked={!off}
                onChange={(on) =>
                    studio.edit((current) => {
                        const next = setDisabled(current, 'motion', !on);
                        // The older per-scheme flag says the same thing; turning motion on has to clear it too
                        return on && motion.disableAnimations
                            ? writeCategory(next, 'motion', 'both', { disableAnimations: false })
                            : next;
                    })
                }
            />
            <fieldset disabled={off} className={cn('flex flex-col gap-6', off && 'pointer-events-none opacity-50')}>
                {split && <SchemeSwitch studio={studio} />}

                <Group title="Speed">
                    {/* All three leave together, so the gaps are the durations */}
                    <div aria-hidden="true" className="flex flex-col gap-1 rounded-md bg-muted px-3 py-3">
                        {SPEEDS.map((speed, index) => (
                            <span key={speed.key} className="relative block h-3.5">
                                <span className="absolute inset-x-0 top-1/2 h-px bg-input" />
                                <span
                                    key={run}
                                    data-runner={speed.key}
                                    className="absolute top-1/2 size-3 -translate-y-1/2 rounded-full bg-primary"
                                    style={{ animation: `motion-run ${off ? 0 : speeds[index]}ms ${easing} forwards` }}
                                />
                            </span>
                        ))}
                    </div>
                    {SPEEDS.map((speed, index) => (
                        <div key={speed.key} title={speed.on}>
                            <SliderRow
                                label={speed.label}
                                shown={`${speeds[index]}ms`}
                                value={speeds[index]}
                                min={speed.min}
                                max={speed.max}
                                step={10}
                                onChange={(next) => studio.write('motion', scope, { [speed.key]: `${next}ms` })}
                            />
                        </div>
                    ))}
                </Group>

                <Group title="Curve">
                    <ToggleGroup
                        type="single"
                        value={role}
                        onValueChange={(value) => value && setRole(value as EasingKey)}
                        aria-label="Which movement"
                        className="grid w-full grid-cols-3"
                    >
                        {EASINGS.map((option) => (
                            <ToggleGroupItem key={option.key} value={option.key}>
                                {option.label}
                            </ToggleGroupItem>
                        ))}
                    </ToggleGroup>
                    <div role="radiogroup" aria-label="Curve" className="grid grid-cols-5 gap-2">
                        {CURVES.map((curve) => (
                            <CurveTile
                                key={curve.value}
                                {...curve}
                                chosen={chosen === curve.value}
                                onChoose={() => studio.write('motion', scope, { [role]: curve.value })}
                            />
                        ))}
                    </div>
                    {!CURVES.some((curve) => curve.value === chosen) && (
                        <p className="text-[0.8125rem] leading-snug text-muted-foreground">
                            Uses its own curve, <code className="font-mono text-xs">{chosen}</code>
                        </p>
                    )}
                </Group>

                <Button
                    variant="outline"
                    onClick={() => {
                        setRun((count) => count + 1);
                        studio.play();
                    }}
                >
                    <Play className="draw-line" />
                    Play it
                </Button>
                <SwitchRow
                    label="Different in the dark"
                    checked={split}
                    onChange={(on) =>
                        studio.edit((current) => setSplit(seeded(current, studio.preset.id, 'motion'), 'motion', on))
                    }
                />
            </fieldset>
            <Origin studio={studio} part="motion" />
        </div>
    );
}

/** The panel's row when it is closed: the curve everything moves on. */
export function MotionSummary({ studio }: { studio: Studio }) {
    const { motion } = studio.themes[studio.scheme];
    if (isDisabled(studio.tokens, 'motion') || motion.disableAnimations) {
        return <span className="text-sm text-muted-foreground">Off</span>;
    }
    return <Curve value={motion.easing ?? CURVES[0].value} className="h-5 w-7 text-muted-foreground" />;
}
