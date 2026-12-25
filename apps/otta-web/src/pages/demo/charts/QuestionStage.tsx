import { currencyFormatter, formatNumber } from '@ottabase/charts';
import {
    BarChart,
    BarList,
    CalendarHeatmap,
    CategoryBar,
    Delta,
    DonutChart,
    FunnelChart,
    Heatmap,
    ProgressCircle,
    RadarChart,
    SankeyChart,
    ScatterChart,
    Sparkline,
    Tracker,
    TreemapChart,
    WaterfallChart,
} from '@ottabase/charts/react';
import {
    cn,
    GlideMarker,
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
    Stat,
    StatGroup,
    ToggleGroup,
    ToggleGroupItem,
    useGlide,
} from '@ottabase/ui';
import { useId, useMemo, useState, type ReactNode } from 'react';
import { Stage, StageControl } from '../Stage';
import { WEEKDAYS, type Sample } from './sample';

const USD = currencyFormatter('USD', true);
const HOURS = Array.from({ length: 12 }, (_, i) => String(i + 7));
const oclock = (h: string) => (Number(h) === 12 ? '12 pm' : Number(h) > 12 ? `${Number(h) - 12} pm` : `${h} am`);

interface Question {
    id: string;
    ask: string;
    chart: string;
    /** A second way to answer the same question, on the same rows. */
    ways?: string[];
    draw: (sample: Sample, way: string) => ReactNode;
    code: (way: string) => string;
}

const TRAITS = [
    { key: 'sourdough', label: 'Sourdough' },
    { key: 'rye', label: 'Rye' },
    { key: 'focaccia', label: 'Focaccia' },
];
const SOURCES = [
    { key: 'search', label: 'Search' },
    { key: 'social', label: 'Social' },
    { key: 'newsletter', label: 'Newsletter' },
];

