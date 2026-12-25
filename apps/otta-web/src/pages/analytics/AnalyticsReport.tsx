import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { useApiQuery } from '@ottabase/ottaorm/client';
import { dateFormatter, formatNumber, toCsv } from '@ottabase/charts';
import { BarList, downloadText, LineChart } from '@ottabase/charts/react';
import {
    Button,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    RollingNumber,
    SearchField,
    Skeleton,
    SkeletonRows,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
    ToggleGroup,
    ToggleGroupItem,
} from '@ottabase/ui';
import { CodeBlock } from '@ottabase/ui-code-highlight';
import { ChartLine, Download, RefreshCw, Search, Table2, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { AnalyticsSetup } from './AnalyticsSetup';
import {
    beforeName,
    countryName,
    drawnDays,
    isFilterable,
    periodName,
    queryDays,
    readTrend,
    rowValue,
    verdict,
    type AnalyticsRow,
} from './trend';

export interface AnalyticsResponse {
    data: AnalyticsRow[];
    meta: {
        groupBy: string;
        days: number;
        shortCode?: string | null;
        referralCode?: string | null;
        event?: string | null;
    };
}

/** One thing the site counts, and the words for it. */
export interface AnalyticsSource {
    /** Query key, and the file name of a download. */
    key: string;
    endpoint: string;
    /** The groupBy that names what was counted, and the parameter that keeps to one of them. */
    groupBy: string;
    filterParam: string;
    /** "event", "click": what one of them is. */
    unit: [one: string, many: string];
    /** Plural, starts a sentence: "Clicks on /summer". */
    subject: (filter: string | null) => string;
    namesTitle: string;
    nameColumn: string;
    findLabel: string;
    renderName: (name: string) => ReactNode;
    /** What to do for the first one to appear. */
    first: { text: string; code?: string; action?: ReactNode };
    /** The page where the things being counted are managed. */
    manage?: ReactNode;
}

const PERIODS = [1, 7, 14, 30, 90];
const DAY = dateFormatter('day');
const LONG_DAY = new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
});
const keep = <T,>(previous: T | undefined) => previous;

function useCounts(source: AnalyticsSource, groupBy: string, days: number, filter: string | null) {
    const params = new URLSearchParams({ days: String(days), groupBy });
    if (filter) params.set(source.filterParam, filter);
    return useApiQuery<AnalyticsResponse>({
        entity: 'analytics',
        queryKey: [source.key, filter ?? '', String(days), groupBy],
        endpoint: `${source.endpoint}?${params.toString()}`,
        queryOptions: { placeholderData: keep, meta: { errorPresentation: 'local' } },
    });
}

