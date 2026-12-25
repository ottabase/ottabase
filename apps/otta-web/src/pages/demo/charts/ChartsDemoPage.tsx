import { dateFormatter, formatCompact, formatNumber, toCsv, type Curve, type StackMode } from '@ottabase/charts';
import {
    AreaChart,
    BarChart,
    copyText,
    downloadText,
    exportChart,
    LineChart,
    ScatterChart,
    Tracker,
    TreemapChart,
    WaterfallChart,
    type RangeSelectPayload,
} from '@ottabase/charts/react';
import {
    Button,
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
    RollingNumber,
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
    Switch,
    ToggleGroup,
    ToggleGroupItem,
} from '@ottabase/ui';
import { Check, Download } from 'lucide-react';
import { Profiler, useMemo, useRef, useState } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage, StageControl } from '../Stage';
import { QuestionStage } from './QuestionStage';
import {
    checks,
    files,
    ledger,
    longDay,
    makeSample,
    minuteLabel,
    minutes,
    requests,
    shaped,
    SHAPES,
    type Sample,
    type Shape,
} from './sample';

const DAY = dateFormatter('day');
// Module constants, not literals in the JSX: a new array each render makes a chart work its layout out again.
const ORDERS = [
    { key: 'shop', label: 'In the shop' },
    { key: 'online', label: 'Online' },
];

/** Choices of a few, in a stage's dock. */
function Pick<T extends string>({
    label,
    value,
    onChange,
    options,
}: {
    label: string;
    value: T;
    onChange: (value: T) => void;
    options: Record<T, string>;
}) {
    return (
        <ToggleGroup type="single" value={value} onValueChange={(v) => v && onChange(v as T)} aria-label={label}>
            {(Object.entries(options) as [T, string][]).map(([key, text]) => (
                <ToggleGroupItem key={key} value={key}>
                    {text}
                </ToggleGroupItem>
            ))}
        </ToggleGroup>
    );
}

const FORMS = { line: 'Line', area: 'Area', bar: 'Bars' } as const;
const STACKS = { none: 'Side by side', stacked: 'Stacked', percent: 'Share' } as const;
const CURVES = { linear: 'Straight', monotone: 'Smooth', step: 'Steps' } as const;

