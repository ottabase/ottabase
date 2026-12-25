import { cx } from './utils';

export interface ChartSkeletonProps {
    /** Px. Default: fill the parent's height. */
    height?: number;
    className?: string;
}

/* The line runs through the frame while the data is on its way, as the app's spinner does. A still line under reduced
   motion. The keyframes travel with the component: the package brings no stylesheet. A window over the line moves, not
   its dashes, because dashes break up when the drawing is stretched to the plot. */
const MOTION = `
@keyframes otta-chart-run { 0% { clip-path: inset(-4px 100% -4px 0) } 50%, 60% { clip-path: inset(-4px 0 -4px 0) } 100% { clip-path: inset(-4px 0 -4px 100%) } }
@media (prefers-reduced-motion: no-preference) {
    .otta-chart-run { animation: otta-chart-run 2.4s cubic-bezier(0.65, 0, 0.35, 1) infinite }
}`;

/** The frame of a chart, with a line running through it: the plot, its axis and the room for its labels. Use it while data loads. */
export function ChartSkeleton({ height, className }: ChartSkeletonProps) {
    return (
        <div
            aria-hidden="true"
            data-slot="chart-skeleton"
            className={cx('flex h-full w-full flex-col gap-3', className)}
            style={height === undefined ? undefined : { height }}
        >
            <style>{MOTION}</style>
            <div className="relative min-h-0 flex-1">
                <div className="absolute inset-0 flex flex-col justify-between">
                    {[0, 1, 2, 3].map((i) => (
                        <div key={i} className={cx('h-px', i === 3 ? 'bg-chart-axis' : 'bg-chart-grid')} />
                    ))}
                </div>
                <svg
                    viewBox="0 0 100 40"
                    preserveAspectRatio="none"
                    className="otta-chart-run absolute inset-0 h-full w-full overflow-visible"
                >
                    <path
                        d="M0 31C8 31 9 22 17 23S28 30 35 26 45 10 53 12s9 13 17 11S84 5 100 8"
                        fill="none"
                        strokeWidth={2}
                        strokeLinecap="round"
                        vectorEffect="non-scaling-stroke"
                        className="stroke-chart-axis"
                    />
                </svg>
            </div>
            <div className="flex justify-between">
                {[0, 1, 2, 3, 4].map((i) => (
                    <div key={i} className="h-2 w-8 rounded-full bg-chart-grid" />
                ))}
            </div>
        </div>
    );
}
