/**
 * OttaDate demo: a stay with a start and an end, one day two fields agree on, one moment read in three cities, and a
 * date only half remembered.
 */
import {
    decodeFuzzyDateTime,
    encodeFuzzyDateTime,
    type DateRange,
    type DateRangePreset,
    type FuzzyDateTime,
} from '@ottabase/ottadate';
import {
    DatePicker,
    DateRangePicker,
    DateTimePicker,
    FuzzyDateTimeCompact,
    FuzzyDateTimePicker,
} from '@ottabase/ottadate/react';
import {
    Button,
    Field,
    FieldLabel,
    NativeSelect,
    RollingNumber,
    Switch,
    ToggleGroup,
    ToggleGroupItem,
    cn,
} from '@ottabase/ui';
import { useMemo, useState, type ReactNode } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage, StageControl } from '../Stage';
import '@ottabase/ottadate/styles.css';

type When = number | string | Date | null;

const DAY = 86_400;
const unix = (date: Date) => Math.floor(date.getTime() / 1000);
/** Midnight, this many days from now. */
const inDays = (days: number) => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
};
/** Days until the next one of these: 0 is Sunday. */
const until = (weekday: number) => (weekday - new Date().getDay() + 7) % 7 || 7;

/** A choice of a few, for the stages' docks. */
function Choice<T extends string>({
    label,
    value,
    options,
    onChange,
}: {
    label: string;
    value: T;
    options: Record<T, string>;
    onChange: (value: T) => void;
}) {
    return (
        <StageControl label={label}>
            <ToggleGroup
                type="single"
                value={value}
                onValueChange={(next) => next && onChange(next as T)}
                aria-label={label}
            >
                {(Object.entries(options) as [T, string][]).map(([id, text]) => (
                    <ToggleGroupItem key={id} value={id}>
                        {text}
                    </ToggleGroupItem>
                ))}
            </ToggleGroup>
        </StageControl>
    );
}

/** What the app is handed, as it is handed it. */
function Stored({ children }: { children: ReactNode }) {
    return <code className="break-all font-mono text-[0.8125rem] text-muted-foreground">{children}</code>;
}

// ── A range ──────────────────────────────────────────────────

const stayFrom = (weekday: number, nights: number) => () => ({
    start: inDays(until(weekday)),
    end: inDays(until(weekday) + nights),
});
const STAYS: DateRangePreset[] = [
    { label: 'Next weekend', range: stayFrom(5, 2) },
    { label: 'A week', range: stayFrom(1, 7) },
    { label: 'Two weeks', range: stayFrom(1, 14) },
    { label: 'A month', range: stayFrom(1, 30) },
];
const RATE = 4200;
const rupees = (amount: number) => `₹${amount.toLocaleString('en-IN')}`;
const weekday = (at: When) =>
    at === null
        ? 'Not yet'
        : new Date(Number(at) * 1000).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

function Line({ term, value }: { term: string; value: ReactNode }) {
    return (
        <div className="flex items-baseline justify-between gap-4 text-sm tabular-nums">
            <dt className="text-muted-foreground">{term}</dt>
            <dd>{value}</dd>
        </div>
    );
}