/** One chart to play with: the figure over it is whatever the crosshair is on, or the days dragged across. */
function PlayStage({ sample }: { sample: Sample }) {
    const [form, setForm] = useState<keyof typeof FORMS>('line');
    const [stack, setStack] = useState<StackMode>('stacked');
    const [curve, setCurve] = useState<Curve>('monotone');
    const [notes, setNotes] = useState(false);
    const [reading, setReading] = useState<number | null>(null);
    const [range, setRange] = useState<RangeSelectPayload | null>(null);
    const [copied, setCopied] = useState(false);
    const chart = useRef<HTMLDivElement>(null);

    const rows = sample.orders;
    const sum = (from: number, to: number) =>
        rows.slice(from, to + 1).reduce((total, row) => total + row.shop + row.online, 0);
    const [from, to] = reading !== null ? [reading, reading] : range ? [range.start, range.end] : [0, rows.length - 1];
    const when =
        reading !== null
            ? longDay(rows[reading]?.day ?? '')
            : range
              ? `${DAY(rows[from]?.day ?? '')} to ${DAY(rows[to]?.day ?? '')}`
              : 'Last 60 days';

    const Chart = form === 'line' ? LineChart : form === 'area' ? AreaChart : BarChart;
    const stacked = form === 'line' ? 'none' : stack;
    const code = [
        `<${form === 'line' ? 'LineChart' : form === 'area' ? 'AreaChart' : 'BarChart'}`,
        '    data={orders} // { day, shop, online }',
        '    index="day"',
        "    series={[{ key: 'shop', label: 'In the shop' }, { key: 'online', label: 'Online' }]}",
        "    indexFormatter={dateFormatter('day')}",
        ...(stacked !== 'none' ? [`    stack="${stacked}"`] : []),
        ...(form !== 'bar' && curve !== 'linear' ? [`    curve="${curve}"`] : []),
        ...(notes
            ? [
                  "    annotations={[{ index: '2026-12-03', label: 'New oven' }]}",
                  "    referenceAreas={[{ from: '2026-11-07', to: '2026-11-08', label: 'Market' }]}",
                  ...(stacked === 'percent' ? [] : ["    referenceLines={[{ value: 150, label: 'Break-even 150' }]}"]),
              ]
            : []),
        '    onActiveChange={(row) => setReading(row)}',
        '    onRangeSelect={({ rows }) => setPicked(rows)}',
        '/>',
    ].join('\n');

    const csv = () => toCsv(rows, [{ key: 'day', label: 'Day' }, ...ORDERS]);
    const save = (format: 'png' | 'svg') =>
        chart.current && void exportChart(chart.current, { format, filename: 'orders', title: 'Orders a day' });

    return (
        <Stage
            title="Run along the line"
            description="Point at a day, drag across a few, or focus the chart and use the arrow keys. Press a name to put its line away. Sample data, from a bakery that does not exist."
            bleed
            code={code}
            controls={
                <>
                    <Pick label="Draw as" value={form} onChange={setForm} options={FORMS} />
                    {form !== 'line' && <Pick label="Stack" value={stack} onChange={setStack} options={STACKS} />}
                    {form !== 'bar' && <Pick label="Curve" value={curve} onChange={setCurve} options={CURVES} />}
                    <StageControl label="Notes" htmlFor="charts-notes">
                        <Switch id="charts-notes" checked={notes} onCheckedChange={setNotes} />
                    </StageControl>
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="outline" size="sm" className="ml-auto">
                                {copied ? (
                                    <Check className="draw-in text-success" />
                                ) : (
                                    <Download className="draw-line" />
                                )}
                                {copied ? 'Copied' : 'Export'}
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                            <DropdownMenuItem onSelect={() => save('png')}>Picture, PNG</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => save('svg')}>Drawing, SVG</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => downloadText(csv(), 'orders.csv')}>
                                Rows, CSV
                            </DropdownMenuItem>
                            <DropdownMenuItem
                                onSelect={async () => {
                                    if (!(await copyText(csv()))) return;
                                    setCopied(true);
                                    window.setTimeout(() => setCopied(false), 1500);
                                }}
                            >
                                Copy the rows
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </>
            }
        >
            <div className="flex flex-col gap-6 bg-card p-5 sm:p-8">
                <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-3">
                    <div className="flex flex-col gap-1">
                        <span className="text-sm text-muted-foreground">{when}</span>
                        <span className="font-heading text-5xl font-semibold leading-none tracking-[-0.045em] sm:text-6xl">
                            <RollingNumber value={formatNumber(sum(from, to))} />
                            <span className="ml-2 text-lg font-medium tracking-[-0.02em] text-muted-foreground">
                                orders
                            </span>
                        </span>
                    </div>
                    {range && (
                        <Button variant="ghost" size="sm" onClick={() => setRange(null)}>
                            Back to 60 days
                        </Button>
                    )}
                </div>
                <div ref={chart}>
                    <Chart
                        key={form}
                        data={rows}
                        index="day"
                        series={ORDERS}
                        indexFormatter={DAY}
                        stack={stacked}
                        curve={curve}
                        height={340}
                        title="Orders a day"
                        range={range ? [range.start, range.end] : null}
                        onRangeSelect={setRange}
                        onActiveChange={(row) => setReading(row?.index ?? null)}
                        annotations={notes ? [{ index: sample.oven, label: 'New oven' }] : undefined}
                        referenceAreas={
                            notes ? [{ from: sample.saturday, to: sample.saturday + 1, label: 'Market' }] : undefined
                        }
                        referenceLines={
                            notes && stacked !== 'percent' ? [{ value: 150, label: 'Break-even 150' }] : undefined
                        }
                    />
                </div>
            </div>
        </Stage>
    );
}

const TWO = [
    { key: 'orders', label: 'Orders' },
    { key: 'returns', label: 'Sent back' },
];

