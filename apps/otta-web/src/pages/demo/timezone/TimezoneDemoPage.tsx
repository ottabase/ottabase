/**
 * Time zones demo: two wall clocks on one moment, an hour that suits three people, and that moment written the way each
 * reader expects.
 */
import { Button, CopyButton, NativeSelect, NativeSelectOptGroup, NativeSelectOption } from '@ottabase/ui';
import {
    currentTimezoneName,
    formatCompactDateTime,
    formatDateAtTime,
    formatDateForUser,
    formatDayMonthDateTime,
    formatFullDate,
    formatInUserTimezone,
    formatISODateTime,
    formatLongDateTime,
    formatShortDate,
    formatShortDateTime,
    formatSlashDate,
    formatTime12Hour,
    formatTime24Hour,
    formatWithTimezone,
    getCommonTimezones,
    getTimezoneOffsetMinutes,
    getUserTimezone,
    isDST,
    toUTC,
    type Timezone,
} from '@ottabase/utils/timezone';
import { useEffect, useMemo, useState } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage, StageControl } from '../Stage';
import { WallClock } from './WallClock';
import { DAY, MINUTE, dayApart, span } from './minutes';
import { PEOPLE, Planner, bestMoment, clockTime, doing } from './Planner';

/** Some browsers still answer with a city's old name. */
const HOME = currentTimezoneName(getUserTimezone());
const AWAY = HOME === 'America/New_York' ? 'Europe/London' : 'America/New_York';

const cityOf = (zone: Timezone) => zone.split('/').pop()!.replace(/_/g, ' ');
const offsetOf = (zone: Timezone, at: number) => {
    const offset = getTimezoneOffsetMinutes(zone, new Date(at));
    const two = (value: number) => String(value).padStart(2, '0');
    return `UTC${offset < 0 ? '−' : '+'}${two(Math.floor(Math.abs(offset) / 60))}:${two(Math.abs(offset) % 60)}`;
};

/** The zones the package offers for a picker, under the part of the world they are in. */
const REGIONS = Object.entries(
    [...new Set([HOME, ...getCommonTimezones().map(({ name }) => name)])].reduce<Record<string, Timezone[]>>(
        (regions, zone) => {
            const region = zone.includes('/') ? zone.split('/')[0] : 'Everywhere';
            (regions[region] ??= []).push(zone);
            return regions;
        },
        {},
    ),
).map(([region, zones]) => ({ region, zones: zones.sort((a, b) => cityOf(a).localeCompare(cityOf(b))) }));

function useNow() {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
    }, []);
    return now;
}

// ── Two clocks ───────────────────────────────────────────────

function Place({
    zone,
    at,
    onZone,
    onMove,
}: {
    zone: Timezone;
    at: number;
    onZone: (zone: Timezone) => void;
    onMove: (minutes: number) => void;
}) {
    const date = new Date(at);
    return (
        <div className="flex w-full max-w-56 flex-col items-center gap-6">
            <WallClock zone={zone} city={cityOf(zone)} at={at} onMove={onMove} />
            <div className="flex w-full flex-col items-center gap-1 text-center">
                <NativeSelect
                    aria-label="City"
                    value={zone}
                    onChange={(event) => onZone(event.target.value as Timezone)}
                    wrapperClassName="mb-2 w-full"
                >
                    {REGIONS.map(({ region, zones }) => (
                        <NativeSelectOptGroup key={region} label={region}>
                            {zones.map((name) => (
                                <NativeSelectOption key={name} value={name}>
                                    {cityOf(name)}
                                </NativeSelectOption>
                            ))}
                        </NativeSelectOptGroup>
                    ))}
                </NativeSelect>
                <p className="font-heading text-3xl font-semibold tabular-nums tracking-[-0.04em]">
                    {formatTime24Hour(date, zone)}
                </p>
                <p className="text-sm">{formatInUserTimezone(date, 'EEEE d MMMM', zone)}</p>
                <p className="text-sm tabular-nums text-muted-foreground">
                    {offsetOf(zone, at)}
                    {isDST(date, zone) && ', summer time'}
                </p>
            </div>
        </div>
    );
}

/** "New York is 10 h 30 min behind Kolkata, and still on Thursday" */
function Difference({ at, here, there }: { at: number; here: Timezone; there: Timezone }) {
    const date = new Date(at);
    const minutes = getTimezoneOffsetMinutes(there, date) - getTimezoneOffsetMinutes(here, date);
    const days = dayApart(at, there, here);
    return (
        <p className="text-balance text-center text-lg font-medium tracking-[-0.015em]" aria-live="polite">
            {minutes === 0
                ? `${cityOf(there)} and ${cityOf(here)} keep the same time`
                : `${cityOf(there)} is ${span(minutes)} ${minutes < 0 ? 'behind' : 'ahead of'} ${cityOf(here)}`}
            {days !== 0 && `, and ${days < 0 ? 'still' : 'already'} on ${formatInUserTimezone(date, 'EEEE', there)}`}
        </p>
    );
}

// ── The moment, written out ──────────────────────────────────