function AStay() {
    const [stay, setStay] = useState<DateRange>(() => ({ start: unix(inDays(9)), end: unix(inDays(20)) }));
    const [shape, setShape] = useState<'page' | 'field'>('page');
    const [presets, setPresets] = useState(false);
    const [week, setWeek] = useState<'monday' | 'sunday'>('monday');
    const today = useMemo(() => inDays(0), []);
    const nights = stay.start && stay.end ? Math.round((Number(stay.end) - Number(stay.start)) / DAY) : 0;

    return (
        <Stage
            title="A stay, as one line"
            description="Press the first day, then the last. The line follows you there and turns the corner at each week."
            className="items-stretch"
            code={[
                '<DateRangePicker',
                ...(shape === 'page' ? ['    inline'] : ['    placeholder="When are you coming?"']),
                '    value={stay}',
                '    onChange={setStay}',
                '    minDate={startOfToday()}',
                ...(week === 'sunday' ? ['    firstDayOfWeek={0}'] : []),
                ...(presets
                    ? ["    presets={[{ label: 'A week', range: () => ({ start: monday, end: addDays(monday, 7) }) }]}"]
                    : []),
                '/>',
            ].join('\n')}
            controls={
                <>
                    <Choice
                        label="Shown"
                        value={shape}
                        options={{ page: 'In the page', field: 'From a field' }}
                        onChange={setShape}
                    />
                    <Choice
                        label="Week starts"
                        value={week}
                        options={{ monday: 'Monday', sunday: 'Sunday' }}
                        onChange={setWeek}
                    />
                    <StageControl label="Ready-made ranges" htmlFor="stay-presets">
                        <Switch id="stay-presets" checked={presets} onCheckedChange={setPresets} />
                    </StageControl>
                </>
            }
        >
            <div className="flex w-full flex-wrap items-start justify-center gap-x-16 gap-y-10">
                <div className={cn('min-w-0', shape === 'field' && 'w-full max-w-xs')}>
                    <DateRangePicker
                        inline={shape === 'page'}
                        aria-label="Stay"
                        placeholder="When are you coming?"
                        value={stay}
                        onChange={setStay}
                        minDate={today}
                        firstDayOfWeek={week === 'monday' ? 1 : 0}
                        presets={presets ? STAYS : undefined}
                    />
                </div>
                <div className="flex w-full max-w-72 flex-col gap-5">
                    <div className="flex flex-col gap-1">
                        <p className="text-sm text-muted-foreground">Room on the backwater side</p>
                        <p className="font-heading text-4xl font-semibold tracking-[-0.045em]">
                            <RollingNumber value={nights} /> {nights === 1 ? 'night' : 'nights'}
                        </p>
                    </div>
                    <dl className="flex flex-col gap-2.5 border-t pt-4">
                        <Line term="Arrive" value={weekday(stay.start)} />
                        <Line term="Leave" value={weekday(stay.end)} />
                        <Line
                            term={`At ${rupees(RATE)} a night`}
                            value={<span className="font-semibold text-foreground">{rupees(nights * RATE)}</span>}
                        />
                    </dl>
                </div>
            </div>
        </Stage>
    );
}

// ── A day ────────────────────────────────────────────────────

const LANGUAGES = { 'en-GB': 'English', 'de-DE': 'Deutsch', 'fr-FR': 'Français', 'ml-IN': 'മലയാളം' };

function OneDay() {
    const [due, setDue] = useState<When>(() => unix(inDays(4)));
    const [locale, setLocale] = useState<keyof typeof LANGUAGES>('en-GB');
    const [month, setMonth] = useState(false);
    const [disabled, setDisabled] = useState(false);
    const limits = useMemo(() => ({ minDate: inDays(0), maxDate: inDays(30) }), []);
    const shared = { locale, disabled, value: due, onChange: setDue, ...(month ? limits : {}) };

    return (
        <Stage
            title="A day"
            description="A field and a calendar holding the same value: change either. In the calendar, arrows walk the days and Page Down turns the month."
            className="items-stretch"
            code={[
                'const [due, setDue] = useState<number | null>(null);',
                '',
                '<DatePicker',
                '    id="due"',
                '    name="due"',
                '    value={due}',
                '    onChange={setDue}',
                `    locale="${locale}"`,
                ...(month ? ['    minDate={startOfToday()}', '    maxDate={addDays(startOfToday(), 30)}'] : []),
                ...(disabled ? ['    disabled'] : []),
                '/>',
                '<DatePicker inline value={due} onChange={setDue} />',
            ].join('\n')}
            controls={
                <>
                    <StageControl label="Language" htmlFor="day-locale">
                        <NativeSelect
                            id="day-locale"
                            size="sm"
                            value={locale}
                            onChange={(event) => setLocale(event.target.value as keyof typeof LANGUAGES)}
                        >
                            {Object.entries(LANGUAGES).map(([id, name]) => (
                                <option key={id} value={id}>
                                    {name}
                                </option>
                            ))}
                        </NativeSelect>
                    </StageControl>
                    <StageControl label="Next 30 days only" htmlFor="day-limits">
                        <Switch id="day-limits" checked={month} onCheckedChange={setMonth} />
                    </StageControl>
                    <StageControl label="Disabled" htmlFor="day-disabled">
                        <Switch id="day-disabled" checked={disabled} onCheckedChange={setDisabled} />
                    </StageControl>
                </>
            }
        >
            <div className="flex w-full flex-wrap items-start justify-center gap-x-20 gap-y-10">
                <Field className="w-full max-w-xs">
                    <FieldLabel htmlFor="due">Invoice due</FieldLabel>
                    <DatePicker id="due" name="due" placeholder="Pick a day" {...shared} />
                    <div className="flex flex-wrap gap-1 pt-2">
                        {/* Set from outside the picker: the value is the page's, not the picker's */}
                        {[7, 14, 30].map((days) => (
                            <Button
                                key={days}
                                variant="outline"
                                size="sm"
                                disabled={disabled}
                                onClick={() => setDue(unix(inDays(days)))}
                            >
                                In {days} days
                            </Button>
                        ))}
                    </div>
                    <p className="pt-3">
                        <Stored>onChange({due === null ? 'null' : String(due)})</Stored>
                    </p>
                </Field>
                <DatePicker inline {...shared} />
            </div>
        </Stage>
    );
}

