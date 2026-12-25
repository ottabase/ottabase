import { api, isApiError } from '@/lib/api';
import { countryName, rowValue } from '@/pages/analytics/trend';
import { buildAnalyticsQuery } from '@ottabase/analytics/query';
import { dateFormatter, formatNumber } from '@ottabase/charts';
import { BarChart, BarList } from '@ottabase/charts/react';
import {
    Button,
    Input,
    RollingNumber,
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
    ToggleGroup,
    ToggleGroupItem,
} from '@ottabase/ui';
import { CodeBlock } from '@ottabase/ui-code-highlight';
import { Send } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage, StageControl } from '../Stage';
import { PulseLine, type Pulse } from './PulseLine';
import { SAMPLE_EVENTS, sampleRows, type Group } from './sample';

export function AnalyticsDemoPage() {
    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="Count what people do, from the browser or the Worker, without a cookie. Then ask for sums: by event, by country, by day." />
            <SendStage />
            <AskStage />
            <Facts
                items={[
                    {
                        title: 'No cookie, no script',
                        text: 'A visitor is a hash of address and browser that changes every Monday. Swap in the user id when you have one.',
                    },
                    {
                        title: 'Never in the way',
                        text: 'A write does not wait and does not throw. If counting fails, the page it counts still works.',
                    },
                    {
                        title: 'Kept for three months',
                        text: 'Rows live in Cloudflare Analytics Engine, not in your database, and leave on their own.',
                    },
                    {
                        title: 'More than sums',
                        text: 'queryTopK, queryQuantile and queryUniqueVisitors answer the other questions people ask of events.',
                    },
                    {
                        title: 'Funnels',
                        text: 'queryFunnel takes the steps in order and gives back how many went on, and how many did not.',
                    },
                    {
                        title: 'Yours to read',
                        text: 'Anyone may send an event. Only platform administrators may ask for the counts.',
                    },
                ]}
            />
        </div>
    );
}

interface Sent {
    id: number;
    event: string;
    ms: number;
    answer: string;
    ok: boolean;
}

const PRESETS = ['page_view', 'signup_click', 'video_play'];
let sequence = 0;