const FORMATS: { name: string; format: (date: Date, zone: Timezone) => string | null }[] = [
    { name: 'formatShortDateTime', format: formatShortDateTime },
    { name: 'formatLongDateTime', format: formatLongDateTime },
    { name: 'formatCompactDateTime', format: formatCompactDateTime },
    { name: 'formatDateAtTime', format: formatDateAtTime },
    { name: 'formatFullDate', format: formatFullDate },
    { name: 'formatShortDate', format: formatShortDate },
    { name: 'formatTime12Hour', format: formatTime12Hour },
    { name: 'formatTime24Hour', format: formatTime24Hour },
    { name: 'formatISODateTime', format: formatISODateTime },
    { name: 'formatSlashDate', format: formatSlashDate },
    { name: 'formatDayMonthDateTime', format: formatDayMonthDateTime },
    { name: 'formatWithTimezone', format: (date, zone) => formatWithTimezone(date, 'PPp zzz', zone) },
];
const READERS = {
    'en-GB': 'British',
    'en-US': 'American',
    'de-DE': 'German',
    'ja-JP': 'Japanese',
    'ml-IN': 'Malayalam',
};

function Written({ at, zones }: { at: number; zones: [Timezone, Timezone] }) {
    const [reader, setReader] = useState<keyof typeof READERS>('en-GB');
    const [which, setWhich] = useState<0 | 1>(0);
    const zone = zones[which];
    const date = new Date(at);

    return (
        <Stage
            title="The same moment, written down"
            description="Drag a clock above and these follow. The first one asks who is reading; the rest always write the same way."
            bleed
            className="bg-card"
            code={[
                "import { formatDateForUser, fromUTC, parseInTimezone, toUTC } from '@ottabase/utils/timezone';",
                '',
                `formatDateForUser(at, 'datetime', { locale: '${reader}', timeZone: '${zone}' });`,
                '',
                '// Someone types a time where they are: keep it in UTC',
                `toUTC('2026-01-15T14:30:00', '${zone}');`,
                '// and hand it back as the wall time of whoever reads it',
                `fromUTC(row.startsAt, '${zone}');`,
            ].join('\n')}
            controls={
                <>
                    <StageControl label="Reader" htmlFor="zone-reader">
                        <NativeSelect
                            id="zone-reader"
                            size="sm"
                            value={reader}
                            onChange={(event) => setReader(event.target.value as keyof typeof READERS)}
                        >
                            {Object.entries(READERS).map(([locale, name]) => (
                                <NativeSelectOption key={locale} value={locale}>
                                    {name}
                                </NativeSelectOption>
                            ))}
                        </NativeSelect>
                    </StageControl>
                    <StageControl label="In" htmlFor="zone-where">
                        <NativeSelect
                            id="zone-where"
                            size="sm"
                            value={which}
                            onChange={(event) => setWhich(event.target.value === '1' ? 1 : 0)}
                        >
                            {zones.map((name, index) => (
                                <NativeSelectOption key={index} value={index}>
                                    {cityOf(name)}
                                </NativeSelectOption>
                            ))}
                        </NativeSelect>
                    </StageControl>
                </>
            }
        >
            <div className="flex flex-col gap-1 border-b px-5 py-6">
                <p className="text-balance font-heading text-2xl font-semibold tracking-[-0.03em]">
                    {formatDateForUser(date, 'datetime', { locale: reader, timeZone: zone })}
                </p>
                <p className="font-mono text-[0.8125rem] text-muted-foreground">formatDateForUser</p>
            </div>
            <ul className="grid gap-x-10 px-5 py-2 lg:grid-cols-2">
                {FORMATS.map(({ name, format }) => (
                    <li
                        key={name}
                        className="group flex min-h-11 flex-wrap items-center justify-between gap-x-4 border-b py-1.5 last:border-b-0 lg:[&:nth-last-child(2):nth-child(odd)]:border-b-0"
                    >
                        <span className="flex items-center gap-1 font-mono text-[0.8125rem] text-muted-foreground">
                            {name}
                            <CopyButton
                                value={`${name}(date, '${zone}')`}
                                label={name}
                                className="size-7 opacity-0 transition-opacity duration-fast focus-visible:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100"
                            />
                        </span>
                        <span className="text-sm tabular-nums">{format(date, zone)}</span>
                    </li>
                ))}
            </ul>
        </Stage>
    );
}

// ── An hour for everyone ─────────────────────────────────────

const names = new Intl.ListFormat('en', { type: 'conjunction' });

