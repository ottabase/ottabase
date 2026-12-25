import { Button, cn, Slider, Switch } from '@ottabase/ui';
import { Play } from 'lucide-react';
import { useEffect, useState } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage, StageControl } from '../Stage';
import './wire.css';

/** The trips a new connection takes before its first query, as Cloudflare counts them: 1 for TCP, 3 for TLS, 3 to sign in. */
const SETUP = ['TCP', 'TLS', 'TLS', 'TLS', 'Login', 'Login', 'Login'];
const QUERY = 'Query';
/** Shown slower than it is, or a near database would be over before the eye got there. */
const SLOWER = 4;

export function CloudflareHyperdriveDemoPage() {
    const [away, setAway] = useState(80);
    const [asked, setAsked] = useState(false);
    const [run, setRun] = useState(1);
    const trips = SETUP.length + 1;

    const code = [
        '// wrangler.jsonc',
        '"hyperdrive": [',
        '    {',
        '        "binding": "HYPERDRIVE",',
        '        "id": "<your Hyperdrive id>",',
        '        "localConnectionString": "postgres://user:password@localhost:5432/shop",',
        '    },',
        ']',
        '',
        '// in the Worker',
        "import { createHyperdriveClient } from '@ottabase/cf/hyperdrive';",
        '',
        'const database = createHyperdriveClient({ hyperdrive: env.HYPERDRIVE });',
        'const { data: client } = await database.connect(async (connectionString) => {',
        '    const pg = new Client({ connectionString });',
        '    await pg.connect();',
        '    return pg;',
        '});',
    ].join('\n');

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="For a Postgres or MySQL you already have, somewhere far from your Worker. It keeps the connections open so you do not wait for them." />

            <Stage
                title="Eight trips, or one"
                description={`A drawing, not a measurement: this app keeps its data in D1, so there is no far database to ask. The trips are the ones Cloudflare counts, shown ${SLOWER} times slower.`}
                code={code}
                language="ts"
                controls={
                    <>
                        <StageControl label="The database is" className="w-full sm:w-auto">
                            <Slider
                                aria-label="Milliseconds there and back"
                                className="w-40"
                                min={10}
                                max={200}
                                step={10}
                                value={[away]}
                                onValueChange={([next]) => setAway(next)}
                                onValueCommit={() => setRun((count) => count + 1)}
                            />
                            <span className="w-24 whitespace-nowrap tabular-nums">{away} ms away</span>
                        </StageControl>
                        <StageControl label="Asked in the last minute" htmlFor="hyperdrive-cached">
                            <Switch
                                id="hyperdrive-cached"
                                checked={asked}
                                onCheckedChange={(next) => {
                                    setAsked(next);
                                    setRun((count) => count + 1);
                                }}
                            />
                        </StageControl>
                        <Button
                            variant="outline"
                            size="sm"
                            className="sm:ml-auto"
                            onClick={() => setRun((count) => count + 1)}
                        >
                            <Play />
                            Ask again
                        </Button>
                    </>
                }
            >
                <div className="flex w-full max-w-4xl flex-col gap-10">
                    <Lane
                        key={`far-${run}`}
                        title="Straight from the Worker"
                        note="A new connection every time, because a Worker keeps nothing between requests."
                        legs={[...SETUP, QUERY]}
                        room={trips}
                        away={away}
                    />
                    <Lane
                        key={`near-${run}`}
                        title="Through Hyperdrive"
                        note={
                            asked
                                ? 'The same question, asked before: answered from the cache, next to the Worker.'
                                : 'The connection is already open, so only the question travels.'
                        }
                        legs={asked ? [] : [QUERY]}
                        room={trips}
                        away={away}
                    />
                </div>
            </Stage>

            <Facts
                items={[
                    {
                        title: 'Reads are remembered',
                        text: 'The same read within a minute comes from the cache. A write does not clear it, so give fresh reads a second Hyperdrive with the cache off.',
                    },
                    {
                        title: 'Your driver stays',
                        text: 'It hands you a connection string. Use pg, mysql2 or the ORM you have, and change nothing else.',
                    },
                    {
                        title: 'What works on your machine',
                        text: 'Local development goes straight to the database in your settings. The pool and the cache only exist on Cloudflare.',
                    },
                ]}
            />
        </div>
    );
}

function Lane({
    title,
    note,
    legs,
    room,
    away,
}: {
    title: string;
    note: string;
    legs: string[];
    /** How many trips the whole width stands for. */
    room: number;
    away: number;
}) {
    const [there, setThere] = useState(false);
    const time = legs.length * away * SLOWER;
    useEffect(() => {
        const timer = setTimeout(() => setThere(true), time);
        return () => clearTimeout(timer);
    }, [time]);

    return (
        <section aria-label={title} className="flex flex-col gap-3">
            <div className="flex items-end justify-between gap-4">
                <div className="flex min-w-0 flex-col gap-0.5">
                    <h3 className="font-heading text-[0.9375rem] font-semibold tracking-[-0.02em]">{title}</h3>
                    <p className="text-sm text-muted-foreground">{note}</p>
                </div>
                <p
                    className={cn(
                        'shrink-0 font-heading text-2xl font-semibold tabular-nums tracking-[-0.03em] transition duration-normal ease-theme sm:text-3xl',
                        !there && 'opacity-0',
                    )}
                >
                    {legs.length === 0 ? 'At once' : `${legs.length * away} ms`}
                </p>
            </div>
            <ol className="grid h-12 gap-1" style={{ gridTemplateColumns: `repeat(${room}, minmax(0, 1fr))` }}>
                {legs.map((leg, index) => (
                    <li
                        key={index}
                        title={leg}
                        className="relative grid place-items-center overflow-hidden rounded-md border bg-card text-[0.6875rem] font-medium sm:text-xs"
                    >
                        <span
                            aria-hidden="true"
                            className={cn(
                                'wire-fill absolute inset-0 origin-left',
                                leg === QUERY ? 'bg-accent' : 'bg-secondary',
                            )}
                            style={{
                                animationDuration: `${away * SLOWER}ms`,
                                animationDelay: `${index * away * SLOWER}ms`,
                            }}
                        />
                        <span className={cn('relative truncate px-1', leg === QUERY && 'text-accent-foreground')}>
                            {leg}
                        </span>
                    </li>
                ))}
                {legs.length === 0 && (
                    <li className="grid place-items-center rounded-md border border-dashed border-input text-[0.6875rem] text-muted-foreground sm:text-xs">
                        Cache
                    </li>
                )}
            </ol>
        </section>
    );
}