const QUESTIONS: Question[] = [
    {
        id: 'compare',
        ask: 'How do a few things compare?',
        chart: 'BarChart',
        draw: (s) => (
            <BarChart
                data={s.products}
                index="product"
                series={[{ key: 'sold', label: 'Sold' }]}
                orientation="horizontal"
                showValues
                showYAxis={false}
                showGrid={false}
                height={300}
                title="Sold this week, by product"
            />
        ),
        code: () => `<BarChart
    data={products} // { product, sold }
    index="product"
    series={['sold']}
    orientation="horizontal"
    showValues
    showYAxis={false}
    showGrid={false}
/>`,
    },
    {
        id: 'rank',
        ask: 'What ranks highest?',
        chart: 'BarList',
        draw: (s) => <BarList labels={['Page', 'Visits']} showPercent valueFormatter={formatNumber} data={s.pages} />,
        code: () => `<BarList
    labels={['Page', 'Visits']}
    showPercent
    data={pages} // { name, value }
    renderName={(page) => <Link to={page.name}>{page.name}</Link>}
/>`,
    },
    {
        id: 'mix',
        ask: 'What is it made of?',
        chart: 'DonutChart',
        ways: ['Ring', 'Half', 'Bar'],
        draw: (s, way) =>
            way === 'Bar' ? (
                <CategoryBar data={s.paid} height={16} valueFormatter={formatNumber} title="Payments by method" />
            ) : (
                <DonutChart
                    data={s.paid}
                    variant={way === 'Half' ? 'half' : 'donut'}
                    size={way === 'Half' ? 300 : 240}
                    label="payments"
                    valueFormatter={formatNumber}
                    legendPosition={way === 'Half' ? 'bottom' : 'right'}
                    title="Payments by method"
                />
            ),
        code: (way) =>
            way === 'Bar'
                ? `<CategoryBar data={payments} height={16} />`
                : `<DonutChart
    data={payments} // { name, value }${way === 'Half' ? '\n    variant="half"' : ''}
    label="payments"${way === 'Half' ? '' : '\n    legendPosition="right"'}
/>`,
    },
    {
        id: 'parts',
        ask: 'And when it has many parts?',
        chart: 'TreemapChart',
        draw: (s) => (
            <TreemapChart
                data={s.shelf}
                category="sold"
                valueLabel="Sold"
                groupBy="shelf"
                height={360}
                valueFormatter={formatNumber}
                title="Sold this week, by shelf"
            />
        ),
        code: () => `<TreemapChart
    data={sold} // { shelf, name, sold }
    category="sold"
    groupBy="shelf"
/>`,
    },
    {
        id: 'relate',
        ask: 'Do two things move together?',
        chart: 'ScatterChart',
        draw: (s) => (
            <ScatterChart
                data={s.ovens}
                x="kg"
                y="minutes"
                groupBy="oven"
                xTitle="Dough, kg"
                yTitle="Minutes in the oven"
                height={360}
                title="Baking time by weight and oven"
            />
        ),
        code: () => `<ScatterChart
    data={batches} // { oven, kg, minutes }
    x="kg"
    y="minutes"
    groupBy="oven" // a colour and a shape for each
    xTitle="Dough, kg"
    yTitle="Minutes in the oven"
/>`,
    },
    {
        id: 'weigh',
        ask: 'Which of them matter most?',
        chart: 'ScatterChart, with size',
        draw: (s) => (
            <ScatterChart
                data={s.cafes}
                x="visits"
                y="spend"
                size="loaves"
                label="name"
                xTitle="Orders a month"
                yTitle="Spend"
                sizeTitle="Loaves"
                valueFormatter={USD}
                height={360}
                title="Cafés by orders, spend and loaves"
            />
        ),
        code: () => `<ScatterChart
    data={cafes}
    x="visits"
    y="spend"
    size="loaves" // the area of each bubble
    label="name"
    valueFormatter={currencyFormatter('USD', true)}
/>`,
    },
    {
        id: 'bridge',
        ask: 'How did we get from there to here?',
        chart: 'WaterfallChart',
        draw: (s) => (
            <WaterfallChart
                data={s.till}
                index="step"
                totalKey="total"
                totalLabel="At closing"
                valueFormatter={USD}
                height={340}
                title="The till, opening to closing"
            />
        ),
        code: () => `<WaterfallChart
    data={[
        { step: 'In the till', value: 4820, total: true },
        { step: 'Counter', value: 2640 },
        { step: 'Flour', value: -980 },
        // …
    ]}
    index="step"
    totalKey="total"
    totalLabel="At closing"
/>`,
    },
    {
        id: 'drop',
        ask: 'Where do people drop off?',
        chart: 'FunnelChart',
        ways: ['Steps', 'Flow'],
        draw: (s, way) =>
            way === 'Flow' ? (
                <FunnelChart
                    variant="flow"
                    data={s.funnel}
                    series={SOURCES}
                    height={240}
                    valueFormatter={formatNumber}
                    title="From menu to payment, by source"
                />
            ) : (
                <FunnelChart data={s.funnel} valueFormatter={formatNumber} title="From menu to payment" />
            ),
        code: (way) =>
            way === 'Flow'
                ? `<FunnelChart
    variant="flow"
    data={steps} // { name, breakdown: { search, social, newsletter } }
    series={['search', 'social', 'newsletter']}
/>`
                : `<FunnelChart data={steps} /> // { name, value }, in order`,
    },
    {
        id: 'flow',
        ask: 'Which way do they go?',
        chart: 'SankeyChart',
        draw: (s) => <SankeyChart data={s.paths} height={360} title="Paths through the site" />,
        code: () => `<SankeyChart
    data={{
        nodes: [{ name: 'Search' }, { name: 'Menu' }, { name: 'Ordered' }],
        links: [
            { source: 'Search', target: 'Menu', value: 3200 },
            { source: 'Menu', target: 'Ordered', value: 1900 },
        ],
    }}
/>`,
    },
    {
        id: 'score',
        ask: 'How does each one score?',
        chart: 'RadarChart',
        draw: (s) => (
            <RadarChart
                data={s.breads}
                index="trait"
                series={TRAITS}
                maxValue={100}
                height={360}
                title="Three breads, six traits"
            />
        ),
        code: () => `<RadarChart
    data={traits} // { trait, sourdough, rye, focaccia }
    index="trait"
    series={['sourdough', 'rye', 'focaccia']}
    maxValue={100}
/>`,
    },
    {
        id: 'when',
        ask: 'When is it busy?',
        chart: 'Heatmap',
        draw: (s) => (
            <Heatmap
                data={s.hours}
                x="hour"
                y="day"
                value="orders"
                xDomain={HOURS}
                yDomain={WEEKDAYS}
                xFormatter={oclock}
                valueLabel="Orders"
                cellHeight={40}
                showValues
                title="Orders by hour and weekday"
            />
        ),
        code: () => `<Heatmap
    data={orders} // { hour, day, orders }
    x="hour"
    y="day"
    value="orders"
    yDomain={['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']}
    cellHeight={40}
    showValues
/>`,
    },
    {
        id: 'year',
        ask: 'How did the year go?',
        chart: 'CalendarHeatmap',
        draw: (s) => <CalendarHeatmap data={s.baked} unit="batches" cellSize={12} title="Batches a day, past year" />,
        code: () => `<CalendarHeatmap data={batches} unit="batches" /> // { date, value }`,
    },
    {
        id: 'up',
        ask: 'Has it kept working?',
        chart: 'Tracker',
        draw: (s) => (
            <div className="flex flex-col gap-2">
                <Tracker data={s.oven90} height={56} title="The deck oven, last 90 days" />
                <div className="flex justify-between text-xs text-muted-foreground">
                    <span>90 days ago</span>
                    <span>Today</span>
                </div>
            </div>
        ),
        code: () => `<Tracker
    height={56}
    data={days.map((day) => ({
        color: day.tone, // 'success', 'warning', 'danger'
        tooltip: day.date,
        detail: day.note,
    }))}
/>`,
    },
    {
        id: 'full',
        ask: 'How full is it?',
        chart: 'ProgressCircle',
        ways: ['Ring', 'Gauge', 'Bar'],
        draw: (_, way) =>
            way === 'Bar' ? (
                <CategoryBar
                    data={[
                        { name: 'Flour', value: 18 },
                        { name: 'Butter', value: 11 },
                        { name: 'Fruit', value: 5 },
                    ]}
                    total={50}
                    height={16}
                    marker={{ value: 42, label: 'Order more at 42' }}
                    showPercent={false}
                    valueFormatter={(v) => `${v} kg`}
                    title="The cold room"
                />
            ) : (
                <div className="flex justify-center">
                    <ProgressCircle
                        value={34}
                        max={50}
                        size={way === 'Gauge' ? 280 : 200}
                        variant={way === 'Gauge' ? 'half' : 'full'}
                        title="The cold room"
                    >
                        <span className="text-4xl font-semibold tracking-[-0.03em]">34 kg</span>
                        <span className="mt-1 text-sm text-muted-foreground">of 50 in the cold room</span>
                    </ProgressCircle>
                </div>
            ),
        code: (way) =>
            way === 'Bar'
                ? `<CategoryBar
    data={[{ name: 'Flour', value: 18 }, { name: 'Butter', value: 11 }, { name: 'Fruit', value: 5 }]}
    total={50}
    marker={{ value: 42, label: 'Order more at 42' }}
/>`
                : `<ProgressCircle value={34} max={50}${way === 'Gauge' ? ' variant="half"' : ''}>
    34 kg
</ProgressCircle>`,
    },
    {
        id: 'word',
        ask: 'Is it better than last week?',
        chart: 'Sparkline and Delta',
        draw: (s) => (
            <StatGroup>
                <Stat
                    label="Takings"
                    value={USD(s.weeks.at(-1) ?? 0)}
                    foot={
                        <span className="flex w-full items-center gap-4">
                            <Delta current={s.weeks.at(-1) ?? 0} previous={s.weeks.at(-2) ?? 0} />
                            <Sparkline data={s.weeks} height={32} className="flex-1" />
                        </span>
                    }
                />
                <Stat
                    label="Unsold loaves"
                    value={14}
                    foot={
                        <span className="flex w-full items-center gap-4">
                            <Delta current={14} previous={19} invert />
                            <Sparkline
                                data={[31, 28, 30, 24, 26, 22, 24, 19, 21, 18, 19, 14]}
                                color={2}
                                height={32}
                                className="flex-1"
                            />
                        </span>
                    }
                />
                <Stat
                    label="Wholesale orders"
                    value={41}
                    foot={
                        <span className="flex w-full items-center gap-4">
                            <Delta current={41} previous={41} />
                            <Sparkline
                                type="bar"
                                data={[22, 26, 25, 31, 30, 34, 33, 38, 36, 40, 41, 41]}
                                color={6}
                                height={32}
                                className="flex-1"
                            />
                        </span>
                    }
                />
            </StatGroup>
        ),
        code: () => `<Stat
    label="Unsold loaves"
    value={14}
    foot={
        <>
            <Delta current={14} previous={19} invert /> {/* fewer is better */}
            <Sparkline data={weeks} className="flex-1" />
        </>
    }
/>`,
    },
];