function Meeting() {
    // Tomorrow, from midnight where the first person is
    const start = useMemo(() => {
        const day = new Date(Date.now() + DAY * MINUTE).toISOString().slice(0, 10);
        return toUTC(`${day}T00:00:00`, PEOPLE[0].zone)!.getTime();
    }, []);
    const best = useMemo(() => bestMoment(start), [start]);
    const [at, setAt] = useState(start + 14.5 * 60 * MINUTE);
    const who = (state: string) => PEOPLE.filter(({ zone }) => doing(at, zone) === state).map(({ name }) => name);
    const working = who('at work');
    const asleep = who('asleep');
    const typed = `${formatInUserTimezone(new Date(at), 'yyyy-MM-dd', PEOPLE[0].zone)}T${clockTime(at, PEOPLE[0].zone)}:00`;

    return (
        <Stage
            title="An hour that suits everyone"
            description="Drag the line across the day. Green is the working day; the dimmed stretch is the night."
            className="items-stretch"
            code={[
                '// Aryabhata picks a time on his own clock',
                `const startsAt = toUTC('${typed}', '${PEOPLE[0].zone}');`,
                '',
                '// and each invitation shows it on theirs',
                ...PEOPLE.map(({ zone }) => `formatTime24Hour(startsAt, '${zone}'); // ${clockTime(at, zone)}`),
            ].join('\n')}
            controls={
                <>
                    <span className="font-mono text-[0.8125rem] text-muted-foreground">
                        Saved as {toUTC(typed, PEOPLE[0].zone)?.toISOString()}
                    </span>
                    <Button
                        variant="ghost"
                        size="sm"
                        className="ml-auto"
                        disabled={at === best}
                        onClick={() => setAt(best)}
                    >
                        Find the best hour
                    </Button>
                </>
            }
        >
            <div className="flex w-full flex-col gap-8">
                <p className="text-balance text-lg font-medium tracking-[-0.015em]" aria-live="polite">
                    {working.length === PEOPLE.length
                        ? 'Everyone is at work'
                        : working.length
                          ? `${names.format(working)} ${working.length > 1 ? 'are' : 'is'} at work`
                          : 'Nobody is at work'}
                    <span className="text-muted-foreground">
                        {asleep.length
                            ? `, ${names.format(asleep)} ${asleep.length > 1 ? 'are' : 'is'} asleep`
                            : working.length < PEOPLE.length && ', and nobody is asleep'}
                    </span>
                </p>
                <Planner start={start} at={at} onChange={setAt} />
            </div>
        </Stage>
    );
}

export function TimezoneDemoPage() {
    const now = useNow();
    const [shift, setShift] = useState(0);
    const [zones, setZones] = useState<[Timezone, Timezone]>([HOME, AWAY]);
    const at = now + shift * MINUTE;
    const move = (minutes: number) => setShift((from) => from + minutes);

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="Keep every moment in UTC, show it on the reader's own clock, and never do the arithmetic by hand." />
            <Stage
                title="One moment, two clocks"
                description="Take a hand and turn it. The other clock comes along, because there is only one time here."
                code={[
                    `const at = new Date('${new Date(at).toISOString().slice(0, 16)}:00Z');`,
                    '',
                    ...zones.map((zone) => `formatTime24Hour(at, '${zone}'); // ${clockTime(at, zone)}`),
                    `getTimezoneOffsetMinutes('${zones[1]}', at); // ${getTimezoneOffsetMinutes(zones[1], new Date(at))}`,
                ].join('\n')}
                controls={
                    <>
                        <span className="font-mono text-[0.8125rem] text-muted-foreground">
                            {new Date(at).toISOString().replace(/\.\d+/, '')}
                        </span>
                        <span className="text-sm text-muted-foreground">
                            {shift ? `${span(shift)} ${shift > 0 ? 'from now' : 'ago'}` : 'Now'}
                        </span>
                        <Button
                            variant="ghost"
                            size="sm"
                            className="ml-auto"
                            disabled={!shift}
                            onClick={() => setShift(0)}
                        >
                            Back to now
                        </Button>
                    </>
                }
            >
                <div className="flex w-full flex-col items-center gap-10">
                    <div className="grid w-full max-w-xl grid-cols-2 justify-items-center gap-x-6 sm:gap-x-16">
                        <Place zone={zones[0]} at={at} onMove={move} onZone={(zone) => setZones([zone, zones[1]])} />
                        <Place zone={zones[1]} at={at} onMove={move} onZone={(zone) => setZones([zones[0], zone])} />
                    </div>
                    <Difference at={at} here={zones[0]} there={zones[1]} />
                </div>
            </Stage>
            <Written at={at} zones={zones} />
            <Meeting />
            <Facts
                items={[
                    {
                        title: 'The browser knows',
                        text: `getUserTimezone() says ${getUserTimezone()} for you. A signed-in person can choose another in their settings.`,
                    },
                    {
                        title: 'Summer time is counted',
                        text: 'Offsets depend on the date, so every helper takes one. New York in July is not New York in January.',
                    },
                    {
                        title: 'Bad input is caught',
                        text: 'isValidTimezone() checks a name, and the formatters return null for a date they cannot read.',
                    },
                    {
                        title: 'A list for your picker',
                        text: 'getTimezonesForSelect() returns every zone the browser has, the person’s own first, with its offset.',
                    },
                    {
                        title: 'Read back what was typed',
                        text: 'parseInTimezone() and toUTC() turn a wall time into a moment; convertTimezone() moves one between zones.',
                    },
                    {
                        title: 'Set it once',
                        text: 'setTimezoneConfig({ userTimezone }) makes a zone the default for every helper that is not given one.',
                    },
                ]}
            />
        </div>
    );
}