/** The same chart on the shapes data really arrives in. */
function ShapeStage() {
    const [shape, setShape] = useState<Shape>('gaps');
    const [form, setForm] = useState<'line' | 'bar'>('line');
    const [loading, setLoading] = useState(false);
    const rows = useMemo(() => shaped(shape), [shape]);
    const Chart = form === 'line' ? LineChart : BarChart;
    const across = shape === 'names' && form === 'bar';
    return (
        <Stage
            title="Whatever the data does"
            description="A gap is a gap and a zero is a zero. Nothing here is a special case you have to write."
            className="bg-card"
            code={[
                `<${form === 'line' ? 'LineChart' : 'BarChart'}`,
                '    data={days}',
                '    index="day"',
                "    series={['orders', 'returns']}",
                ...(across ? ['    orientation="horizontal"'] : []),
                ...(loading ? ['    loading'] : []),
                '    emptyText="No orders yet. The first one will show up here."',
                '/>',
            ].join('\n')}
            controls={
                <>
                    <StageControl label="The data is" htmlFor="charts-shape">
                        <Select value={shape} onValueChange={(value) => setShape(value as Shape)}>
                            <SelectTrigger id="charts-shape" className="w-48">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {(Object.entries(SHAPES) as [Shape, string][]).map(([key, text]) => (
                                    <SelectItem key={key} value={key}>
                                        {text}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </StageControl>
                    <Pick label="Draw as" value={form} onChange={setForm} options={{ line: 'Line', bar: 'Bars' }} />
                    <StageControl label="Still loading" htmlFor="charts-loading">
                        <Switch id="charts-loading" checked={loading} onCheckedChange={setLoading} />
                    </StageControl>
                </>
            }
        >
            <Chart
                key={`${shape}-${form}`}
                data={rows}
                index="day"
                series={TWO}
                orientation={across ? 'horizontal' : 'vertical'}
                indexFormatter={shape === 'names' ? undefined : DAY}
                loading={loading}
                height={300}
                emptyText="No orders yet. The first one will show up here."
                title={`Orders and returns: ${SHAPES[shape].toLowerCase()}`}
            />
        </Stage>
    );
}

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

/** A chart is a few hundred pixels wide. This is what it does with a hundred rows for each of them. */
function BigStage() {
    const [form, setForm] = useState<keyof typeof BIG>('line');
    const [size, setSize] = useState<keyof typeof ROWS>('5000');
    const [ms, setMs] = useState<number | null>(null);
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

    // React's own time for the render (the geometry is worked out while rendering), summed until the chart settles.
    // A production build does not collect it, so there the line is simply not shown.
    const timing = useRef({ key: '', total: 0, timer: 0 });
    const key = `${form}-${size}`;
    const onRender = (_id: string, _phase: string, actual: number) => {
        const t = timing.current;
        if (t.key !== key) timing.current = { key, total: 0, timer: 0 };
        const now = timing.current;
        if (now.timer === -1) return;
        now.total += actual;
        window.clearTimeout(now.timer);
        now.timer = window.setTimeout(() => {
            now.timer = -1;
            setMs(now.total > 0 ? Math.max(1, Math.round(now.total)) : null);
        }, 300);
    };

    return (
        <Stage
            title={`${ROWS[size]} rows`}
            description="It draws the rows that hold each pixel's first, last, highest and lowest value, so every spike stays. Nothing is averaged, and hover still reads every row."
            className="bg-card"
            code={BIG_CODE[form]}
            controls={
                <>
                    <Pick label="Draw as" value={form} onChange={setForm} options={BIG} />
                    <Pick label="Rows" value={size} onChange={setSize} options={ROWS} />
                    {ms !== null && (
                        <span className="ml-auto text-sm tabular-nums text-muted-foreground">
                            Drawn in <span className="font-medium text-foreground">{ms} ms</span>
                        </span>
                    )}
                </>
            }
        >
            <div className="w-full">
                <Profiler key={key} id="big" onRender={onRender}>
                    {drawing}
                </Profiler>
            </div>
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

export function ChartsDemoPage() {
    const sample = useMemo(makeSample, []);
    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="Nineteen ways to draw your rows, in your colours, by pointer, touch or keyboard. No chart library underneath." />
            <PlayStage sample={sample} />
            <QuestionStage sample={sample} />
            <ShapeStage />
            <BigStage />
            <Facts
                items={[
                    {
                        title: 'Names before keys',
                        text: 'A line carries its name at its end. When the ends are too close to tell apart, the names move to a row of keys.',
                    },
                    {
                        title: 'Colour never works alone',
                        text: 'Lines have names, points have shapes, statuses have words. Slots are given out in order and never used twice.',
                    },
                    {
                        title: 'Every chart is also a table',
                        text: 'A screen reader gets the same numbers as rows. The arrow keys read them one at a time, out loud.',
                    },
                    {
                        title: 'Your theme, no props',
                        text: 'Eight chart colours, a grid, an axis and a label colour come from the brand kit, light and dark.',
                    },
                    {
                        title: 'Draws without a browser',
                        text: 'The geometry is plain functions with no DOM: use them in a Worker, an email image or React Native.',
                    },
                    {
                        title: 'Quiet days stay on the chart',
                        text: 'fillTimeSeries puts back the days a query left out, pivot turns long rows wide, groupOther folds the tail.',
                    },
                ]}
            />
        </div>
    );
}
