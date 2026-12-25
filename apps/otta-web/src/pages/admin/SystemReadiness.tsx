/**
 * /admin/infrastructure/readiness, platform admins only: what is missing and what it stops first, then every setting,
 * binding and health check this deployment reads, grouped by the package that reads it. A missing secret offers its
 * wrangler command, never a value.
 */
import type { DeploymentVersion, ReadinessReport } from '@ottabase/kernel';
import {
    Button,
    cn,
    CopyButton,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    EnvName,
    PageHeader,
    PageSection,
    SearchField,
    SkeletonRows,
    Stat,
    StatGroup,
    StatusChip,
    Tag,
    Verdict,
} from '@ottabase/ui';
import { relativeTime } from '@ottabase/utils/timezone';
import { Check, CircleDashed, RefreshCw, SearchX, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { numeral } from './words';
import { readinessProblems, useReadiness, type ReadinessResponse } from './useReadiness';

/** "abc1234, deployed 2 hours ago": the deploy tag (the commit in CI) or a short version id, and its age. */
export function versionLabel(version: DeploymentVersion, now = Date.now()): string {
    const name = version.tag ?? version.id.slice(0, 8);
    const at = version.createdAt ? Date.parse(version.createdAt) : NaN;
    return Number.isNaN(at) ? name : `${name}, deployed ${relativeTime(at, now)}`;
}

/**
 * `pnpm wrangler secret put KEY` for a missing secret: the command only, never a value. A plain var
 * (`secret: false`) belongs in `wrangler.jsonc` vars and a binding in the bindings, so neither
 * gets a command.
 */
export function wranglerCommand(setting: {
    key: string;
    kind: 'var' | 'secret' | 'binding';
    secret: boolean;
}): string | null {
    if (setting.kind === 'binding' || !setting.secret) return null;
    return `pnpm wrangler secret put ${setting.key}`;
}

/** The whole report in a sentence: "One setting is missing and three checks fail". */
export function readinessVerdict({ missing, failing }: { missing: string[]; failing: string[] }): string {
    const settings = missing.length === 1 ? 'setting is' : 'settings are';
    const checks = failing.length === 1 ? 'check fails' : 'checks fail';
    if (missing.length && failing.length) {
        return `${numeral(missing.length)} ${settings} missing and ${numeral(failing.length).toLowerCase()} ${checks}`;
    }
    if (missing.length) return `${numeral(missing.length)} required ${settings} missing`;
    if (failing.length) return `${numeral(failing.length)} ${checks}`;
    return 'Everything it needs is in place';
}

type Setting = ReadinessReport['settings'][number];
type HealthCheck = ReadinessReport['checks'][number];
type Entry = { id: string; name: string; pkg: string } & (
    | { type: 'setting'; setting: Setting }
    | { type: 'check'; check: HealthCheck }
);
type Show = 'all' | 'set' | 'needed' | 'optional';

const stateOf = (entry: Entry): 'ok' | 'wrong' | 'optional' =>
    entry.type === 'check'
        ? entry.check.ok
            ? 'ok'
            : 'wrong'
        : entry.setting.set
          ? 'ok'
          : entry.setting.required
            ? 'wrong'
            : 'optional';

const SHOWS: Record<Show, (entry: Entry) => boolean> = {
    all: () => true,
    set: (entry) => entry.type === 'setting' && entry.setting.set,
    needed: (entry) => stateOf(entry) === 'wrong',
    optional: (entry) => stateOf(entry) === 'optional',
};

/** Settings and checks as one list, by package, what is required first. */
function entriesOf(report: ReadinessResponse): Entry[] {
    const settings = report.settings.map(
        (setting): Entry => ({
            type: 'setting',
            id: `${setting.package}:${setting.key}`,
            name: setting.key,
            pkg: setting.package,
            setting,
        }),
    );
    const checks = report.checks.map(
        (check): Entry => ({
            type: 'check',
            id: `${check.package}:check:${check.name}`,
            name: check.name,
            pkg: check.package,
            check,
        }),
    );
    const rank = (entry: Entry) => (entry.type === 'check' ? 2 : entry.setting.required ? 0 : 1);
    return [...settings, ...checks].sort(
        (a, b) => a.pkg.localeCompare(b.pkg) || rank(a) - rank(b) || a.name.localeCompare(b.name),
    );
}

export function SystemReadinessPage() {
    const { data, isPending, isFetching, error, refetch } = useReadiness();
    return (
        <div className="flex flex-col gap-8">
            <PageHeader
                title="System readiness"
                description="Every setting, binding and health check this deployment reads. Values are never shown whole."
                actions={
                    <Button variant="outline" loading={isFetching} onClick={() => void refetch()}>
                        <RefreshCw className="draw-line" />
                        Check again
                    </Button>
                }
            />
            {isPending ? (
                <SkeletonRows label="Checking the deployment" rows={5} />
            ) : error || !data ? (
                <ApiErrorDisplay
                    what="The report"
                    error={error ?? new Error('The server gave no reason.')}
                    onRetry={() => refetch()}
                />
            ) : (
                <Report report={data} />
            )}
        </div>
    );
}

function Report({ report }: { report: ReadinessResponse }) {
    const [query, setQuery] = useState('');
    const [show, setShow] = useState<Show>('all');
    const table = useRef<HTMLDivElement>(null);
    const entries = useMemo(() => entriesOf(report), [report]);
    const problems = readinessProblems(report);
    const wrong = entries.filter((entry) => stateOf(entry) === 'wrong');
    // Several packages can require one key: it is one thing to fix
    const todo = wrong.filter((entry, index) => wrong.findIndex((other) => other.name === entry.name) === index);

    const wanted = query.trim().toLowerCase();
    const shown = entries.filter(
        (entry) =>
            SHOWS[show](entry) &&
            (!wanted || entry.name.toLowerCase().includes(wanted) || entry.pkg.toLowerCase().includes(wanted)),
    );
    const groups = [...new Set(shown.map((entry) => entry.pkg))].map((pkg) => ({
        pkg,
        name: report.app.packages.find((candidate) => candidate.key === pkg)?.name ?? pkg,
        entries: shown.filter((entry) => entry.pkg === pkg),
    }));
    const pick = (next: Show) => setShow((current) => (current === next ? 'all' : next));

    return (
        <>
            <Verdict
                tone={todo.length > 0 ? 'bad' : 'plain'}
                title={readinessVerdict(problems)}
                description={
                    <>
                        {report.app.appId} in {report.app.environment}
                        {report.app.version && `, running ${versionLabel(report.app.version)}`}, with{' '}
                        {report.app.packages.length} packages
                    </>
                }
            >
                <ReadinessLine
                    entries={entries}
                    onPick={(entry) => {
                        setShow('all');
                        setQuery(entry.name);
                        table.current?.scrollIntoView({ block: 'nearest' });
                    }}
                />
            </Verdict>

            {todo.length > 0 && (
                <PageSection title="Put right first" description="What each one is for, and how to set it.">
                    <ul className="flex flex-col divide-y rounded-xl border">
                        {todo.map((entry) => (
                            <Problem
                                key={entry.id}
                                entry={entry}
                                usedBy={wrong.filter((other) => other.name === entry.name).map((other) => other.pkg)}
                            />
                        ))}
                    </ul>
                </PageSection>
            )}

            <section ref={table} aria-label="Everything it reads" className="flex scroll-mt-24 flex-col gap-3">
                <StatGroup className="mb-2">
                    <Stat
                        label="Set"
                        value={report.summary.set}
                        unit={` of ${report.summary.total}`}
                        pressed={show === 'set'}
                        onClick={() => pick('set')}
                    />
                    <Stat
                        label="Need you"
                        value={wrong.length}
                        tone={wrong.length > 0 ? 'red' : undefined}
                        pressed={show === 'needed'}
                        onClick={() => pick('needed')}
                    />
                    <Stat
                        label="Optional, not set"
                        value={report.summary.optionalUnset}
                        pressed={show === 'optional'}
                        onClick={() => pick('optional')}
                    />
                </StatGroup>
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <SearchField label="Find a setting or a package" value={query} onChange={setQuery} />
                    <span className="text-sm tabular-nums text-muted-foreground" aria-live="polite">
                        {shown.length === entries.length ? `${entries.length} in all` : `${shown.length} shown`}
                    </span>
                </div>
                {groups.length === 0 ? (
                    <Empty>
                        <EmptyIcon>
                            <SearchX />
                        </EmptyIcon>
                        <EmptyTitle>Nothing matches</EmptyTitle>
                        <EmptyDescription>Search for part of a key, such as EMAIL, or a package name.</EmptyDescription>
                        <EmptyContent>
                            <Button
                                variant="outline"
                                onClick={() => {
                                    setQuery('');
                                    setShow('all');
                                }}
                            >
                                Show everything
                            </Button>
                        </EmptyContent>
                    </Empty>
                ) : (
                    <div className="overflow-hidden rounded-xl border">
                        {groups.map((group) => (
                            <section key={group.pkg} aria-label={group.name} className="border-t first:border-t-0">
                                <h3 className="flex items-baseline gap-2 bg-muted px-4 py-2 text-sm font-semibold tracking-[-0.01em]">
                                    {group.name}
                                    <span className="font-mono text-xs font-normal text-muted-foreground">
                                        {group.pkg}
                                    </span>
                                </h3>
                                <ul className="flex flex-col divide-y">
                                    {group.entries.map((entry) => (
                                        <EntryRow key={entry.id} entry={entry} />
                                    ))}
                                </ul>
                            </section>
                        ))}
                    </div>
                )}
            </section>
        </>
    );
}

/**
 * The whole report as one line: a tick for each thing, short where an optional setting is not set, red where something
 * is wrong. Pointing names a tick and pressing finds it below; the table says all of it in words.
 */
function ReadinessLine({ entries, onPick }: { entries: Entry[]; onPick: (entry: Entry) => void }) {
    const [aimed, setAimed] = useState<number | null>(null);
    const entry = aimed === null ? null : entries[aimed];
    const at = (event: React.PointerEvent<HTMLDivElement>) => {
        const box = event.currentTarget.getBoundingClientRect();
        const index = Math.floor(((event.clientX - box.left) / box.width) * entries.length);
        return Math.min(Math.max(index, 0), entries.length - 1);
    };
    return (
        <div aria-hidden="true" className="flex flex-col gap-2.5">
            <div
                className="flex h-10 cursor-pointer items-center"
                onPointerMove={(event) => setAimed(at(event))}
                onPointerLeave={() => setAimed(null)}
                onClick={() => entry && onPick(entry)}
            >
                {entries.map((candidate, index) => {
                    const state = stateOf(candidate);
                    // The ticks beside the pointer rise with it, like a string under a finger
                    const rise = aimed === null ? 0 : ([45, 24, 10][Math.abs(aimed - index)] ?? 0);
                    return (
                        <span key={candidate.id} className="flex h-full flex-1 items-center justify-center">
                            <span
                                className={cn(
                                    'w-[3px] rounded-full transition-[height,background-color] duration-fast ease-theme',
                                    state === 'ok' && 'bg-foreground',
                                    state === 'wrong' && 'bg-destructive',
                                    state === 'optional' && 'bg-input',
                                )}
                                style={{ height: `${(state === 'optional' ? 22 : 55) + rise}%` }}
                            />
                        </span>
                    );
                })}
            </div>
            <div className="flex min-h-5 flex-wrap items-center gap-x-5 gap-y-1 text-[0.8125rem] text-muted-foreground max-sm:hidden">
                {entry ? (
                    <span className="flex items-center gap-2">
                        <span className="font-mono text-foreground">{entry.name}</span>
                        {{ ok: 'in place', wrong: 'needs you', optional: 'optional, not set' }[stateOf(entry)]}
                    </span>
                ) : (
                    'One tick for each. Point at one to name it.'
                )}
            </div>
        </div>
    );
}

/** One thing to fix: what it is for, who asks for it, and the command when there is one. */
function Problem({ entry, usedBy }: { entry: Entry; usedBy: string[] }) {
    const setting = entry.type === 'setting' ? entry.setting : null;
    const command = setting && wranglerCommand(setting);
    return (
        <li className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-4">
            <div className="flex min-w-0 flex-1 basis-72 flex-col gap-1.5">
                {setting ? (
                    <EnvName className="w-fit">{entry.name}</EnvName>
                ) : (
                    <span className="font-mono text-[0.8125rem] font-medium">{entry.name}</span>
                )}
                <p className="max-w-[68ch] text-sm leading-relaxed text-muted-foreground">
                    {(entry.type === 'check' ? entry.check.detail : setting?.description) || 'No reason was given.'}{' '}
                    {setting && (
                        <span className="whitespace-nowrap">
                            Needed by {usedBy.slice(0, 3).join(', ')}
                            {usedBy.length > 3 && ` and ${usedBy.length - 3} more`}.
                        </span>
                    )}
                </p>
            </div>
            {command ? (
                <span
                    data-brand-scope="terminal"
                    className="flex min-w-0 items-center gap-1 rounded-lg border bg-background py-0.5 pl-3 pr-1 font-mono text-[0.8125rem] text-foreground"
                >
                    <span className="min-w-0 truncate">{command}</span>
                    <CopyButton value={command} label="the command" />
                </span>
            ) : setting ? (
                <span className="text-sm text-muted-foreground">
                    {setting.kind === 'binding' ? 'A binding in wrangler.jsonc' : 'A variable in wrangler.jsonc'}
                </span>
            ) : (
                <StatusChip tone="red">Failing</StatusChip>
            )}
        </li>
    );
}

function EntryRow({ entry }: { entry: Entry }) {
    const state = stateOf(entry);
    const setting = entry.type === 'setting' ? entry.setting : null;
    const command = setting && !setting.set ? wranglerCommand(setting) : null;
    return (
        <li className="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-3 gap-y-1 px-4 py-3 text-sm md:grid-cols-[1.25rem_minmax(0,1fr)_minmax(0,18rem)]">
            <span className="flex h-[22px] items-center">
                {state === 'ok' ? (
                    <Check className="size-4 text-success" aria-label="In place" />
                ) : state === 'wrong' ? (
                    <X className="size-4 text-destructive" aria-label="Needs you" />
                ) : (
                    <CircleDashed className="size-4 text-faint-foreground" aria-label="Optional, not set" />
                )}
            </span>
            <div className="flex min-w-0 flex-col gap-1">
                <span className="flex flex-wrap items-center gap-1.5">
                    {setting ? (
                        <EnvName>{entry.name}</EnvName>
                    ) : (
                        <span className="font-mono text-[0.8125rem] font-medium">{entry.name}</span>
                    )}
                    <Tag>{setting ? setting.kind : 'health check'}</Tag>
                </span>
                {setting?.description && (
                    <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">{setting.description}</p>
                )}
            </div>
            <div className="col-start-2 flex min-w-0 items-start text-[0.8125rem] text-muted-foreground md:col-start-3 md:justify-end md:text-right">
                {entry.type === 'check' ? (
                    <span className={cn('min-w-0 break-words', state === 'wrong' && 'text-destructive-text')}>
                        {entry.check.detail ?? (entry.check.ok ? 'Healthy' : 'Failing')}
                    </span>
                ) : setting?.set ? (
                    setting.preview !== undefined ? (
                        <code className="min-w-0 truncate font-mono text-xs text-foreground" title="Shown in part">
                            {setting.preview}
                        </code>
                    ) : (
                        'Set'
                    )
                ) : command ? (
                    <CopyButton value={command} label="the command" className="-my-1.5" title={command}>
                        Copy the command
                    </CopyButton>
                ) : (
                    'Not set'
                )}
            </div>
        </li>
    );
}
