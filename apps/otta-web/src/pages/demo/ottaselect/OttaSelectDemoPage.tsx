/**
 * OttaSelect demo: one long list, several picks with new ones made on the way, and options that come from an API.
 */
import {
    OttaSelect,
    OttaTagsInput,
    type ItemRendererProps,
    type OttaSelectItem,
    type OttaSelectSize,
} from '@ottabase/ottaselect';
import {
    Avatar,
    AvatarFallback,
    Button,
    Field,
    FieldDescription,
    FieldLabel,
    Switch,
    ToggleGroup,
    ToggleGroupItem,
} from '@ottabase/ui';
import { currentTimezoneName } from '@ottabase/utils/timezone';
import { RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage, StageControl } from '../Stage';

type Picked = OttaSelectItem | OttaSelectItem[] | null;

// ── One, out of four hundred ─────────────────────────────────

/** Every zone this browser knows, as a person would look for it: "Kolkata", under "Asia". */
const ZONES: OttaSelectItem[] = [...new Set(Intl.supportedValuesOf('timeZone').map(currentTimezoneName))]
    .filter((zone) => zone.includes('/'))
    .map((zone) => {
        const [region, ...city] = zone.split('/');
        return { id: zone, name: city.join(', ').replace(/_/g, ' '), region };
    })
    .sort((a, b) => a.region.localeCompare(b.region) || a.name.localeCompare(b.name));
const HOME = currentTimezoneName(Intl.DateTimeFormat().resolvedOptions().timeZone);
const byRegion = (item: OttaSelectItem) => item.region;

const clock = (zone: string, at: Date) =>
    new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit' }).format(at);

/** Now, to the minute: a clock that says something else than the wall is worse than none. */
function useMinute() {
    const [now, setNow] = useState(() => new Date());
    useEffect(() => {
        const timer = setInterval(() => setNow(new Date()), 5_000);
        return () => clearInterval(timer);
    }, []);
    return now;
}

function LongList() {
    const now = useMinute();
    const [zone, setZone] = useState<Picked>(
        () => ZONES.find((item) => item.id === HOME) ?? ZONES.find((item) => item.id === 'Europe/London') ?? null,
    );
    const [size, setSize] = useState<OttaSelectSize>('md');
    const [grouped, setGrouped] = useState(true);
    const [disabled, setDisabled] = useState(false);
    const renderZone = useMemo(
        () =>
            function Zone({ item }: ItemRendererProps) {
                return (
                    <>
                        <span className="min-w-0 flex-1 truncate">{item.name}</span>
                        <span className="font-mono text-xs font-normal tabular-nums text-muted-foreground">
                            {clock(item.id, now)}
                        </span>
                    </>
                );
            },
        [now],
    );

    return (
        <Stage
            title={`One of ${ZONES.length} places`}
            description="Type a few letters of a city and press Enter. Each row shows the time there now."
            code={[
                '<OttaSelect',
                '    items={zones}',
                '    value={zone}',
                '    onChange={setZone}',
                ...(size === 'md' ? [] : [`    size="${size}"`]),
                ...(grouped ? ['    groupBy={(item) => item.region}'] : []),
                ...(disabled ? ['    disabled'] : []),
                `    maxDisplayItems={${ZONES.length}}`,
                '    searchPlaceholder="Search cities"',
                '    renderItem={({ item }) => <Zone name={item.name} time={clock(item.id)} />}',
                '/>',
            ].join('\n')}
            controls={
                <>
                    <StageControl label="Size">
                        <ToggleGroup
                            type="single"
                            value={size}
                            onValueChange={(value) => value && setSize(value as OttaSelectSize)}
                            aria-label="Size"
                        >
                            {(['xs', 'sm', 'md', 'lg'] as const).map((value) => (
                                <ToggleGroupItem key={value} value={value}>
                                    {value}
                                </ToggleGroupItem>
                            ))}
                        </ToggleGroup>
                    </StageControl>
                    <StageControl label="Headings" htmlFor="select-grouped">
                        <Switch id="select-grouped" checked={grouped} onCheckedChange={setGrouped} />
                    </StageControl>
                    <StageControl label="Disabled" htmlFor="select-disabled">
                        <Switch id="select-disabled" checked={disabled} onCheckedChange={setDisabled} />
                    </StageControl>
                </>
            }
        >
            <Field className="max-w-sm">
                <FieldLabel htmlFor="select-zone">Time zone</FieldLabel>
                <OttaSelect
                    id="select-zone"
                    items={ZONES}
                    value={zone}
                    onChange={setZone}
                    size={size}
                    disabled={disabled}
                    groupBy={grouped ? byRegion : undefined}
                    maxDisplayItems={ZONES.length}
                    placeholder="Choose a city"
                    searchPlaceholder="Search cities"
                    emptyMessage="No city by that name"
                    renderItem={renderZone}
                />
            </Field>
        </Stage>
    );
}

