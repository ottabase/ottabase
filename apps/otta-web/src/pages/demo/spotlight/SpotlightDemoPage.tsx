import { rankSpotlightResults, useSpotlight, useSpotlightResults, type SpotlightResult } from '@ottabase/spotlight';
import { Spotlight } from '@ottabase/spotlight/react';
import {
    Button,
    Command,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
    Field,
    FieldDescription,
    FieldGroup,
    FieldLabel,
    Highlight,
    Input,
    Kbd,
    KbdGroup,
    toast,
} from '@ottabase/ui';
import { Maximize2, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import { literal } from '../cloudflare/literal';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage } from '../Stage';
import { SHOP, why } from './shopEntries';

const TRY = ['pr', 'proof', 'order', 'cotton', 'press leela', 'pdf'];
const isApple = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform ?? '');

export function SpotlightDemoPage() {
    const [query, setQuery] = useState('');
    const [ran, setRan] = useState<{ label: string; group: string } | null>(null);
    const [open, setOpen] = useState(false);

    const found = useMemo(() => rankSpotlightResults(SHOP, query), [query]);
    const groups = useMemo(() => {
        const byName = new Map<string, SpotlightResult[]>();
        for (const entry of found) byName.set(entry.group ?? '', [...(byName.get(entry.group ?? '') ?? []), entry]);
        return [...byName];
    }, [found]);
    const run = (entry: SpotlightResult) => setRan({ label: entry.label, group: entry.group ?? '' });

    const code = [
        "import { rankSpotlightResults, type SpotlightResult } from '@ottabase/spotlight';",
        "import { Spotlight } from '@ottabase/spotlight/react';",
        '',
        'const entries: SpotlightResult[] = [',
        "    { id: 'proofs', label: 'Proofs', group: 'Go to', keywords: ['approve'], suggested: true },",
        "    { id: 'run', label: 'Run the press', group: 'Do', keywords: ['print', 'start'], hint: 'R' },",
        '];',
        '',
        '<Spotlight',
        '    open={open}',
        '    onOpenChange={setOpen}',
        '    defaultResults={entries}',
        '    onSearch={(query) => rankSpotlightResults(entries, query)}',
        '    onResultSelect={(entry) => run(entry.id)}',
        '/>',
    ].join('\n');

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader
                description="One field that goes anywhere and does anything. Press a key, type two letters, press Enter."
                actions={
                    <KbdGroup aria-label={`Opens with ${isApple ? 'Command' : 'Control'} and K, or with a slash`}>
                        <Kbd live={isApple ? 'Meta' : 'Control'}>{isApple ? '⌘' : 'Ctrl'}</Kbd>
                        <Kbd live="k">K</Kbd>
                        <span className="px-1.5 text-sm text-muted-foreground">or</span>
                        <Kbd live="/">/</Kbd>
                    </KbdGroup>
                }
            />

            <Stage
                title="Type, and see why it is first"
                description="The palette of a small print shop. Next to each answer is what put it there. Arrows move, Enter runs."
                code={code}
                controls={
                    <>
                        <div className="flex flex-wrap items-center gap-x-1 gap-y-1">
                            <span className="pr-1.5 text-sm font-medium text-muted-foreground">Try</span>
                            {TRY.map((words) => (
                                <Button
                                    key={words}
                                    variant="ghost"
                                    size="sm"
                                    aria-pressed={query === words}
                                    className="px-2.5 aria-pressed:bg-accent aria-pressed:text-accent-foreground"
                                    onClick={() => setQuery(query === words ? '' : words)}
                                >
                                    {words}
                                </Button>
                            ))}
                        </div>
                        <Button variant="outline" size="sm" className="sm:ml-auto" onClick={() => setOpen(true)}>
                            <Maximize2 />
                            Open it over the page
                        </Button>
                    </>
                }
            >
                <div className="flex w-full max-w-xl flex-col gap-4">
                    <Command
                        // The package has done the ranking
                        shouldFilter={false}
                        label="The shop’s palette"
                        className="h-[25rem] rounded-xl border shadow-lg"
                    >
                        <CommandInput value={query} onValueChange={setQuery} placeholder="Where to, or what to do" />
                        <CommandList className="max-h-none flex-1">
                            {found.length === 0 && (
                                <p className="px-6 py-14 text-center text-sm text-muted-foreground">
                                    Nothing goes by “{query.trim()}”. An entry can carry more words than its name: give
                                    it this one as a keyword.
                                </p>
                            )}
                            {groups.map(([group, entries]) => (
                                <CommandGroup key={group} heading={group}>
                                    {entries.map((entry) => {
                                        const reason = why(entry, query);
                                        return (
                                            <CommandItem key={entry.id} value={entry.id} onSelect={() => run(entry)}>
                                                {entry.icon}
                                                <span className="flex min-w-0 flex-col">
                                                    <Highlight
                                                        highlight={query.trim().split(/\s+/)}
                                                        className="truncate"
                                                    >
                                                        {entry.label}
                                                    </Highlight>
                                                    {reason?.step === 6 && entry.description && (
                                                        <Highlight
                                                            highlight={query.trim()}
                                                            className="truncate text-[0.8125rem] text-muted-foreground"
                                                        >
                                                            {entry.description}
                                                        </Highlight>
                                                    )}
                                                </span>
                                                <span className="ml-auto shrink-0 pl-3 text-xs text-muted-foreground">
                                                    {reason ? reason.text : entry.hint}
                                                </span>
                                            </CommandItem>
                                        );
                                    })}
                                </CommandGroup>
                            ))}
                        </CommandList>
                    </Command>
                    <p role="status" className="min-h-5 text-center text-sm text-muted-foreground">
                        {ran ? (
                            <>
                                {ran.group === 'Go to'
                                    ? 'You went to'
                                    : ran.group === 'People'
                                      ? 'You opened'
                                      : 'You ran'}{' '}
                                <span className="font-medium text-foreground">{ran.label}</span>
                            </>
                        ) : (
                            'What you pick shows here'
                        )}
                    </p>
                </div>
            </Stage>

            <OwnEntry />

            <Facts
                items={[
                    {
                        title: 'The best group leads',
                        text: 'Entries of one group stay together. The group with the best answer goes first, so the first row is always the one to take.',
                    },
                    {
                        title: 'It knows who is asking',
                        text: 'This app’s own palette lists only the admin pages the person may open, from the same list as the sidebar.',
                    },
                    {
                        title: 'It can ask the server',
                        text: 'Give it onSearch and it waits for the typing to stop, drops the answer to an old question and shows what went wrong.',
                    },
                ]}
            />

            <Spotlight
                open={open}
                onOpenChange={setOpen}
                placeholder="Where to, or what to do"
                defaultResults={SHOP}
                onSearch={(words) => rankSpotlightResults(SHOP, words)}
                onResultSelect={(entry) => {
                    run(entry);
                    setOpen(false);
                }}
            />
        </div>
    );
}

