import { cn } from '@ottabase/ui';
import { useMemo, type PointerEvent } from 'react';

export interface DayMark {
    /** What the stroke belongs to: a row of the list beside the line. Several strokes may share one. */
    id: string;
    at: number;
    bad?: boolean;
}

export interface DayComb {
    id: string;
    /** Things that happen all day long: one low comb instead of hundreds of strokes. */
    at: number[];
    bad?: boolean;
}

/** How near a stroke the pointer has to be, in pixels. Strokes minutes apart lie closer than that: the nearest wins. */
const REACH = 16;

/**
 * A day drawn as one line, with a stroke wherever something happens on it. Pointing lights the stroke and, through
 * `aimed`, the row it stands for; pointing at the row lights its strokes. The list says the same in words, so the line is
 * silent to a screen reader.
 */
export function DayLine({
    from,
    to,
    marks,
    combs = [],
    hours = [],
    aimed,
    onAim,
    onPick,
    className,
}: {
    from: number;
    to: number;
    marks: DayMark[];
    combs?: DayComb[];
    /** Words under the line: "06:00". */
    hours?: { at: number; label: string; minor?: boolean }[];
    aimed?: string | null;
    onAim?: (mark: DayMark | null) => void;
    onPick?: (mark: DayMark) => void;
    className?: string;
}) {
    const span = to - from;
    const place = (at: number) => `${((at - from) / span) * 100}%`;
    const paths = useMemo(
        () =>
            combs.map((comb) => ({
                ...comb,
                // Closer than the pixels are: a stroke each would only add up to a block
                solid: comb.at.length > 400,
                d: comb.at.map((at) => `M${(((at - from) / span) * 1440).toFixed(1)} 0V8`).join(''),
            })),
        [combs, from, span],
    );
    const nearest = (event: PointerEvent<HTMLDivElement>): DayMark | null => {
        const box = event.currentTarget.getBoundingClientRect();
        const x = event.clientX - box.left;
        const away = (mark: DayMark) => Math.abs(((mark.at - from) / span) * box.width - x);
        const best = marks.reduce<DayMark | null>((a, b) => (a && away(a) <= away(b) ? a : b), null);
        return best && away(best) <= REACH ? best : null;
    };
    return (
        <div aria-hidden="true" data-slot="day-line" className={cn('select-none', className)}>
            <div
                className={cn('relative h-12', onPick && aimed && 'cursor-pointer')}
                onPointerMove={onAim && ((event) => onAim(nearest(event)))}
                onPointerDown={onAim && ((event) => onAim(nearest(event)))}
                onPointerLeave={onAim && (() => onAim(null))}
                onClick={
                    onPick &&
                    ((event) => {
                        const mark = nearest(event as unknown as PointerEvent<HTMLDivElement>);
                        if (mark) onPick(mark);
                    })
                }
            >
                <span className="absolute inset-x-0 bottom-2 h-px bg-input" />
                {paths.map((comb) =>
                    comb.solid ? (
                        <span
                            key={comb.id}
                            className={cn(
                                'absolute inset-x-0 bottom-2 rounded-full transition-[height,background-color] duration-normal ease-theme',
                                aimed === comb.id ? 'h-1.5 bg-primary' : 'h-[3px]',
                                aimed !== comb.id && (comb.bad ? 'bg-destructive' : 'bg-input'),
                            )}
                        />
                    ) : (
                        <svg
                            key={comb.id}
                            viewBox="0 0 1440 8"
                            preserveAspectRatio="none"
                            className={cn(
                                'absolute inset-x-0 bottom-2 w-full transition-[height,color] duration-normal ease-theme',
                                aimed === comb.id ? 'h-4' : 'h-2',
                                aimed === comb.id ? 'text-primary' : comb.bad ? 'text-destructive' : 'text-input',
                            )}
                        >
                            <path d={comb.d} stroke="currentColor" vectorEffect="non-scaling-stroke" strokeWidth={1} />
                        </svg>
                    ),
                )}
                {marks.map((mark, index) => (
                    <span
                        key={`${mark.id}-${mark.at}-${index}`}
                        style={{ left: place(mark.at), animationDelay: `${Math.min(index * 18, 500)}ms` }}
                        className={cn(
                            'absolute bottom-2 w-[3px] origin-bottom -translate-x-1/2 rounded-t-full transition-[height,background-color] duration-fast ease-theme motion-safe:animate-in motion-safe:fade-in fill-mode-backwards',
                            aimed === mark.id ? 'h-10' : 'h-6',
                            mark.bad ? 'bg-destructive' : aimed === mark.id ? 'bg-primary' : 'bg-foreground',
                            aimed && aimed !== mark.id && 'opacity-35',
                        )}
                    />
                ))}
            </div>
            {hours.length > 0 && (
                <div className="relative h-4 text-xs tabular-nums text-muted-foreground">
                    {hours.map(({ at, label, minor }) => {
                        const share = (at - from) / span;
                        return (
                            <span
                                key={at}
                                style={{ left: place(at) }}
                                className={cn(
                                    'absolute whitespace-nowrap',
                                    share > 0.02 && share < 0.98 && '-translate-x-1/2',
                                    share >= 0.98 && '-translate-x-full',
                                    minor && 'max-md:hidden',
                                )}
                            >
                                {label}
                            </span>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