// ── Several, and new ones ────────────────────────────────────

const PEOPLE: OttaSelectItem[] = [
    { id: 'hokusai', name: 'Katsushika Hokusai', team: 'Design' },
    { id: 'imhotep', name: 'Imhotep', team: 'Engineering' },
    { id: 'confucius', name: 'Confucius', team: 'Support' },
    { id: 'ada', name: 'Ada Lovelace', team: 'Engineering' },
    { id: 'murasaki', name: 'Murasaki Shikibu', team: 'Writing' },
    { id: 'antoni', name: 'Antoni Gaudí', team: 'Design' },
    { id: 'florence', name: 'Florence Nightingale', team: 'Support' },
];
const TOPICS: OttaSelectItem[] = ['Edge', 'Workers', 'D1', 'R2', 'Queues', 'Durable Objects', 'TypeScript'].map(
    (name) => ({ id: name.toLowerCase().replace(/ /g, '-'), name }),
);

const initials = (name: string) =>
    name
        .split(' ')
        .map((part) => part[0])
        .join('');

function Face({ name, className }: { name: string; className?: string }) {
    return (
        <Avatar className={className}>
            <AvatarFallback className="text-[0.625rem]">{initials(name)}</AvatarFallback>
        </Avatar>
    );
}

/** Stands in for the request that saves a tag. It turns down "spam", the way a server might. */
const saveTopic = (label: string) =>
    new Promise<OttaSelectItem | null>((resolve) =>
        setTimeout(
            () => resolve(label.toLowerCase() === 'spam' ? null : { id: label.toLowerCase(), name: label }),
            500,
        ),
    );

function Several() {
    const [people, setPeople] = useState(PEOPLE);
    const [team, setTeam] = useState<Picked>([PEOPLE[0], PEOPLE[1], PEOPLE[3]]);
    const [topics, setTopics] = useState<OttaSelectItem[]>([TOPICS[0], TOPICS[1]]);

    return (
        <Stage
            title="Several, and new ones"
            description="Take a chip out and the rest close the gap. Type a name that is not in the list to add it."
            className="items-stretch"
            code={[
                "import { OttaSelect, OttaTagsInput } from '@ottabase/ottaselect';",
                '',
                '<OttaSelect',
                '    mode="multiple"',
                '    items={people}',
                '    value={team}',
                '    onChange={setTeam}',
                '    renderItem={({ item }) => <Person {...item} />}',
                '    onCreate={(name) => invite(name)}',
                '/>',
                '',
                '<OttaTagsInput',
                '    items={topics}',
                '    value={tags}',
                '    onChange={setTags}',
                '    maxTags={6}',
                '    onCreate={async (label) => await saveTopic(label)}',
                '/>',
            ].join('\n')}
        >
            <div className="grid w-full gap-8 md:grid-cols-2">
                <Field>
                    <FieldLabel htmlFor="select-team">Reviewers</FieldLabel>
                    <OttaSelect
                        id="select-team"
                        mode="multiple"
                        items={people}
                        value={team}
                        onChange={setTeam}
                        placeholder="Choose people"
                        searchPlaceholder="Search people"
                        createLabel={(name) => (
                            <>
                                Invite <span className="font-medium text-foreground">{name}</span>
                            </>
                        )}
                        onCreate={(name) => {
                            const person = { id: `new-${name.toLowerCase()}`, name, team: 'Invited' };
                            setPeople((all) => [...all, person]);
                            return person;
                        }}
                        renderItem={({ item }) => (
                            <>
                                <Face name={item.name} className="size-6" />
                                <span className="min-w-0 flex-1 truncate">{item.name}</span>
                                <span className="text-xs font-normal text-muted-foreground">{item.team}</span>
                            </>
                        )}
                    />
                    <FieldDescription>OttaSelect keeps one line and folds the rest into a count.</FieldDescription>
                </Field>
                <Field>
                    <FieldLabel htmlFor="select-topics">Topics</FieldLabel>
                    <OttaTagsInput
                        id="select-topics"
                        items={TOPICS}
                        value={topics}
                        onChange={setTopics}
                        onCreate={saveTopic}
                        maxTags={6}
                        placeholder="Add a topic"
                    />
                    <FieldDescription>
                        OttaTagsInput types straight into the field: Enter or a comma adds, Backspace twice removes.
                        Paste a list to add them all. This one refuses “spam”.
                    </FieldDescription>
                </Field>
            </div>
        </Stage>
    );
}