/** One question answered top to bottom: how is it going, on which days, and what is behind it. */
export function AnalyticsReport({ source }: { source: AnalyticsSource }) {
    const [period, setPeriod] = useState(7);
    const [filter, setFilter] = useState<string | null>(null);
    const [asTable, setAsTable] = useState(false);

    const days = useCounts(source, 'day', queryDays(period), filter);
    const countries = useCounts(source, 'country', period, filter);
    // Not narrowed by the filter: it is the list the filter is chosen from.
    const names = useCounts(source, source.groupBy, period, null);
    const queries = [days, countries, names];

    const refresh = () => queries.forEach((query) => void query.refetch());
    const fetching = queries.some((query) => query.isFetching);
    const error = queries.find((query) => query.error)?.error ?? null;

    if (error?.code === 'ANALYTICS_NOT_CONFIGURED') return <AnalyticsSetup onRetry={refresh} checking={fetching} />;

    const rows = countries.data?.data;
    const total = rows?.reduce((sum, row) => sum + rowValue(row), 0);
    const trend = days.data && readTrend(days.data.data, period);
    const answer = trend && verdict({ subject: source.subject(filter), unit: source.unit }, period, trend);
    const many = source.unit[1];
    const nothing = !error && !fetching && total === 0;

    const download = () => {
        if (!trend) return;
        const label = `${many[0]?.toUpperCase()}${many.slice(1)}`;
        downloadText(
            toCsv(
                trend.days.map((row) => ({ day: row.day, value: row.now })),
                [
                    { key: 'day', label: 'Day' },
                    { key: 'value', label },
                ],
            ),
            `${[source.key, filter, 'by-day'].filter(Boolean).join('-')}.csv`,
        );
    };

    return (
        <div className="flex flex-col gap-10" aria-busy={fetching || undefined}>
            <div className="flex flex-col gap-6">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <span id="analytics-period">Last</span>
                        <ToggleGroup
                            type="single"
                            size="sm"
                            value={String(period)}
                            onValueChange={(value) => value && setPeriod(Number(value))}
                            aria-label="Days to look at"
                        >
                            {PERIODS.map((value) => (
                                <ToggleGroupItem
                                    key={value}
                                    value={String(value)}
                                    aria-label={value === 1 ? '1 day' : `${value} days`}
                                    className="min-w-9 tabular-nums"
                                >
                                    {value}
                                </ToggleGroupItem>
                            ))}
                        </ToggleGroup>
                        <span>{period === 1 ? 'day' : 'days'}</span>
                    </div>
                    {filter && (
                        <Button
                            variant="secondary"
                            size="sm"
                            aria-label={`Only ${filter}. Show everything again`}
                            onClick={() => setFilter(null)}
                        >
                            <span className="max-w-48 truncate font-mono text-[0.8125rem]">{filter}</span>
                            <X />
                        </Button>
                    )}
                    <Button
                        variant="ghost"
                        size="icon-sm"
                        className="ml-auto"
                        aria-label="Refresh"
                        loading={fetching}
                        onClick={refresh}
                    >
                        <RefreshCw className="draw-line" />
                    </Button>
                </div>

                {error ? (
                    <ApiErrorDisplay what="The counts" error={error} onRetry={refresh} />
                ) : nothing ? null : (
                    <div className="flex min-h-[4.75rem] flex-col gap-2">
                        {answer ? (
                            <>
                                <h2 className="max-w-[26ch] text-balance font-heading text-[1.75rem] font-semibold leading-[1.15] tracking-[-0.035em] sm:max-w-none sm:text-[2rem]">
                                    {answer.text}
                                </h2>
                                <p className="max-w-[72ch] text-pretty text-[0.9375rem] leading-relaxed text-muted-foreground">
                                    <span className="font-medium text-foreground">
                                        <RollingNumber value={answer.total} />
                                    </span>{' '}
                                    {answer.basis}
                                </p>
                            </>
                        ) : (
                            <>
                                <Skeleton className="h-9 w-full max-w-md" />
                                <Skeleton className="mt-1 h-4 w-full max-w-sm" />
                            </>
                        )}
                    </div>
                )}

                {!error && !nothing && (
                    <div className="flex flex-col gap-3">
                        {asTable && trend ? (
                            <DayTable trend={trend} many={many} />
                        ) : (
                            <LineChart
                                data={(trend?.days ?? []).map((row) => ({ ...row }))}
                                index="day"
                                series={[
                                    {
                                        key: 'now',
                                        label: `Last ${drawnDays(period)} days`,
                                    },
                                    ...(trend?.days.some((row) => row.before !== null)
                                        ? [
                                              {
                                                  key: 'before',
                                                  label: capital(beforeName(drawnDays(period)).replace(/^the /, '')),
                                                  color: 'neutral',
                                              },
                                          ]
                                        : []),
                                ]}
                                indexFormatter={DAY}
                                valueFormatter={formatNumber}
                                curve="linear"
                                height={280}
                                loading={!trend}
                                title={`${source.subject(filter)} a day`}
                            />
                        )}
                        <div className="flex flex-wrap items-center gap-1 text-sm text-subtle-foreground">
                            <span className="mr-auto max-sm:w-full">
                                Whole days, in UTC.{trend && ` Today so far: ${formatNumber(trend.today)}.`}
                            </span>
                            <Button
                                variant="ghost"
                                size="sm"
                                className="max-sm:-ml-3"
                                disabled={!trend}
                                onClick={() => setAsTable(!asTable)}
                            >
                                {asTable ? <ChartLine className="draw-line" /> : <Table2 className="draw-line" />}
                                {asTable ? 'Show as a chart' : 'Show as a table'}
                            </Button>
                            <Button variant="ghost" size="sm" disabled={!trend} onClick={download}>
                                <Download className="draw-line" />
                                Export CSV
                            </Button>
                        </div>
                    </div>
                )}

                {nothing && (
                    <Nothing
                        source={source}
                        period={period}
                        filter={filter}
                        onLonger={() => setPeriod(90)}
                        onClear={() => setFilter(null)}
                    />
                )}
            </div>

            {!error && !(nothing && !filter) && (
                <div className="grid gap-x-12 gap-y-10 border-t pt-8 lg:grid-cols-2">
                    <Names
                        source={source}
                        rows={names.data?.data}
                        filter={filter}
                        onFilter={(name) => setFilter(name === filter ? null : name)}
                    />
                    <section aria-labelledby="analytics-countries" className="flex min-w-0 flex-col gap-4">
                        <ListHead id="analytics-countries" title="Where from" />
                        <Ranking
                            rows={rows?.map((row) => ({
                                name: countryName(row.dimension),
                                value: rowValue(row),
                            }))}
                            labels={['Country', capital(many)]}
                            emptyText="Nothing counted in this period."
                            loadingLabel="Loading countries"
                        />
                    </section>
                </div>
            )}
        </div>
    );
}

