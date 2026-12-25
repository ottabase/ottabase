import { cn } from '@ottabase/ui';
import { useEffect, useRef, type ReactNode } from 'react';

/**
 * A drawn line that behaves like a string: it draws itself, then answers the pointer. Drag across it and it bends,
 * rings and settles. Anything inside marked `data-on-line="0.42"` (a position along the line, 0 to 1) rides on it.
 *
 * Plain SVG over an ordinary drawing: without JavaScript, without layout (tests) or with reduced motion it is the
 * line at rest. The simulation runs only while something is moving, so an idle page costs nothing.
 */
export interface PluckLineProps {
    /** The path at rest, in viewBox units. */
    d: string;
    /** Width and height of the drawing. */
    size: [width: number, height: number];
    strokeWidth: number;
    className?: string;
    children?: ReactNode;
}

/** Points the line is simulated with: enough that a tight curve shows no corners. */
const POINTS = 170;
/** Pull between neighbours, pull back to rest, and drag. Tuned to ring about four times and settle in two seconds. */
const TENSION = 2600;
const RESTORE = 55;
const DRAG = 2.6;
const STEP = 1 / 120;

export function PluckLine({ d, size: [width, height], strokeWidth, className, children }: PluckLineProps) {
    const hostRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const host = hostRef.current;
        const svg = host?.querySelector('svg');
        const lines = host ? [...host.querySelectorAll<SVGPathElement>('path[data-line]')] : [];
        const rest = lines[0];
        if (!host || !svg || !rest || typeof rest.getPointAtLength !== 'function') return;
        if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

        // Rest shape: a point and its normal every (length / POINTS)
        const total = rest.getTotalLength();
        const x = new Float32Array(POINTS);
        const y = new Float32Array(POINTS);
        for (let i = 0; i < POINTS; i++) {
            const point = rest.getPointAtLength((i / (POINTS - 1)) * total);
            x[i] = point.x;
            y[i] = point.y;
        }
        const nx = new Float32Array(POINTS);
        const ny = new Float32Array(POINTS);
        for (let i = 0; i < POINTS; i++) {
            const before = Math.max(i - 1, 0);
            const after = Math.min(i + 1, POINTS - 1);
            const length = Math.hypot(x[after] - x[before], y[after] - y[before]) || 1;
            nx[i] = -(y[after] - y[before]) / length;
            ny[i] = (x[after] - x[before]) / length;
        }

        // Displacement along the normal, and its speed. The two ends are held.
        const offset = new Float32Array(POINTS);
        const speed = new Float32Array(POINTS);
        // What is drawn. A thick cord cannot bend tighter than its own width, so the wave is spread over that much of it
        const bend = new Float32Array(POINTS);
        const spread = new Float32Array(POINTS);
        const stiff = Math.min(Math.round((strokeWidth * 0.85) / (total / (POINTS - 1))), 8);
        // Held still, beside the two ends: where the line passes over its own beginning, and where it doubles back on
        // itself. A wave through either would pull the two layers apart
        const held = [0];
        for (let i = 2; i < POINTS - 2; i++) if (nx[i - 2] * nx[i + 2] + ny[i - 2] * ny[i + 2] < 0.2) held.push(i);
        const free = Float32Array.from({ length: POINTS }, (_, i) => {
            const nearest = Math.min(...held.map((at) => Math.hypot(x[i] - x[at], y[i] - y[at])));
            const away = Math.min(nearest / (strokeWidth * 2.4), 1);
            return away * away * (3 - 2 * away);
        });
        const blur = (from: Float32Array, to: Float32Array) => {
            for (let i = 1; i < POINTS - 1; i++) {
                // Narrower towards the held ends, so they stay where they are
                const span = Math.min(stiff, i, POINTS - 1 - i);
                let sum = 0;
                for (let j = i - span; j <= i + span; j++) sum += from[j];
                to[i] = sum / (2 * span + 1);
            }
        };
        // Everything is in proportion to the drawing, so a small mark and a wide stage ring alike
        const unit = Math.min(width, height) / 100;
        const limit = 14 * unit;
        const reach = 9 * unit;
        const riders = [...host.querySelectorAll<HTMLElement>('[data-on-line]')].map((element) => ({
            element,
            at: Math.round(Number(element.dataset.onLine) * (POINTS - 1)),
        }));

        let frame = 0;
        let last = 0;

        const draw = () => {
            blur(offset, spread);
            blur(spread, bend);
            for (let i = 0; i < POINTS; i++) bend[i] *= free[i];
            let path = '';
            for (let i = 0; i < POINTS; i++) {
                path += `${i ? 'L' : 'M'}${(x[i] + nx[i] * bend[i]).toFixed(2)} ${(y[i] + ny[i] * bend[i]).toFixed(2)}`;
            }
            for (const line of lines) line.setAttribute('d', path);
            const scale = host.clientWidth / width;
            for (const { element, at } of riders) {
                element.style.translate = `${nx[at] * bend[at] * scale}px ${ny[at] * bend[at] * scale}px`;
            }
        };
        const settle = () => {
            offset.fill(0);
            speed.fill(0);
            for (const line of lines) line.setAttribute('d', d);
            for (const { element } of riders) element.style.translate = '';
            frame = 0;
        };
        const step = () => {
            for (let i = 1; i < POINTS - 1; i++) {
                const pull = offset[i - 1] - 2 * offset[i] + offset[i + 1];
                speed[i] += (TENSION * pull - RESTORE * offset[i] - DRAG * speed[i]) * STEP;
            }
            let energy = 0;
            for (let i = 1; i < POINTS - 1; i++) {
                offset[i] = Math.max(-limit, Math.min(limit, offset[i] + speed[i] * STEP));
                energy = Math.max(energy, Math.abs(offset[i]) + Math.abs(speed[i]) * 0.02);
            }
            return energy;
        };
        const tick = (now: number) => {
            // A tab that was away for a while resumes; it does not catch up
            const steps = Math.min(Math.max(Math.round((now - last) / 1000 / STEP), 1), 4);
            last = now;
            let energy = 0;
            for (let i = 0; i < steps; i++) energy = step();
            if (energy < 0.03 * unit) {
                settle();
                return;
            }
            draw();
            frame = requestAnimationFrame(tick);
        };
        const wake = () => {
            if (frame) return;
            last = performance.now();
            frame = requestAnimationFrame(tick);
        };

        // The pointer pushes the points near it, in the direction it moves
        let previous: { x: number; y: number; time: number } | null = null;
        const onMove = (event: PointerEvent) => {
            const matrix = svg.getScreenCTM();
            if (!matrix) return;
            const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
            const from = previous;
            previous = { x: point.x, y: point.y, time: event.timeStamp };
            if (!from || event.timeStamp - from.time > 120) return;
            const elapsed = Math.max((event.timeStamp - from.time) / 1000, 0.004);
            const vx = (point.x - from.x) / elapsed;
            const vy = (point.y - from.y) / elapsed;
            let touched = false;
            for (let i = 1; i < POINTS - 1; i++) {
                const distance = Math.hypot(x[i] + nx[i] * offset[i] - point.x, y[i] + ny[i] * offset[i] - point.y);
                if (distance > reach) continue;
                const push = (vx * nx[i] + vy * ny[i]) * (1 - distance / reach) ** 2 * 0.2;
                speed[i] += Math.max(-320 * unit, Math.min(320 * unit, push));
                touched = true;
            }
            if (touched) wake();
        };
        const onLeave = () => {
            previous = null;
        };

        host.addEventListener('pointermove', onMove);
        host.addEventListener('pointerleave', onLeave);
        // Once it has drawn itself, one soft note: the line says it can be touched
        const note = window.setTimeout(() => {
            const middle = Math.round(POINTS * 0.62);
            for (let i = 1; i < POINTS - 1; i++) speed[i] += 130 * unit * Math.exp(-((i - middle) ** 2) / 140);
            wake();
        }, 1750);

        return () => {
            window.clearTimeout(note);
            cancelAnimationFrame(frame);
            host.removeEventListener('pointermove', onMove);
            host.removeEventListener('pointerleave', onLeave);
            settle();
        };
    }, [d, width, height, strokeWidth]);

    return (
        <div
            ref={hostRef}
            className={cn('relative touch-pan-y', className)}
            style={{ aspectRatio: `${width} / ${height}` }}
        >
            <svg
                aria-hidden="true"
                viewBox={`0 0 ${width} ${height}`}
                className="app-mark absolute inset-0 size-full overflow-visible"
                data-motion="draw"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
            >
                {/* A cord, not a stripe: its shadow on the surface, its body, and the light along its upper edge */}
                <path
                    data-line
                    pathLength={1}
                    d={d}
                    stroke="hsl(var(--line-shadow, var(--foreground)) / 0.28)"
                    strokeWidth={strokeWidth}
                    transform={`translate(${strokeWidth * 0.12} ${strokeWidth * 0.34})`}
                />
                <path
                    data-line
                    pathLength={1}
                    d={d}
                    stroke="hsl(var(--line, var(--primary)))"
                    strokeWidth={strokeWidth}
                />
                <path
                    data-line
                    pathLength={1}
                    d={d}
                    stroke="hsl(0 0% 100% / 0.5)"
                    strokeWidth={strokeWidth * 0.16}
                    transform={`translate(${strokeWidth * -0.06} ${strokeWidth * -0.24})`}
                />
            </svg>
            {children}
        </div>
    );
}