/** Adds one entry of the reader's own to the palette of this very app, for as long as the page is open. */
function OwnEntry() {
    const palette = useSpotlight();
    const [label, setLabel] = useState('Ring the shop bell');
    const [group, setGroup] = useState('Mine');
    const [keywords, setKeywords] = useState('sound, door');
    const [added, setAdded] = useState(true);

    const words = useMemo(
        () =>
            keywords
                .split(',')
                .map((word) => word.trim())
                .filter(Boolean),
        [keywords],
    );
    const entries = useMemo<SpotlightResult[]>(
        () =>
            added && label.trim()
                ? [
                      {
                          id: 'demo:own',
                          label: label.trim(),
                          group: group.trim() || undefined,
                          keywords: words,
                          icon: <Sparkles />,
                          suggested: true,
                          onSelect: () => toast(`${label.trim()}: done`),
                      },
                  ]
                : [],
        [added, label, group, words],
    );
    useSpotlightResults('spotlight-demo', entries);

    const code = [
        "import { useSpotlightResults, type SpotlightResult } from '@ottabase/spotlight';",
        '',
        '// Anywhere under the provider. It leaves with the component.',
        'const entries = useMemo<SpotlightResult[]>(',
        '    () => [',
        '        {',
        "            id: 'my:bell',",
        `            label: ${literal(label.trim())},`,
        ...(group.trim() ? [`            group: ${literal(group.trim())},`] : []),
        ...(words.length > 0 ? [`            keywords: [${words.map(literal).join(', ')}],`] : []),
        '            suggested: true, // listed before anything is typed',
        '            onSelect: ring,',
        '        },',
        '    ],',
        '    [ring],',
        ');',
        "useSpotlightResults('my-feature', entries);",
    ].join('\n');

    return (
        <Stage
            title="Teach this app a new one"
            description="This is the palette you are using. Name an entry, open it and find yours. It goes when you leave the page."
            code={code}
        >
            <form
                className="grid w-full max-w-3xl items-end gap-x-6 gap-y-5 sm:grid-cols-2"
                onSubmit={(event) => {
                    event.preventDefault();
                    setAdded(true);
                    palette.setOpen(true);
                }}
            >
                <FieldGroup className="gap-5">
                    <Field>
                        <FieldLabel htmlFor="entry-label">It is called</FieldLabel>
                        <Input
                            id="entry-label"
                            value={label}
                            maxLength={60}
                            onChange={(event) => setLabel(event.target.value)}
                        />
                    </Field>
                    <Field>
                        <FieldLabel htmlFor="entry-group">Under</FieldLabel>
                        <Input
                            id="entry-group"
                            value={group}
                            maxLength={30}
                            onChange={(event) => setGroup(event.target.value)}
                        />
                    </Field>
                </FieldGroup>
                <FieldGroup className="gap-5">
                    <Field>
                        <FieldLabel htmlFor="entry-words">Also known as</FieldLabel>
                        <Input
                            id="entry-words"
                            value={keywords}
                            onChange={(event) => setKeywords(event.target.value)}
                        />
                        <FieldDescription>Commas between them. They are searched and never shown.</FieldDescription>
                    </Field>
                    <div className="flex flex-wrap gap-2">
                        <Button type="submit" disabled={!label.trim()}>
                            Open it and look
                        </Button>
                        {added && (
                            <Button variant="ghost" onClick={() => setAdded(false)}>
                                Take it out
                            </Button>
                        )}
                    </div>
                </FieldGroup>
            </form>
        </Stage>
    );
}