const capital = (text: string) => `${text[0]?.toUpperCase()}${text.slice(1)}`;

function ListHead({ id, title, children }: { id: string; title: string; children?: ReactNode }) {
    return (
        <div className="flex min-h-9 flex-wrap items-center justify-between gap-3">
            <h2 id={id} className="text-lg font-semibold leading-snug tracking-[-0.025em]">
                {title}
            </h2>
            {children}
        </div>
    );
}

const SHORT = 8;

function Ranking({
    rows,
    labels,
    emptyText,
    loadingLabel,
    selected,
    onSelect,
    renderName,
}: {
    rows?: { name: string; value: number }[];
    labels: [string, string];
    emptyText: ReactNode;
    loadingLabel: string;
    selected?: string | null;
    onSelect?: (name: string) => void;
    renderName?: (name: string) => ReactNode;
}) {
    const [all, setAll] = useState(false);
    if (!rows) return <SkeletonRows label={loadingLabel} rows={6} lines={1} />;
    return (
        <div className="flex flex-col items-start gap-2">
            <BarList
                className="w-full"
                data={rows}
                labels={labels}
                valueFormatter={formatNumber}
                showPercent
                maxValue={rows.reduce((sum, row) => sum + row.value, 0) || undefined}
                limit={all ? undefined : SHORT}
                emptyText={emptyText}
                selected={selected}
                onSelect={onSelect && ((row) => onSelect(row.name))}
                renderName={renderName && ((row) => renderName(row.name))}
            />
            {rows.length > SHORT && (
                <Button variant="ghost" size="sm" className="-ml-3" onClick={() => setAll(!all)}>
                    {all ? `Show the top ${SHORT}` : `Show all ${rows.length}`}
                </Button>
            )}
        </div>
    );
}

