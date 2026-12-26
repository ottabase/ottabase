import { formatCompact } from '@ottabase/charts';
import { BarChart, LineChart, ScatterChart, Tracker, TreemapChart, WaterfallChart } from '@ottabase/charts/react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Stage } from '../Stage';
import { Pick } from './Pick';
import { checks, files, ledger, minuteLabel, minutes, requests } from './sample';

const P95 = [
    { key: 'p95', label: '95th', color: 'warning' },
    { key: 'p50', label: 'Median' },
];
const MS = (v: number) => `${formatCompact(v)} ms`;
const KB = (v: number) => `${formatCompact(v)} KB`;
const MB = (v: number) => (v >= 1000 ? `${formatCompact(v / 1000)} GB` : `${formatCompact(v)} MB`);
const ROWS = { '5000': '5,000', '10000': '10,000', '50000': '50,000', '100000': '100,000' } as const;
const BIG = {
    line: 'Line',
    bar: 'Bars',
    scatter: 'Points',
    treemap: 'Tiles',
    waterfall: 'Waterfall',
    tracker: 'Status',
} as const;

/** One chart with thousands of rows in it, and its knobs. The Charts page and the front of the demos both show it. */
export function useBigChart() {
    const [form, setForm] = useState<keyof typeof BIG>('line');
    const [size, setSize] = useState<keyof typeof ROWS>('5000');
    const [ms, setMs] = useState<number | null>(null);
    // The first drawing waits for the rest of the page, so its time is not the chart's
    const [picked, setPicked] = useState(false);
    const pick =
        <T,>(set: (value: T) => void) =>
        (value: T) => {
            setPicked(true);
            set(value);
        };
    const n = Number(size);
    const drawing = useMemo(() => {
        switch (form) {
            case 'line':
                return (
                    <LineChart
                        data={minutes(n)}
                        index="t"
                        series={P95}
                        indexFormatter={minuteLabel}
                        valueFormatter={MS}
                        height={320}
                        title="Response time"
                    />
                );
            case 'bar':
                return (
                    <BarChart
                        data={minutes(n)}
                        index="t"
                        series={[P95[0] ?? 'p95']}
                        indexFormatter={minuteLabel}
                        valueFormatter={MS}
                        height={320}
                        title="Response time"
                    />
                );
            case 'scatter':
                return (
                    <ScatterChart
                        data={requests(n)}
                        x="kb"
                        y="ms"
                        groupBy="region"
                        xFormatter={KB}
                        valueFormatter={MS}
                        xTitle="Payload"
                        yTitle="Response time"
                        height={320}
                        title="Response time by payload"
                    />
                );
            case 'treemap':
                return (
                    <TreemapChart
                        data={files(n)}
                        category="mb"
                        groupBy="tenant"
                        valueFormatter={MB}
                        height={320}
                        title="Files by tenant"
                    />
                );
            case 'waterfall':
                return (
                    <WaterfallChart data={ledger(n)} index="entry" category="amount" height={320} title="The ledger" />
                );
            case 'tracker':
                return <Tracker data={checks(n)} height={64} title="Checks, one a minute" />;
        }
    }, [form, n]);

    return {
        title: `${ROWS[size]} rows`,
        /** Nobody has changed anything yet. */
        untouched: !picked,
        code: BIG_CODE[form],
        chart: (
            <Timed key={`${form}-${size}`} onDrawn={picked ? setMs : undefined}>
                {drawing}
            </Timed>
        ),
        controls: (
            <>
                <Pick label="Draw as" value={form} onChange={pick(setForm)} options={BIG} />
                <Pick label="Rows" value={size} onChange={pick(setSize)} options={ROWS} />
                {ms !== null && (
                    <span className="ml-auto text-sm tabular-nums text-muted-foreground">
                        Drawn in <span className="font-medium text-foreground">{ms} ms</span>
                    </span>
                )}
            </>
        ),
    };
}

/** Says how long its child took: from the start of the render to the last thing it put on the page. */
function Timed({ onDrawn, children }: { onDrawn?: (ms: number) => void; children: ReactNode }) {
    const [started] = useState(() => performance.now());
    const box = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (!onDrawn) return;
        let last = performance.now();
        let timer = 0;
        const observer = new MutationObserver(() => {
            last = performance.now();
            settle();
        });
        const settle = () => {
            window.clearTimeout(timer);
            timer = window.setTimeout(() => {
                observer.disconnect();
                onDrawn(Math.max(1, Math.round(last - started)));
            }, 300);
        };
        if (box.current) observer.observe(box.current, { childList: true, attributes: true, subtree: true });
        settle();
        return () => {
            window.clearTimeout(timer);
            observer.disconnect();
        };
    }, [started, onDrawn]);
    return (
        // The strip of checks is a fifth as tall as the rest: the page stays where it is
        <div ref={box} className="flex min-h-80 w-full flex-col justify-center">
            {children}
        </div>
    );
}

/** A chart is a few hundred pixels wide. This is what it does with a hundred rows for each of them. */
export function BigStage() {
    const { title, code, chart, controls } = useBigChart();
    return (
        <Stage
            title={title}
            description="It draws the rows that hold each pixel's first, last, highest and lowest value, so every spike stays. Nothing is averaged, and hover still reads every row."
            className="bg-card"
            code={code}
            controls={controls}
        >
            {chart}
        </Stage>
    );
}

const BIG_CODE: Record<keyof typeof BIG, string> = {
    line: `// Nothing to turn on: past four rows a pixel, every chart samples itself.
<LineChart data={everyMinute} index="t" series={['p95', 'p50']} />`,
    bar: `<BarChart data={everyMinute} index="t" series={['p95']} />`,
    scatter: `<ScatterChart data={requests} x="kb" y="ms" groupBy="region" />`,
    treemap: `// The largest 150 keep a tile, the rest fold into "Other" and keep their sum.
<TreemapChart data={files} category="mb" groupBy="tenant" />`,
    waterfall: `// Runs of changes are added up into one bar each, which is exact for a running total.
<WaterfallChart data={ledger} index="entry" category="amount" />`,
    tracker: `// A bar that stands for many checks takes the worst of them.
<Tracker data={checks} height={64} />`,
};
