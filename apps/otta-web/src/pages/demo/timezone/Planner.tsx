import { cn } from '@ottabase/ui';
import type { Timezone } from '@ottabase/utils/timezone';
import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { DAY, MINUTE, wallMinutes } from './minutes';

export const PEOPLE: { name: string; city: string; zone: Timezone }[] = [
    { name: 'Aryabhata', city: 'Kochi', zone: 'Asia/Kolkata' },
    { name: 'Einstein', city: 'Berlin', zone: 'Europe/Berlin' },
    { name: 'Tesla', city: 'New York', zone: 'America/New_York' },
];
const WORK = [9 * 60, 17 * 60] as const;
const AWAKE = [7 * 60, 22 * 60] as const;
/** The line moves by quarter hours. */
const STEP = 15;

const within = (minutes: number, [from, to]: readonly [number, number]) => minutes >= from && minutes < to;
export const doing = (at: number, zone: Timezone) => {
    const minutes = wallMinutes(at, zone);
    return within(minutes, WORK) ? 'at work' : within(minutes, AWAKE) ? 'up' : 'asleep';
};

/** The moment in the day that starts here when most people are at work, then most are awake. */
export function bestMoment(start: number): number {
    let best = start;
    let most = -1;
    for (let minutes = 0; minutes < DAY; minutes += 30) {
        const at = start + minutes * MINUTE;
        const score = PEOPLE.reduce((sum, { zone }) => {
            const now = doing(at, zone);
            return sum + (now === 'at work' ? 10 : now === 'up' ? 1 : 0);
        }, 0);
        if (score > most) [best, most] = [at, score];
    }
    return best;
}

/** Where a stretch of the local day falls in the 24 hours from `start`, as shares; two pieces when it wraps round. */
function pieces(start: number, zone: Timezone, [from, to]: readonly [number, number]) {
    const first = wallMinutes(start, zone);
    const begin = (from - first + DAY) % DAY;
    const end = begin + (to - from);
    const whole = [{ left: begin / DAY, width: (Math.min(end, DAY) - begin) / DAY }];
    return end > DAY ? [...whole, { left: 0, width: (end - DAY) / DAY }] : whole;
}

/** The same day in three places, one under the other, and one line through all of them to drag. */
export function Planner({ start, at, onChange }: { start: number; at: number; onChange: (at: number) => void }) {
    const area = useRef<HTMLDivElement>(null);
    const share = (at - start) / (DAY * MINUTE);
    const set = (minutes: number) =>
        onChange(start + Math.max(0, Math.min(DAY - STEP, Math.round(minutes / STEP) * STEP)) * MINUTE);

    const follow = (event: PointerEvent) => {
        const box = area.current!.getBoundingClientRect();
        set(((event.clientX - box.left) / box.width) * DAY);
    };
    const onKeyDown = (event: KeyboardEvent) => {
        const by = { ArrowRight: STEP, ArrowUp: STEP, ArrowLeft: -STEP, ArrowDown: -STEP, PageUp: 60, PageDown: -60 }[
            event.key
        ];
        if (!by) return;
        event.preventDefault();
        set((at - start) / MINUTE + by);
    };

    return (
        <div className="grid grid-cols-[4.5rem_minmax(0,1fr)_3.25rem] gap-x-4 sm:grid-cols-[7rem_minmax(0,1fr)_4rem]">
            <ul className="flex flex-col gap-2">
                {PEOPLE.map(({ name, city }) => (
                    <li key={name} className="flex h-12 flex-col justify-center">
                        <span className="text-sm font-medium">{name}</span>
                        <span className="truncate text-[0.8125rem] text-muted-foreground">{city}</span>
                    </li>
                ))}
            </ul>
            <div
                ref={area}
                role="slider"
                tabIndex={0}
                aria-label="Time of the meeting"
                aria-valuemin={0}
                aria-valuemax={DAY - STEP}
                aria-valuenow={(at - start) / MINUTE}
                aria-valuetext={PEOPLE.map(({ city, zone }) => `${clockTime(at, zone)} in ${city}`).join(', ')}
                onPointerDown={(event) => {
                    event.currentTarget.setPointerCapture(event.pointerId);
                    follow(event);
                }}
                onPointerMove={(event) => event.currentTarget.hasPointerCapture(event.pointerId) && follow(event)}
                onKeyDown={onKeyDown}
                className="group relative flex cursor-ew-resize touch-none select-none flex-col gap-2 rounded-md outline-offset-4"
            >
                {PEOPLE.map(({ name, zone }) => (
                    <div key={name} className="relative h-12 overflow-hidden rounded-md bg-muted dark:bg-background">
                        {pieces(start, zone, AWAKE).map((piece) => (
                            <span
                                key={piece.left}
                                className="absolute inset-y-0 bg-card dark:bg-muted"
                                style={{ left: `${piece.left * 100}%`, width: `${piece.width * 100}%` }}
                            />
                        ))}
                        {pieces(start, zone, WORK).map((piece) => (
                            <span
                                key={piece.left}
                                className="absolute inset-y-0 border-b-2 border-primary bg-accent"
                                style={{ left: `${piece.left * 100}%`, width: `${piece.width * 100}%` }}
                            />
                        ))}
                        <span className="absolute inset-0 rounded-md border" />
                    </div>
                ))}
                <span
                    className="pointer-events-none absolute -inset-y-2 w-0.5 -translate-x-1/2 rounded-full bg-foreground"
                    style={{ left: `${share * 100}%` }}
                >
                    <span className="absolute left-1/2 top-0 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-foreground bg-card transition duration-fast ease-theme group-hover:scale-125 group-active:scale-125 group-active:bg-foreground" />
                </span>
            </div>
            <ul className="flex flex-col gap-2 text-right">
                {PEOPLE.map(({ name, zone }) => {
                    const now = doing(at, zone);
                    return (
                        <li key={name} className="flex h-12 flex-col justify-center">
                            <span className="text-sm font-medium tabular-nums">{clockTime(at, zone)}</span>
                            <span
                                className={cn(
                                    'text-[0.8125rem] text-muted-foreground',
                                    now === 'at work' && 'text-success-text',
                                )}
                            >
                                {now}
                            </span>
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}

export function clockTime(at: number, zone: Timezone): string {
    const minutes = Math.floor(wallMinutes(at, zone));
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}