// ── A moment ─────────────────────────────────────────────────

const HERE = { zone: 'Asia/Kolkata', name: 'Kochi' };
const ELSEWHERE = [
    { zone: 'Europe/Lisbon', name: 'Lisbon' },
    { zone: 'America/New_York', name: 'New York' },
];

function OneMoment() {
    const [at, setAt] = useState<When>(() => unix(inDays(2)) + 14 * 3600 + 1800);
    const [face, setFace] = useState<'day' | 'half'>('day');
    const [step, setStep] = useState<'1' | '5' | '15'>('5');
    const [seconds, setSeconds] = useState(false);
    const shared = {
        value: at,
        onChange: setAt,
        use12Hour: face === 'half',
        minuteStep: Number(step),
        showSeconds: seconds,
    };

    return (
        <Stage
            title="A moment"
            description="One value, read on three clocks. Drag along the day in Kochi, or open Lisbon and change it there."
            className="items-stretch"
            code={[
                `<DateTimePicker inline timezone="${HERE.zone}" value={at} onChange={setAt}`,
                `    minuteStep={${step}}${face === 'half' ? ' use12Hour' : ''}${seconds ? ' showSeconds' : ''} />`,
                '',
                ...ELSEWHERE.map(({ zone }) => `<DateTimePicker timezone="${zone}" value={at} onChange={setAt} />`),
            ].join('\n')}
            controls={
                <>
                    <Choice
                        label="Clock"
                        value={face}
                        options={{ day: '24 hours', half: 'AM and PM' }}
                        onChange={setFace}
                    />
                    <Choice
                        label="Minutes go by"
                        value={step}
                        options={{ '1': '1', '5': '5', '15': '15' }}
                        onChange={setStep}
                    />
                    <StageControl label="Seconds" htmlFor="moment-seconds">
                        <Switch id="moment-seconds" checked={seconds} onCheckedChange={setSeconds} />
                    </StageControl>
                </>
            }
        >
            <div className="flex w-full flex-wrap items-start justify-center gap-x-20 gap-y-10">
                <div className="flex flex-col gap-3">
                    <h3 className="px-2.5 text-sm font-medium">{HERE.name}</h3>
                    <DateTimePicker inline timezone={HERE.zone} {...shared} />
                </div>
                <div className="flex w-full max-w-xs flex-col gap-6">
                    {ELSEWHERE.map(({ zone, name }) => (
                        <Field key={zone}>
                            <FieldLabel htmlFor={`moment-${name}`}>{name}</FieldLabel>
                            <DateTimePicker
                                id={`moment-${name}`}
                                timezone={zone}
                                placeholder="No time yet"
                                {...shared}
                            />
                        </Field>
                    ))}
                    <div className="flex flex-col gap-1 border-t pt-4">
                        <p className="text-sm font-medium">Kept once, in UTC</p>
                        <Stored>{at === null ? 'null' : `${at}, ${new Date(Number(at) * 1000).toISOString()}`}</Stored>
                    </div>
                </div>
            </div>
        </Stage>
    );
}

// ── A memory ─────────────────────────────────────────────────

const JOURNAL = [
    { text: 'The house by the river', when: '199X:early' },
    { text: 'Learning to swim', when: '1998:summer' },
    { text: 'First job', when: '2010-05:late' },
    { text: 'The year of the flood', when: '2018' },
].map((entry) => ({ ...entry, when: decodeFuzzyDateTime(entry.when)! }));

const AXIS = { from: 1985, to: 2030 };
const share = (seconds: number) => {
    const at = (year: number) => Date.UTC(year, 0, 1) / 1000;
    return Math.max(0, Math.min(1, (seconds - at(AXIS.from)) / (at(AXIS.to) - at(AXIS.from))));
};