/** Machado, Oliveira and Fernandes (2009), severity 1: what each kind of colour blindness leaves of a colour. */
const EYES = {
    Everyone: null,
    'Red-blind': '0.152 1.053 -0.205 0 0 0.115 0.786 0.099 0 0 -0.004 -0.048 1.052 0 0 0 0 0 1 0',
    'Green-blind': '0.367 0.861 -0.228 0 0 0.280 0.673 0.047 0 0 -0.012 0.043 0.969 0 0 0 0 0 1 0',
    'Blue-blind': '1.256 -0.077 -0.179 0 0 -0.078 0.931 0.148 0 0 0.005 0.691 0.304 0 0 0 0 0 1 0',
    'No colour': '0.213 0.715 0.072 0 0 0.213 0.715 0.072 0 0 0.213 0.715 0.072 0 0 0 0 0 1 0',
} as const;
type Eyes = keyof typeof EYES;

/** Start from the question: each one is answered by the chart made for it, on the bakery's own numbers. */
export function QuestionStage({ sample }: { sample: Sample }) {
    const [id, setId] = useState(QUESTIONS[0]?.id ?? '');
    const [ways, setWays] = useState<Record<string, string>>({});
    const [eyes, setEyes] = useState<Eyes>('Everyone');
    const glide = useGlide<HTMLDivElement>();
    const filter = useId();
    const question = QUESTIONS.find((q) => q.id === id) ?? (QUESTIONS[0] as Question);
    const way = ways[question.id] ?? question.ways?.[0] ?? '';
    const drawing = useMemo(() => question.draw(sample, way), [question, sample, way]);
    const matrix = EYES[eyes];

    return (
        <Stage
            title="Start from the question"
            description="Pick what you want to know. Then look at the answer through other eyes."
            bleed
            code={question.code(way)}
            controls={
                <>
                    {question.ways && (
                        <ToggleGroup
                            type="single"
                            value={way}
                            onValueChange={(value) => value && setWays((all) => ({ ...all, [question.id]: value }))}
                            aria-label="Shape"
                        >
                            {question.ways.map((name) => (
                                <ToggleGroupItem key={name} value={name}>
                                    {name}
                                </ToggleGroupItem>
                            ))}
                        </ToggleGroup>
                    )}
                    <StageControl label="Seen by" htmlFor={`${filter}-eyes`}>
                        <Select value={eyes} onValueChange={(value) => setEyes(value as Eyes)}>
                            <SelectTrigger id={`${filter}-eyes`} className="w-36">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {(Object.keys(EYES) as Eyes[]).map((name) => (
                                    <SelectItem key={name} value={name}>
                                        {name}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </StageControl>
                    <span className="ml-auto font-mono text-[0.8125rem] text-muted-foreground max-sm:hidden">
                        {question.chart}
                    </span>
                </>
            }
        >
            <svg aria-hidden="true" className="absolute size-0">
                <filter id={filter} colorInterpolationFilters="linearRGB">
                    <feColorMatrix type="matrix" values={matrix ?? '1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 1 0'} />
                </filter>
            </svg>
            <div className="grid lg:grid-cols-[17.5rem_minmax(0,1fr)]">
                <div
                    ref={glide}
                    role="group"
                    aria-label="Questions"
                    className="relative isolate flex flex-col border-r p-3 max-lg:hidden"
                >
                    <GlideMarker variant="pill" />
                    {QUESTIONS.map((q) => (
                        <button
                            key={q.id}
                            type="button"
                            aria-pressed={q.id === question.id}
                            data-glide-item=""
                            data-glide-active={q.id === question.id}
                            onClick={() => setId(q.id)}
                            className={cn(
                                'flex h-8 items-center rounded-md px-2.5 text-left text-sm transition-colors duration-fast ease-theme',
                                q.id === question.id
                                    ? 'font-medium text-accent-foreground'
                                    : 'text-muted-foreground hover:text-foreground',
                            )}
                        >
                            {q.ask}
                        </button>
                    ))}
                </div>
                <div className="border-b p-4 lg:hidden">
                    <Select value={question.id} onValueChange={setId}>
                        <SelectTrigger aria-label="Question">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            {QUESTIONS.map((q) => (
                                <SelectItem key={q.id} value={q.id}>
                                    {q.ask}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>
                <div
                    className="flex min-h-[24rem] min-w-0 flex-col justify-center bg-card p-5 sm:p-8 lg:min-h-[32rem]"
                    style={matrix ? { filter: `url(#${CSS.escape(filter)})` } : undefined}
                >
                    {/* Keyed, so each answer draws itself */}
                    <div key={`${question.id}-${way}`}>{drawing}</div>
                </div>
            </div>
        </Stage>
    );
}