/** Real requests to the real endpoint: every press writes one event. */
function SendStage() {
    const [event, setEvent] = useState('page_view');
    const [path, setPath] = useState('/demo/analytics');
    const [value, setValue] = useState('1');
    const [pulses, setPulses] = useState<Pulse[]>([]);
    const [sent, setSent] = useState<Sent[]>([]);
    const [count, setCount] = useState(0);

    const amount = Number(value) || 1;
    const name = event.trim() || 'page_view';
    const body = {
        event: name,
        metadata: [path.trim() || '/'],
        ...(amount !== 1 ? { value: amount } : {}),
    };

    const send = async (submit?: FormEvent) => {
        submit?.preventDefault();
        const id = ++sequence;
        const at = performance.now();
        setPulses((previous) => [
            ...previous.filter((pulse) => at - pulse.at < 15_000),
            { id, at, size: Math.min(1, Math.log10(Math.abs(amount) + 1) / 2) },
        ]);
        const report = (answer: string, ok: boolean) =>
            setSent((previous) =>
                [{ id, event: name, ms: Math.round(performance.now() - at), answer, ok }, ...previous].slice(0, 6),
            );
        try {
            const answer = await api<Record<string, unknown>>('/api/analytics/track', { method: 'POST', body });
            setCount((previous) => previous + 1);
            report(JSON.stringify(answer ?? {}), true);
        } catch (error) {
            report(isApiError(error) ? `${error.status} ${error.message}` : 'The request did not go out', false);
        }
    };

    return (
        <Stage
            title="Send one"
            description="Each press writes one real event to this deployment. Press fast: nothing waits for the answer."
            bleed
            code={`await fetch('/api/analytics/track', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(${JSON.stringify(body, null, 4).replace(/\n/g, '\n    ')}),
});

// On the way out of a page, when a fetch would be cut off:
navigator.sendBeacon('/api/analytics/track', JSON.stringify(${JSON.stringify(body)}));`}
            language="ts"
            controls={
                <>
                    <StageControl label="Page" htmlFor="demo-event-path">
                        <Input
                            id="demo-event-path"
                            value={path}
                            onChange={(e) => setPath(e.target.value)}
                            className="w-44 font-mono text-[0.8125rem]"
                            spellCheck={false}
                        />
                    </StageControl>
                    <StageControl label="Value" htmlFor="demo-event-value">
                        <Input
                            id="demo-event-value"
                            inputMode="decimal"
                            value={value}
                            onChange={(e) => setValue(e.target.value.replace(/[^\d.]/g, ''))}
                            className="w-20 tabular-nums"
                        />
                    </StageControl>
                    <StageControl label="Try">
                        <div className="flex flex-wrap gap-1">
                            {PRESETS.map((preset) => (
                                <Button
                                    key={preset}
                                    variant={preset === name ? 'secondary' : 'ghost'}
                                    size="sm"
                                    aria-pressed={preset === name}
                                    className="font-mono text-[0.8125rem]"
                                    onClick={() => setEvent(preset)}
                                >
                                    {preset}
                                </Button>
                            ))}
                        </div>
                    </StageControl>
                </>
            }
        >
            <div className="flex flex-col gap-6 pt-8 sm:pt-10">
                <form onSubmit={send} className="flex flex-wrap items-center justify-center gap-2 px-6">
                    <Input
                        aria-label="Event name"
                        value={event}
                        onChange={(e) => setEvent(e.target.value)}
                        className="h-11 w-full bg-card font-mono sm:w-72"
                        autoCapitalize="none"
                        spellCheck={false}
                    />
                    <Button type="submit" size="lg" className="max-sm:w-full">
                        <Send className="draw-line" />
                        Send event
                    </Button>
                </form>
                <PulseLine pulses={pulses} />
            </div>
            <div
                data-brand-scope="terminal"
                role="log"
                aria-label="What the server answered"
                className="min-h-[11.5rem] overflow-x-auto bg-background px-5 py-4 font-mono text-[0.8125rem] leading-6 text-foreground"
            >
                <p className="text-muted-foreground">
                    <RollingNumber value={count} /> {count === 1 ? 'event' : 'events'} sent since you came
                </p>
                {sent.map((row) => (
                    <p key={row.id} className="whitespace-pre">
                        <span className="text-muted-foreground">POST </span>
                        {row.event}
                        <span className="text-muted-foreground"> in {row.ms} ms </span>
                        <span className={row.ok ? 'text-success-text' : 'text-destructive-text'}>{row.answer}</span>
                    </p>
                ))}
            </div>
        </Stage>
    );
}

const COLUMN: Record<Group, string> = { event: 'index', country: 'blob3', day: 'day' };
const DAY = dateFormatter('day');

