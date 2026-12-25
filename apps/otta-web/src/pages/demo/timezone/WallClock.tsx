import { getTimezoneOffsetMinutes, type Timezone } from '@ottabase/utils/timezone';
import { cn } from '@ottabase/ui';
import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { DAY, MINUTE, angleOf, minutesTo, wallMinutes } from './minutes';

const TICKS = Array.from({ length: 60 }, (_, index) => index);

/**
 * A wall clock whose hands can be dragged. The face says whether it is day or night there: a light one from six to six,
 * a dark one for the rest, in either theme.
 */
export function WallClock({
    zone,
    city,
    at,
    onMove,
}: {
    zone: Timezone;
    city: string;
    at: number;
    /** Minutes to move the moment by. */
    onMove: (minutes: number) => void;
}) {
    const face = useRef<HTMLDivElement>(null);
    const [grabbed, setGrabbed] = useState<60 | 720 | null>(null);
    const minutes = wallMinutes(at, zone);
    const day = minutes >= 6 * 60 && minutes < 18 * 60;
    const label = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(Math.floor(minutes % 60)).padStart(2, '0')}`;

    // Degrees are counted on from the first render instead of within the hour, so a hand that passes twelve goes on round
    const [origin] = useState(at);
    const turned = (at - origin) / MINUTE + ((origin / MINUTE) % DAY) + getTimezoneOffsetMinutes(zone, new Date(at));

    const pointAt = (event: PointerEvent) => {
        const box = face.current!.getBoundingClientRect();
        const x = event.clientX - box.left - box.width / 2;
        const y = event.clientY - box.top - box.height / 2;
        return { angle: angleOf(x, y), distance: Math.hypot(x, y) / (box.width / 2) };
    };
    const move = (angle: number, round: 60 | 720) => {
        const by = minutesTo(angle, Math.floor(minutes), round);
        if (by) onMove(by);
    };
    const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        const { angle, distance } = pointAt(event);
        const off = (hand: number) => Math.abs(((angle - hand + 540) % 360) - 180);
        // Close to the middle, on the short hand: that is the hour. Anywhere else, the minutes come to the pointer
        const round = distance < 0.55 && off(minutes / 2) < Math.min(20, off(minutes * 6)) ? 720 : 60;
        setGrabbed(round);
        if (round === 60) move(angle, 60);
    };
    const onKeyDown = (event: KeyboardEvent) => {
        const by = {
            ArrowUp: 1,
            ArrowRight: 1,
            ArrowDown: -1,
            ArrowLeft: -1,
            PageUp: 60,
            PageDown: -60,
        }[event.key];
        if (!by) return;
        event.preventDefault();
        onMove(by);
    };

    const hand = (degrees: number) => ({ transform: `rotate(${degrees}deg)` });
    const swing = !grabbed && 'motion-safe:transition-transform motion-safe:duration-slow motion-safe:ease-theme';

    return (
        <div
            ref={face}
            role="slider"
            tabIndex={0}
            aria-label={`Time in ${city}`}
            aria-valuemin={0}
            aria-valuemax={DAY - 1}
            aria-valuenow={Math.floor(minutes)}
            aria-valuetext={label}
            onPointerDown={onPointerDown}
            onPointerMove={(event) => grabbed && move(pointAt(event).angle, grabbed)}
            onPointerUp={() => setGrabbed(null)}
            onPointerCancel={() => setGrabbed(null)}
            onKeyDown={onKeyDown}
            className={cn(
                'group relative aspect-square w-full max-w-56 cursor-grab touch-none select-none rounded-full border shadow-md transition-colors duration-slow ease-theme active:cursor-grabbing',
                day
                    ? 'bg-card text-card-foreground dark:border-transparent dark:bg-foreground dark:text-background'
                    : 'border-transparent bg-foreground text-background dark:border-border dark:bg-card dark:text-foreground',
            )}
        >
            <svg viewBox="-100 -100 200 200" className="size-full" aria-hidden="true">
                {TICKS.map((tick) => (
                    <line
                        key={tick}
                        y1={-91}
                        y2={tick % 5 ? -88 : tick % 15 ? -83 : -79}
                        stroke="currentColor"
                        strokeWidth={tick % 5 ? 1 : tick % 15 ? 1.5 : 2.5}
                        strokeLinecap="round"
                        opacity={tick % 5 ? 0.35 : 0.8}
                        transform={`rotate(${tick * 6})`}
                    />
                ))}
                <g style={hand(turned / 2)} className={cn(swing)}>
                    <line y1={8} y2={-46} stroke="currentColor" strokeWidth={6} strokeLinecap="round" />
                </g>
                <g style={hand(Math.floor(turned) * 6)} className={cn(swing)}>
                    <line y1={12} y2={-70} stroke="currentColor" strokeWidth={3.5} strokeLinecap="round" />
                    <circle
                        cy={-70}
                        r={5}
                        className={cn(
                            'fill-current transition-[r] duration-fast ease-theme group-hover:[r:7px] group-focus-visible:[r:7px]',
                            grabbed === 60 && '[r:8px]',
                        )}
                    />
                </g>
                <g style={hand((turned % 1) * 360)}>
                    <line y1={16} y2={-78} className="stroke-ring" strokeWidth={1.25} strokeLinecap="round" />
                </g>
                <circle r={4.5} className="fill-ring" />
            </svg>
        </div>
    );
}