/** Every memory at its place in time: as wide as it is uncertain, and yours among the rest. */
function Journal({ mine }: { mine: FuzzyDateTime | null }) {
    const entries = [...JOURNAL, ...(mine ? [{ text: 'Yours', when: mine }] : [])].sort(
        (a, b) => a.when.timestamp - b.when.timestamp,
    );
    return (
        <div className="flex min-w-0 flex-col">
            <ol className="flex flex-col">
                {entries.map(({ text, when }) => {
                    const yours = when === mine;
                    return (
                        <li key={text} className="flex flex-col gap-2 border-b py-3 first:pt-0">
                            <div className="flex items-baseline justify-between gap-4 text-sm">
                                <span className={cn('truncate', yours && 'font-semibold')}>{text}</span>
                                <span className={cn('shrink-0 text-muted-foreground', yours && 'text-foreground')}>
                                    {when.label}
                                </span>
                            </div>
                            <div className="relative h-1" aria-hidden="true">
                                <span
                                    className={cn(
                                        'absolute inset-y-0 min-w-1 rounded-full transition-all duration-slow ease-theme',
                                        yours ? 'bg-primary' : 'bg-input',
                                    )}
                                    style={{
                                        left: `${share(when.earliest) * 100}%`,
                                        width: `${(share(when.latest) - share(when.earliest)) * 100}%`,
                                    }}
                                />
                            </div>
                        </li>
                    );
                })}
            </ol>
            <div className="flex justify-between pt-1.5 text-xs tabular-nums text-muted-foreground" aria-hidden="true">
                {[1985, 2000, 2015, 2030].map((year) => (
                    <span key={year}>{year}</span>
                ))}
            </div>
            <p className="pt-5">
                <Stored>{mine ? `"${encodeFuzzyDateTime(mine)}"` : 'null'}</Stored>
            </p>
        </div>
    );
}

function AMemory() {
    const [when, setWhen] = useState<FuzzyDateTime | null>(() => decodeFuzzyDateTime('2004:winter'));
    const [shape, setShape] = useState<'full' | 'sentence'>('full');
    const [from, setFrom] = useState<'decade' | 'year'>('decade');
    const resolutions = useMemo(
        () =>
            from === 'decade'
                ? (['decade', 'year', 'month', 'day', 'hour', 'minute'] as const)
                : (['year', 'month', 'day'] as const),
        [from],
    );
    const Picker = shape === 'full' ? FuzzyDateTimePicker : FuzzyDateTimeCompact;

    return (
        <Stage
            title="A memory"
            description="For what nobody can date exactly. Type “early 90s”, “two years ago” or “next friday” and it says what it took that for."
            className="items-stretch"
            code={[
                `<${shape === 'full' ? 'FuzzyDateTimePicker' : 'FuzzyDateTimeCompact'}`,
                '    inline',
                `    resolutions={[${resolutions.map((level) => `'${level}'`).join(', ')}]}`,
                '    value={when}',
                '    onChange={setWhen}',
                '/>',
                '',
                '// One column to store it, two numbers to search it',
                'encodeFuzzyDateTime(when);',
                'when.earliest <= to && when.latest >= from;',
            ].join('\n')}
            controls={
                <>
                    <Choice
                        label="Shape"
                        value={shape}
                        options={{ full: 'Full', sentence: 'Sentence' }}
                        onChange={setShape}
                    />
                    <Choice
                        label="Starts at"
                        value={from}
                        options={{ decade: 'The decade', year: 'The year' }}
                        onChange={(next) => {
                            // A whole decade has no place in a picker that starts at the year
                            if (next === 'year' && when?.resolution === 'decade') setWhen(null);
                            setFrom(next);
                        }}
                    />
                </>
            }
        >
            <div className="grid w-full items-start gap-x-16 gap-y-12 lg:grid-cols-[21rem_minmax(0,1fr)]">
                <Picker key={shape} inline resolutions={resolutions as never} value={when} onChange={setWhen} />
                <Journal mine={when} />
            </div>
        </Stage>
    );
}

export function OttaDateDemoPage() {
    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="Pickers for a day, a stay, a moment and a memory. They look like the rest of your app and hand back plain UTC seconds." />
            <AStay />
            <OneDay />
            <OneMoment />
            <AMemory />
            <Facts
                items={[
                    {
                        title: 'No framework needed',
                        text: 'The pickers are plain DOM. The React components are a thin layer, and React stays optional.',
                    },
                    {
                        title: 'Seconds, not strings',
                        text: 'Values are UTC unix seconds. Set timestampFormat to iso or date for the other two.',
                    },
                    {
                        title: 'The keyboard goes everywhere',
                        text: 'Arrows for days, Home and End for the week, Page Up and Page Down for months, with Shift for years. Escape closes and puts you back.',
                    },
                    {
                        title: 'Never cut off',
                        text: 'The panel opens above every scrolling box and dialog, over the field when there is no room under it.',
                    },
                    {
                        title: 'It would rather ask',
                        text: 'The text reader refuses what it is not sure of. “Friday” alone gets a question back, not a guess.',
                    },
                    {
                        title: 'Usual ranges, ready',
                        text: 'getDefaultRangePresets() returns the ones reports need, from today to the last 12 months.',
                    },
                ]}
            />
        </div>
    );
}