// ── From an API ──────────────────────────────────────────────

const COUNTRIES: OttaSelectItem[] = [
    ['AR', 'Argentina'],
    ['AU', 'Australia'],
    ['AT', 'Austria'],
    ['BR', 'Brazil'],
    ['CA', 'Canada'],
    ['DK', 'Denmark'],
    ['FR', 'France'],
    ['DE', 'Germany'],
    ['IN', 'India'],
    ['IE', 'Ireland'],
    ['JP', 'Japan'],
    ['MX', 'Mexico'],
    ['NZ', 'New Zealand'],
    ['PT', 'Portugal'],
    ['SG', 'Singapore'],
    ['SE', 'Sweden'],
    ['GB', 'United Kingdom'],
    ['US', 'United States'],
].map(([id, name]) => ({ id, name }));
const PICKED = COUNTRIES.filter((country) => country.id === 'IN' || country.id === 'BR');

function FromApi() {
    const [countries, setCountries] = useState<Picked>(PICKED);
    const [asked, setAsked] = useState<{ query: string; returned: number } | null>(null);
    // Five a page, half a second away
    const search = useMemo(
        () => async (query: string) => {
            await new Promise((resolve) => setTimeout(resolve, 500));
            const page = COUNTRIES.filter((c) => c.name.toLowerCase().includes(query.toLowerCase())).slice(0, 5);
            setAsked({ query, returned: page.length });
            return page;
        },
        [],
    );

    return (
        <Stage
            title="Options from an API"
            description="The API answers with five at a time. India and Brazil are picked already, so they stay at the top even though no answer holds them."
            code={[
                '<OttaSelect',
                '    mode="multiple"',
                '    value={countries}',
                '    onChange={setCountries}',
                '    fetchCollection={(search) => api(`/api/countries?search=${search}&limit=5`)}',
                '    searchDebounceMs={300}',
                '/>',
            ].join('\n')}
            controls={
                <>
                    <span className="font-mono text-[0.8125rem] text-muted-foreground">
                        {asked
                            ? `GET /api/countries?search=${encodeURIComponent(asked.query)}&limit=5, ${asked.returned} back`
                            : 'Open it to ask the first question'}
                    </span>
                    <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setCountries(PICKED)}>
                        <RotateCcw className="draw-line" />
                        Start over
                    </Button>
                </>
            }
        >
            <Field className="max-w-sm">
                <FieldLabel htmlFor="select-countries">Ship to</FieldLabel>
                <OttaSelect
                    id="select-countries"
                    mode="multiple"
                    value={countries}
                    onChange={setCountries}
                    fetchCollection={search}
                    placeholder="Choose countries"
                    searchPlaceholder="Search countries"
                    emptyMessage="No country by that name"
                    loadingMessage="Asking"
                    renderItem={({ item }) => (
                        <>
                            <span className="min-w-0 flex-1 truncate">{item.name}</span>
                            <span className="font-mono text-xs font-normal text-muted-foreground">{item.id}</span>
                        </>
                    )}
                />
            </Field>
        </Stage>
    );
}

export function OttaSelectDemoPage() {
    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="Choose one or many from a list of any length, search as you type, and add what is missing without leaving the field." />
            <LongList />
            <Several />
            <FromApi />
            <Facts
                items={[
                    {
                        title: 'Any object will do',
                        text: 'Give it an id and a name, label or title. You get the whole object back, with id and name filled in.',
                    },
                    {
                        title: 'The order holds still',
                        text: 'What you had picked leads the list. Nothing moves while the menu is open, so a second click never hits the wrong row.',
                    },
                    {
                        title: 'Opens where there is room',
                        text: 'Under the field or over it, above any box that clips, and as tall as the window allows.',
                    },
                    {
                        title: 'Works from the keyboard',
                        text: 'Arrows move, Enter picks, Escape closes and puts you back on the field. In the tags field, Left and Right walk the tags.',
                    },
                    {
                        title: 'Draw a row your way',
                        text: 'renderItem, renderValue and renderChip take the item. The check, the highlight and the spacing stay with the menu.',
                    },
                    {
                        title: 'A refusal is not a loss',
                        text: 'When onCreate returns null the text stays in the field, so a person can fix it instead of typing it again.',
                    },
                ]}
            />
        </div>
    );
}
