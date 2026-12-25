import { useEffect, useRef } from 'react';

export interface Pulse {
    id: number;
    /** `performance.now()` when it was sent. */
    at: number;
    /** 0 to 1: how tall it stands. */
    size: number;
}

const WINDOW = 14_000;
const WIDTH = 1000;
const HEIGHT = 96;
const MID = 66;

/** The line at one moment: flat, with a beat where each event was sent, drifting away to the left. */
function path(pulses: Pulse[], now: number): string {
    let d = `M0 ${MID}`;
    for (const { at, size } of pulses) {
        const age = now - at;
        if (age > WINDOW + 400) continue;
        const x = WIDTH * (1 - age / WINDOW);
        // It springs up as it is sent, and settles.
        const up = (1 - Math.exp(-age / 60)) * (18 + size * 40);
        const pts: [number, number][] = [
            [-13, 0],
            [-8, 0.16],
            [-4, 1],
            [2, -0.42],
            [7, 0.1],
            [11, 0],
        ];
        for (const [dx, k] of pts) d += `L${(x + dx).toFixed(1)} ${(MID - up * k).toFixed(1)}`;
    }
    return `${d}L${WIDTH} ${MID}`;
}

/** One line that beats once for each event sent. It rests when nothing is on it, and stands still under reduced motion. */
export function PulseLine({ pulses }: { pulses: Pulse[] }) {
    const line = useRef<SVGPathElement>(null);

    useEffect(() => {
        const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        let frame = 0;
        const draw = () => {
            const now = performance.now();
            if (still) {
                // The last few, side by side, without the drift.
                const spaced = pulses.slice(-12).map((pulse, i, all) => ({
                    ...pulse,
                    at: now - (all.length - i) * (WINDOW / 13),
                }));
                line.current?.setAttribute('d', path(spaced, now));
                return;
            }
            line.current?.setAttribute('d', path(pulses, now));
            if (pulses.some((pulse) => now - pulse.at < WINDOW + 400)) frame = requestAnimationFrame(draw);
        };
        draw();
        return () => cancelAnimationFrame(frame);
    }, [pulses]);

    return (
        <svg
            aria-hidden="true"
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            preserveAspectRatio="none"
            className="h-24 w-full text-primary"
        >
            <path
                ref={line}
                d={`M0 ${MID}L${WIDTH} ${MID}`}
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
            />
        </svg>
    );
}