/** What was counted, most first. Pressing one narrows the whole page to it; typing finds one, listed or not. */
function Names({
    source,
    rows,
    filter,
    onFilter,
}: {
    source: AnalyticsSource;
    rows?: AnalyticsRow[];
    filter: string | null;
    onFilter: (name: string) => void;
}) {
    const [find, setFind] = useState('');
    const wanted = find.trim().replace(/^\//, '');
    const named = rows?.map((row) => ({ name: row.dimension || 'Unnamed', value: rowValue(row) }));
    const found = named?.filter((row) => row.name.toLowerCase().includes(wanted.toLowerCase()));
    const listed = named?.some((row) => row.name === wanted);

    const choose = (name: string) => {
        setFind('');
        if (isFilterable(name)) onFilter(name);
    };

    return (
        <section aria-labelledby="analytics-names" className="flex min-w-0 flex-col gap-4">
            <ListHead id="analytics-names" title={source.namesTitle}>
                <form
                    className="w-full sm:w-72"
                    onSubmit={(event) => {
                        event.preventDefault();
                        if (wanted) choose(found?.length === 1 && found[0] ? found[0].name : wanted);
                    }}
                >
                    <SearchField label={source.findLabel} value={find} onChange={setFind} />
                </form>
            </ListHead>
            {wanted && !listed && named && found?.length === 0 ? (
                isFilterable(wanted) ? (
                    <Button variant="outline" className="self-start" onClick={() => choose(wanted)}>
                        <Search className="draw-line" />
                        <span className="min-w-0 truncate">Look up {wanted}</span>
                    </Button>
                ) : (
                    <p role="status" className="text-sm text-muted-foreground">
                        Names here have letters, numbers, dashes and underscores only.
                    </p>
                )
            ) : (
                <Ranking
                    rows={found}
                    labels={[source.nameColumn, capital(source.unit[1])]}
                    emptyText="Nothing counted in this period."
                    loadingLabel={`Loading ${source.namesTitle.toLowerCase()}`}
                    selected={filter}
                    onSelect={choose}
                    renderName={source.renderName}
                />
            )}
            {source.manage}
        </section>
    );
}

function DayTable({ trend, many }: { trend: ReturnType<typeof readTrend>; many: string }) {
    const compared = trend.days.some((row) => row.before !== null);
    const newest = [...trend.days].reverse();
    return (
        <div className="max-h-[22rem] overflow-auto rounded-xl border">
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead>Day</TableHead>
                        {compared && <TableHead className="text-right">One period before</TableHead>}
                        <TableHead className="text-right">{capital(many)}</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {newest.map((row) => (
                        <TableRow key={row.day}>
                            <TableCell>{LONG_DAY.format(new Date(row.day))}</TableCell>
                            {compared && (
                                <TableCell className="text-right tabular-nums text-muted-foreground">
                                    {row.before === null ? 'Not known' : formatNumber(row.before)}
                                </TableCell>
                            )}
                            <TableCell className="text-right font-medium tabular-nums">
                                {formatNumber(row.now)}
                            </TableCell>
                        </TableRow>
                    ))}
                </TableBody>
            </Table>
        </div>
    );
}

function Nothing({
    source,
    period,
    filter,
    onLonger,
    onClear,
}: {
    source: AnalyticsSource;
    period: number;
    filter: string | null;
    onLonger: () => void;
    onClear: () => void;
}) {
    return (
        <div className="flex flex-col gap-6">
            <Empty>
                <EmptyIcon>
                    <ChartLine />
                </EmptyIcon>
                <EmptyTitle>
                    No {filter ? <span className="font-mono text-[0.9em]">{filter}</span> : source.unit[1]} in the{' '}
                    {periodName(period)}
                </EmptyTitle>
                <EmptyDescription>
                    {filter ? 'It may have another name, or it has been longer than that.' : source.first.text}
                </EmptyDescription>
                <EmptyContent>
                    {filter && <Button onClick={onClear}>Show everything</Button>}
                    {period < 90 && (
                        <Button variant="outline" onClick={onLonger}>
                            Look at 90 days
                        </Button>
                    )}
                    {!filter && source.first.action}
                </EmptyContent>
            </Empty>
            {!filter && source.first.code && <CodeBlock code={source.first.code} language="ts" />}
        </div>
    );
}
