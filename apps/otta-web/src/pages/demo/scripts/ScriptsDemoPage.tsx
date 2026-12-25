import {
    CopyButton,
    GlideMarker,
    InputGroup,
    InputGroupAddon,
    InputGroupInput,
    StatusChip,
    useGlide,
} from '@ottabase/ui';
import { CodeBlock } from '@ottabase/ui-code-highlight';
import { Search } from 'lucide-react';
import { useState } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage } from '../Stage';
import { COMMAND_GROUPS, COMMANDS, ROUTINES, type Command } from './commands';

const TOUCHES: Record<Command['touches'], { tone: 'green' | 'amber' | 'neutral'; text: string }> = {
    nothing: { tone: 'green', text: 'Changes nothing' },
    machine: { tone: 'neutral', text: 'Changes this machine only' },
    cloudflare: { tone: 'amber', text: 'Creates things in your Cloudflare account' },
};

const matches = (command: Command, query: string) =>
    [command.name, command.what, command.more].some((text) => text.toLowerCase().includes(query));

export function ScriptsDemoPage() {
    const [query, setQuery] = useState('');
    const [picked, setPicked] = useState(COMMANDS[0].name);
    const glide = useGlide<HTMLDivElement>();
    const wanted = query.trim().toLowerCase();
    const groups = COMMAND_GROUPS.map((group) => ({
        ...group,
        commands: group.commands.filter((command) => matches(command, wanted)),
    })).filter((group) => group.commands.length > 0);
    const visible = groups.flatMap((group) => group.commands);
    const command = visible.find((entry) => entry.name === picked) ?? visible[0] ?? null;
    const note = COMMAND_GROUPS.find((group) => group.commands.some((entry) => entry.name === command?.name))?.note;

    /** Up and down walk the list from the search box, the way a command palette does. */
    const walk = (event: React.KeyboardEvent) => {
        if (event.key === 'Escape' && query) setQuery('');
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
        if (visible.length === 0) return;
        event.preventDefault();
        const at = visible.findIndex((entry) => entry.name === command?.name);
        const next = (at + (event.key === 'ArrowDown' ? 1 : -1) + visible.length) % visible.length;
        setPicked(visible[next].name);
    };

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="The commands that set an app up and clean up after it. They run in your terminal, not in the app." />

            <Stage title="Find one, copy it, run it" bleed>
                <div className="grid md:h-[30rem] md:grid-cols-[20rem_minmax(0,1fr)]">
                    <div className="flex min-h-0 flex-col max-md:border-b md:border-r">
                        <div className="p-3">
                            <InputGroup>
                                <InputGroupAddon>
                                    <Search />
                                </InputGroupAddon>
                                <InputGroupInput
                                    type="text"
                                    inputMode="search"
                                    aria-label="Find a command"
                                    placeholder="Find a command"
                                    value={query}
                                    onChange={(event) => setQuery(event.target.value)}
                                    onKeyDown={walk}
                                />
                            </InputGroup>
                        </div>
                        <div
                            ref={glide}
                            role="group"
                            aria-label="Commands"
                            className="relative isolate flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-3 pb-4 max-md:max-h-72"
                        >
                            <GlideMarker variant="pill" />
                            {groups.map((group) => (
                                <div key={group.title} className="flex flex-col">
                                    <h3 className="px-3 pb-1 text-xs font-medium text-muted-foreground">
                                        {group.title}
                                    </h3>
                                    {group.commands.map((entry) => (
                                        <button
                                            key={entry.name}
                                            type="button"
                                            aria-pressed={entry.name === command?.name}
                                            data-glide-item=""
                                            data-glide-active={entry.name === command?.name}
                                            onClick={() => setPicked(entry.name)}
                                            className="flex min-h-12 flex-col justify-center rounded-md px-3 text-left"
                                        >
                                            <span className="text-sm font-medium">{entry.what}</span>
                                            <span className="font-mono text-xs text-muted-foreground">
                                                {entry.name}
                                            </span>
                                        </button>
                                    ))}
                                </div>
                            ))}
                            {groups.length === 0 && (
                                <p className="px-3 py-2 text-sm text-muted-foreground">
                                    No command matches "{query}". Try clean, or secrets.
                                </p>
                            )}
                        </div>
                    </div>

                    <div
                        data-brand-scope="terminal"
                        className="flex min-h-72 min-w-0 flex-col justify-between gap-8 bg-background p-6 text-foreground sm:p-8"
                    >
                        {command ? (
                            <>
                                <div className="flex min-w-0 items-center gap-3 font-mono text-base sm:text-xl">
                                    <span className="text-muted-foreground" aria-hidden="true">
                                        $
                                    </span>
                                    <span key={command.name} className="min-w-0 truncate">
                                        {command.usage}
                                        <span
                                            aria-hidden="true"
                                            className="ml-1 inline-block h-[1.1em] w-[0.55em] translate-y-[0.2em] animate-caret-blink bg-primary motion-reduce:animate-none"
                                        />
                                    </span>
                                    <CopyButton
                                        value={command.usage}
                                        label="the command"
                                        className="ml-auto shrink-0"
                                    />
                                </div>
                                <div className="flex flex-col gap-3" aria-live="polite">
                                    <StatusChip tone={TOUCHES[command.touches].tone} className="w-fit">
                                        {TOUCHES[command.touches].text}
                                    </StatusChip>
                                    <p className="max-w-[56ch] text-pretty text-[0.9375rem] leading-relaxed">
                                        {command.more}
                                    </p>
                                    {note && (
                                        <p className="max-w-[56ch] text-pretty text-sm leading-relaxed text-muted-foreground">
                                            {note}
                                        </p>
                                    )}
                                </div>
                            </>
                        ) : (
                            <p className="font-mono text-sm text-muted-foreground">Nothing to run.</p>
                        )}
                    </div>
                </div>
            </Stage>

            <section aria-label="Routines" className="flex flex-col gap-5">
                <h2 className="text-xl font-semibold tracking-[-0.03em]">In the order you need them</h2>
                <div className="grid gap-x-8 gap-y-10 lg:grid-cols-3">
                    {ROUTINES.map((routine) => (
                        <div key={routine.title} className="flex min-w-0 flex-col gap-3">
                            <div className="flex flex-col gap-0.5">
                                <h3 className="text-[0.9375rem] font-semibold tracking-[-0.02em]">{routine.title}</h3>
                                <p className="text-sm text-muted-foreground">{routine.text}</p>
                            </div>
                            <CodeBlock language="bash" code={routine.code} />
                        </div>
                    ))}
                </div>
            </section>

            <Facts
                items={[
                    {
                        title: 'Always with pnpm, from the root',
                        text: 'npx does not find them: the package is no dependency of any other, so its programs are never linked.',
                    },
                    {
                        title: 'Deleting asks first',
                        text: 'A cleanup waits for you to type YES. Pass -- -y to answer ahead of time, in a script for instance.',
                    },
                    {
                        title: 'Yours to add to',
                        text: 'Put a script in the root package.json and pnpm commands lists it the next time you ask.',
                    },
                ]}
            />
        </div>
    );
}