/** The question and its answer. The rows are made up; the SQL is what the package really sends. */
function AskStage() {
    const [groupBy, setGroupBy] = useState<Group>('event');
    const [days, setDays] = useState('7');
    const [event, setEvent] = useState('all');
    const [real, setReal] = useState<string | null>(null);
    const [asking, setAsking] = useState(false);

    const only = event === 'all' ? null : event;
    const rows = sampleRows(groupBy, Number(days), only);
    const params = new URLSearchParams({ groupBy, days, ...(only ? { event: only } : {}) });
    const sql = buildAnalyticsQuery({
        dataset: 'core_events',
        groupBy: COLUMN[groupBy],
        days: Number(days),
        indexFilter: only ?? undefined,
        limit: groupBy === 'day' ? 90 : 100,
    });

    const change = (set: () => void) => {
        set();
        setReal(null);
    };

    const ask = async () => {
        setAsking(true);
        try {
            setReal(JSON.stringify(await api(`/api/analytics/core?${params}`), null, 2));
        } catch (error) {
            setReal(
                isApiError(error)
                    ? error.code === 'ANALYTICS_NOT_CONFIGURED'
                        ? '503: this deployment cannot read its counts yet.\nIt needs CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_ANALYTICS_API_TOKEN.'
                        : error.status === 401 || error.status === 403
                          ? `${error.status}: only a platform administrator may read the counts.`
                          : `${error.status}: ${error.message}`
                    : 'The request did not go out.',
            );
        } finally {
            setAsking(false);
        }
    };

    return (
        <Stage
            title="Ask for sums"
            description="Sample numbers, from a bakery that does not exist. The SQL is the query the package would send."
            className="!items-stretch"
            code={`// GET /api/analytics/core?${params}
import { queryEvents } from '@ottabase/analytics/query';

const { data } = await queryEvents(
    { accountId: env.CLOUDFLARE_ACCOUNT_ID, apiToken: env.CLOUDFLARE_ANALYTICS_API_TOKEN },
    { dataset: 'core_events', groupBy: '${COLUMN[groupBy]}', days: ${days}${only ? `, indexFilter: '${only}'` : ''} },
);
// [{ dimension: '${rows[0]?.dimension ?? ''}', value: ${rows[0] ? rowValue(rows[0]) : 0} }, …]`}
            language="ts"
            controls={
                <>
                    <StageControl label="By">
                        <ToggleGroup
                            type="single"
                            size="sm"
                            aria-label="Group by"
                            value={groupBy}
                            onValueChange={(next) => next && change(() => setGroupBy(next as Group))}
                        >
                            <ToggleGroupItem value="event">Event</ToggleGroupItem>
                            <ToggleGroupItem value="country">Country</ToggleGroupItem>
                            <ToggleGroupItem value="day">Day</ToggleGroupItem>
                        </ToggleGroup>
                    </StageControl>
                    <StageControl label="Days">
                        <ToggleGroup
                            type="single"
                            size="sm"
                            aria-label="Days"
                            value={days}
                            onValueChange={(next) => next && change(() => setDays(next))}
                        >
                            {['7', '30', '90'].map((n) => (
                                <ToggleGroupItem key={n} value={n} className="tabular-nums">
                                    {n}
                                </ToggleGroupItem>
                            ))}
                        </ToggleGroup>
                    </StageControl>
                    <StageControl label="Only" htmlFor="demo-only">
                        <Select value={event} onValueChange={(next) => change(() => setEvent(next))}>
                            <SelectTrigger id="demo-only" className="h-8 w-40">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">Every event</SelectItem>
                                {SAMPLE_EVENTS.map((name) => (
                                    <SelectItem key={name} value={name}>
                                        {name}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </StageControl>
                    <Button variant="outline" size="sm" className="ml-auto" onClick={() => void ask()} loading={asking}>
                        Ask this deployment
                    </Button>
                </>
            }
        >
            <div className="grid min-h-[19rem] w-full items-center gap-x-10 gap-y-8 lg:grid-cols-2">
                <div className="min-w-0 [--chart-surface:hsl(var(--background))]">
                    {groupBy === 'day' ? (
                        <BarChart
                            key={`${event}-${days}`}
                            data={rows.map((row) => ({ day: row.dimension, value: rowValue(row) }))}
                            index="day"
                            series={[{ key: 'value', label: only ?? 'Events' }]}
                            indexFormatter={DAY}
                            valueFormatter={formatNumber}
                            height={260}
                            title="Sample events a day"
                        />
                    ) : (
                        <BarList
                            data={rows.map((row) => ({
                                name: groupBy === 'country' ? countryName(row.dimension) : row.dimension,
                                value: rowValue(row),
                            }))}
                            labels={[groupBy === 'country' ? 'Country' : 'Event', 'Count']}
                            valueFormatter={formatNumber}
                            showPercent
                        />
                    )}
                </div>
                <div className="min-w-0">
                    <CodeBlock code={real ?? sql} language={real ? 'json' : 'sql'} />
                </div>
            </div>
        </Stage>
    );
}
