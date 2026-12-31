/**
 * /admin/infrastructure/migrations: does the database match the code? Opening the page only asks (`dryRun`). Nothing is
 * changed until somebody presses the button, and the button says what it will do. The tables that match are one quiet
 * line; what does not match breaks it, and is the only thing here with a tone.
 */
import { RelativeTime } from '@/components/RelativeTime';
import { useApiQuery } from '@ottabase/ottaorm/client';
import {
    Alert,
    AlertDescription,
    AlertTitle,
    Button,
    Checkbox,
    cn,
    ConfirmDialog,
    Field,
    FieldDescription,
    FieldError,
    FieldLabel,
    Label,
    LoadFailed,
    PageHeader,
    PageSection,
    PasswordInput,
    Progress,
    Switch,
    Verdict,
} from '@ottabase/ui';
import { CodeBlock } from '@ottabase/ui-code-highlight';
import { Link } from '@tanstack/react-router';
import { Check, ChevronRight, RefreshCw, TriangleAlert } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { listed, some, someStart } from '../words';
import { groupTables, type ModelMeta, type TableGroup } from './database/tables';
import {
    definitionOf,
    missingIndexes,
    planSql,
    planTitle,
    renamedWords,
    runLabel,
    stepsOf,
    tablesLine,
    type MigrationPreview,
    type MigrationRun,
} from './migration-plan';

interface Refusal {
    /** What was asked for when the server said no. */
    of: 'check' | 'run';
    status: number;
    message: string;
    notes: string[];
}

const DRY_RUN_IGNORED: Refusal = {
    of: 'check',
    status: 0,
    message:
        'This server cannot check without running: it is older than this page, and it ran the migrations just now.',
    notes: [],
};

export function MigrationStatusPage() {
    const [preview, setPreview] = useState<MigrationPreview | null>(null);
    const [run, setRun] = useState<MigrationRun | null>(null);
    const [refusal, setRefusal] = useState<Refusal | null>(null);
    const [busy, setBusy] = useState<'check' | 'run' | null>('check');
    const [secret, setSecret] = useState('');
    /** The secret the server last said no to. */
    const [wrong, setWrong] = useState('');
    const [drop, setDrop] = useState(false);
    const [confirming, setConfirming] = useState(false);
    const [backedUp, setBackedUp] = useState(false);
    /** The table under the pointer, in the line or in the list of differences: it lights up in both. */
    const [aimed, setAimed] = useState<string | null>(null);
    const secretRef = useRef<HTMLInputElement>(null);

    // By fetch, not through the API client: a 401 here is about MIGRATION_SECRET, not about the session, and must not
    // send anybody to the sign-in page.
    const ask = useCallback(async (of: Refusal['of'], body: Record<string, unknown>): Promise<unknown> => {
        setBusy(of);
        setRefusal(null);
        try {
            const res = await fetch('/api/ottaorm/init', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
                credentials: 'include',
            });
            const data = (await res.json().catch(() => ({}))) as {
                error?: string;
                message?: string;
                messages?: string[];
                hint?: string;
            };
            if (res.ok) return data;
            const message = data.error || data.message || res.statusText || 'The server did not say why.';
            const notes = [...(data.messages ?? []), ...(data.hint ? [data.hint] : [])].filter((n) => n !== message);
            setRefusal({ of, status: res.status, message, notes });
        } catch (error) {
            const message = error instanceof Error ? error.message : 'The server did not answer.';
            setRefusal({ of, status: 0, message, notes: [] });
        } finally {
            setBusy(null);
        }
        return null;
    }, []);

    const check = useCallback(
        async (withSecret: string, allowDestructive: boolean) => {
            const answer = (await ask('check', {
                dryRun: true,
                ...(withSecret && { secret: withSecret }),
                ...(allowDestructive && { allowDestructive }),
            })) as MigrationPreview | null;
            if (!answer) return setWrong(withSecret);
            setWrong('');
            // A server that does not know the question has run the migrations: say so, never call the answer a plan
            if (answer.dryRun === true) setPreview(answer);
            else setRefusal(DRY_RUN_IGNORED);
        },
        [ask],
    );

    const carryOut = async () => {
        const answer = (await ask('run', {
            ...(secret && { secret }),
            // Only for a plan that showed what goes, and was confirmed
            ...(drop && deletes && { allowDestructive: true }),
        })) as MigrationRun | null;
        if (!answer) return;
        setRun(answer);
        setDrop(false);
        void check(secret, false);
    };

    useEffect(() => {
        const fromUrl = new URLSearchParams(window.location.search).get('secret') ?? '';
        if (fromUrl) setSecret(fromUrl);
        void check(fromUrl, false);
    }, [check]);

    const locked = refusal?.status === 401;
    useEffect(() => {
        if (locked) secretRef.current?.focus();
    }, [locked]);

    const { data: metadata } = useApiQuery<{ models: ModelMeta[]; total: number }>({
        entity: 'models',
        queryKey: ['metadata'],
        endpoint: '/api/ottaorm/models-metadata',
        // Only the owners' names come from here; without them the tables are one group
        queryOptions: { meta: { errorPresentation: 'inline' } },
    });
    const plan = preview?.plan;
    const groups = useMemo(() => groupTables(plan?.tables ?? [], metadata?.models), [plan, metadata]);
    const steps = preview ? stepsOf(preview) : [];
    const deletes = steps.some((step) => step.deletes);
    const label = runLabel(steps);
    const failures = run?.failures ?? [];
    const changed = Object.entries(run?.changes ?? {});
    const problems = (plan?.problems ?? []).map(({ message }) => message);
    const blocked = (plan?.blockedColumns.length ?? 0) + (plan?.blockedIndexes.length ?? 0) > 0;
    /** `table.column`: left over, and in the way of every new row. */
    const refusing = (plan?.refusingColumns ?? []).flatMap(({ table, columns }) => columns.map((c) => `${table}.${c}`));
    const settled = steps.length === 0 && !blocked && refusing.length === 0 && problems.length === 0;
    // A run says the problems again, among what failed
    const complaints = [...new Set([...failures, ...problems])];

    const start = () => {
        if (!deletes) return void carryOut();
        setBackedUp(false);
        setConfirming(true);
    };

    const answer: { title: string; tone?: 'warn' | 'bad'; text?: ReactNode; drawn?: boolean } = locked
        ? {
              title: 'The server wants its secret',
              text: (
                  <>
                      Reading the difference takes the same secret as closing it. It is the value of{' '}
                      <code className="font-mono text-[0.875em]">MIGRATION_SECRET</code>.
                  </>
              ),
          }
        : failures.length > 0
          ? {
                title: `${someStart(failures.length, 'step')} did not work`,
                tone: 'bad',
                text: changed.length > 0 ? 'The rest was done, and is listed below.' : 'Nothing was changed.',
            }
          : run && settled
            ? {
                  title: changed.length > 0 ? 'The database caught up' : 'There was nothing left to do',
                  drawn: true,
                  text: plan && tablesLine(plan),
              }
            : preview
              ? {
                    title: planTitle(preview),
                    tone: steps.length > 0 ? 'warn' : settled ? undefined : 'bad',
                    drawn: settled,
                    text:
                        problems.length > 0
                            ? 'What is wrong with the renames is below. Until it is right, no run deletes anything.'
                            : plan && tablesLine(plan),
                }
              : { title: 'Comparing the tables' };

    return (
        <div className="flex flex-col gap-8 pb-16">
            <PageHeader
                title="Migrations"
                description="The tables the code describes, next to the ones the database has. Looking changes nothing."
                actions={
                    !locked &&
                    refusal?.of !== 'check' && (
                        <Button
                            variant="outline"
                            loading={busy === 'check'}
                            disabled={busy !== null}
                            onClick={() => {
                                setRun(null);
                                void check(secret, drop);
                            }}
                        >
                            <RefreshCw className="draw-line" />
                            Check again
                        </Button>
                    )
                }
            />

            {refusal?.of === 'check' && !locked ? (
                <LoadFailed
                    what="The comparison"
                    reason={refusal.message}
                    onRetry={() => void check(secret, drop)}
                    retrying={busy === 'check'}
                >
                    {refusal.notes.length > 0 && <p>{refusal.notes.join(' ')}</p>}
                </LoadFailed>
            ) : (
                <Verdict
                    loading={!preview && !locked}
                    tone={answer.tone}
                    title={
                        <>
                            {answer.title}
                            {answer.drawn && (
                                <Check
                                    key={run?.timestamp ?? 'plan'}
                                    aria-hidden="true"
                                    className="draw-in ml-2 inline-block size-6 -translate-y-0.5 text-primary [stroke-width:2.5]"
                                />
                            )}
                        </>
                    }
                    description={answer.text}
                    actions={
                        steps.length > 0 &&
                        !locked && (
                            <Button
                                size="lg"
                                variant={deletes ? 'destructive' : 'default'}
                                loading={busy === 'run'}
                                disabled={busy !== null}
                                onClick={start}
                            >
                                {label}
                            </Button>
                        )
                    }
                >
                    {locked ? (
                        <form
                            className="max-w-sm"
                            onSubmit={(event) => {
                                event.preventDefault();
                                void check(secret, drop);
                            }}
                        >
                            <Field data-invalid={wrong !== '' && wrong === secret ? true : undefined} className="gap-2">
                                <FieldLabel htmlFor="migration-secret">Migration secret</FieldLabel>
                                <div className="flex gap-2">
                                    <PasswordInput
                                        ref={secretRef}
                                        id="migration-secret"
                                        value={secret}
                                        onChange={(event) => setSecret(event.target.value)}
                                        spellCheck={false}
                                        autoComplete="off"
                                        aria-invalid={(wrong !== '' && wrong === secret) || undefined}
                                    />
                                    <Button type="submit" loading={busy === 'check'} disabled={!secret}>
                                        Compare
                                    </Button>
                                </div>
                                {wrong !== '' && wrong === secret ? (
                                    <FieldError>That is not it.</FieldError>
                                ) : (
                                    <FieldDescription>
                                        It stays on this page and is asked for again next time.
                                    </FieldDescription>
                                )}
                            </Field>
                        </form>
                    ) : preview ? (
                        <TableLine
                            groups={groups}
                            preview={preview}
                            done={doneTables(run)}
                            aimed={aimed}
                            onAim={setAimed}
                            busy={busy !== null}
                        />
                    ) : (
                        <Progress value={null} aria-label="Comparing the tables" className="h-[3px]" />
                    )}
                </Verdict>
            )}

            {refusal?.of === 'run' && (
                <Alert variant={refusal.status === 409 ? 'warning' : 'destructive'}>
                    <TriangleAlert aria-hidden="true" />
                    <AlertTitle>{refusal.message}</AlertTitle>
                    {refusal.notes.length > 0 && <AlertDescription>{refusal.notes.join(' ')}</AlertDescription>}
                </Alert>
            )}
            {complaints.length > 0 && (
                <div
                    data-brand-scope="terminal"
                    role="alert"
                    className="overflow-x-auto rounded-xl border bg-background p-4 font-mono text-[0.8125rem] leading-relaxed text-destructive-text"
                >
                    {complaints.map((complaint) => (
                        <p key={complaint} className="break-words">
                            {complaint}
                        </p>
                    ))}
                </div>
            )}

            {changed.length > 0 && !locked && (
                <PageSection title="What this run did">
                    <dl className="flex flex-col divide-y border-y text-sm">
                        {changed.map(([kind, names]) => (
                            <DiffRow key={kind} label={kind.charAt(0).toUpperCase() + kind.slice(1)}>
                                {names.map((name) => (
                                    <DiffLine
                                        key={name}
                                        mark="done"
                                        {...(kind === 'columns renamed' ? renamedWords(name) : { name })}
                                    />
                                ))}
                            </DiffRow>
                        ))}
                    </dl>
                </PageSection>
            )}

            {preview && !locked && (steps.length > 0 || blocked) && (
                <Difference preview={preview} groups={groups} aimed={aimed} onAim={setAimed} />
            )}

            {plan && !locked && plan.leftoverColumns.length > 0 && (
                <PageSection
                    split
                    title="Left over"
                    description={`In the database and no longer in the code. ${
                        refusing.length > 0
                            ? `New rows are refused, because these must have a value: ${refusing.join(', ')}. That lasts`
                            : 'It does no harm, and it stays'
                    } until a run is told to delete it.`}
                >
                    <div className="flex max-w-xl flex-col gap-5">
                        <ul className="flex flex-col gap-1.5 font-mono text-[0.8125rem]">
                            {plan.leftoverColumns.flatMap(({ table, columns }) =>
                                columns.map((column) => (
                                    <li key={`${table}.${column}`} className="break-words">
                                        <span className="text-muted-foreground">{table}.</span>
                                        {column}
                                    </li>
                                )),
                            )}
                        </ul>
                        <p className="text-sm leading-relaxed text-muted-foreground">
                            Was one of them renamed? Name it in{' '}
                            <code className="font-mono text-[0.875em]">renameMap</code> in its package first, and the
                            next run moves its data to the new column. Once it is deleted, that data is gone.
                        </p>
                        {preview.destructive.always ? (
                            <p className="text-sm leading-relaxed text-destructive-text">
                                This server lets every run delete (
                                <code className="font-mono text-[0.875em]">MIGRATION_ALLOW_DESTRUCTIVE</code>)
                                {deletes && ', so the next one will'}.
                            </p>
                        ) : (
                            <div
                                className={cn(
                                    'flex items-start gap-3 rounded-xl border p-4 transition-colors duration-normal ease-theme',
                                    drop && 'border-destructive-line bg-destructive-soft',
                                )}
                            >
                                <Switch
                                    id="allow-destructive"
                                    checked={drop}
                                    disabled={busy !== null}
                                    onCheckedChange={(checked) => {
                                        setDrop(checked);
                                        // The plan is asked for again, so the button and the SQL say what would go
                                        void check(secret, checked);
                                    }}
                                    aria-describedby="destructive-note"
                                    className="mt-px data-[state=checked]:bg-destructive"
                                />
                                <div className="flex min-w-0 flex-col gap-1">
                                    <Label htmlFor="allow-destructive" className="leading-snug">
                                        Let the next run delete it
                                    </Label>
                                    <p
                                        id="destructive-note"
                                        className="text-[0.8125rem] leading-relaxed text-muted-foreground"
                                    >
                                        The table is rebuilt without it. What was in it is lost.
                                    </p>
                                </div>
                            </div>
                        )}
                        {preview.destructive.allowed && plan.rebuildTables.length < plan.leftoverColumns.length && (
                            <p className="text-sm leading-relaxed text-muted-foreground">
                                {problems.length > 0
                                    ? 'Nothing goes in the next run: the renames have to be right first.'
                                    : 'A table whose column is copied loses nothing in the same run, so that you can look at the rows first.'}
                            </p>
                        )}
                    </div>
                </PageSection>
            )}

            {plan && !locked && plan.doneMigrations.length > 0 && (
                <PageSection
                    split
                    title="Written by hand"
                    description="Migrations with code of their own run once, in order. These have run."
                >
                    <ol className="flex flex-col font-mono text-[0.8125rem] text-subtle-foreground">
                        {plan.doneMigrations.map((name) => (
                            <li
                                key={name}
                                className="flex items-start gap-3 border-b py-2.5 first:pt-0 last:border-b-0 last:pb-0"
                            >
                                <Check aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-success-text" />
                                <span className="min-w-0 break-words">{name}</span>
                            </li>
                        ))}
                    </ol>
                </PageSection>
            )}

            {preview && !locked && steps.length === 0 && (
                <PageSection
                    split
                    title="Run it anyway"
                    description="For when something the app starts with was deleted: a run also puts back the default brand kit and the like."
                >
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                        <Button
                            variant="outline"
                            loading={busy === 'run'}
                            disabled={busy !== null}
                            onClick={() => void carryOut()}
                        >
                            Run migrations
                        </Button>
                        <span className="text-sm text-muted-foreground">
                            Compared <RelativeTime value={preview.timestamp} />
                        </span>
                    </div>
                </PageSection>
            )}

            <ConfirmDialog
                open={confirming}
                onOpenChange={setConfirming}
                tone="destructive"
                title={`${label}?`}
                description={
                    <>
                        {listed(
                            (plan?.rebuildTables ?? []).flatMap(({ table, dropped }) =>
                                dropped.map((column) => `${table}.${column}`),
                            ),
                        )}{' '}
                        and everything in it go now. A backup in{' '}
                        <Link to="/admin/infrastructure/vault" className="link-line font-medium text-foreground">
                            Vault
                        </Link>{' '}
                        is the only way back. A column that was only renamed belongs in{' '}
                        <code className="font-mono text-[0.875em]">renameMap</code> instead.
                    </>
                }
                confirmLabel={label}
                confirmProps={{ disabled: !backedUp }}
                onConfirm={() => {
                    setConfirming(false);
                    void carryOut();
                }}
            >
                <label className="flex min-h-8 cursor-pointer items-center gap-3 text-sm">
                    <Checkbox checked={backedUp} onCheckedChange={(checked) => setBackedUp(checked === true)} />I have a
                    backup I can restore
                </label>
            </ConfirmDialog>
        </div>
    );
}

/** The tables the last run touched, from the names it reported: "posts", or "posts.subtitle". */
function doneTables(run: MigrationRun | null): ReadonlySet<string> {
    const kinds = ['tables created', 'columns renamed', 'columns added', 'columns dropped', 'indexes created'];
    return new Set(kinds.flatMap((kind) => run?.changes[kind] ?? []).map((name) => name.split('.')[0]));
}

type TableState = 'here' | 'missing' | 'short' | 'old' | 'wrong' | 'cut' | 'done';

/**
 * The database as one line: a piece of it for each table, a wider gap between owners. A table that is missing is a break
 * in the line, one that lacks a column or has one under its old name stands up, one about to lose one stands up red, as
 * does one whose rename cannot be right, and what the last run did is green. Pointing at a piece names it, pressing it
 * opens the table. The list below says the same in words.
 */
function TableLine({
    groups,
    preview: { plan },
    done,
    aimed,
    onAim,
    busy,
}: {
    groups: TableGroup[];
    preview: MigrationPreview;
    done: ReadonlySet<string>;
    aimed: string | null;
    onAim: (table: string | null) => void;
    busy: boolean;
}) {
    const missing = new Set(plan.createTables.map(({ table }) => table));
    const lacks = (table: string) =>
        [...plan.addColumns, ...plan.blockedColumns, ...missingIndexes(plan)].filter((entry) => entry.table === table)
            .length;
    const cut = new Set(plan.rebuildTables.map(({ table }) => table));
    const wrong = new Set(plan.problems.map(({ table }) => table));
    const old = new Set(plan.renameColumns.map(({ table }) => table));
    const stateOf = (table: string): TableState => {
        if (missing.has(table)) return 'missing';
        if (cut.has(table)) return 'cut';
        if (wrong.has(table)) return 'wrong';
        if (lacks(table) > 0) return 'short';
        if (old.has(table)) return 'old';
        return done.has(table) ? 'done' : 'here';
    };
    const owner = aimed && groups.find((group) => group.tables.includes(aimed));
    const words: Record<TableState, string> = {
        here: 'as the code describes it',
        done: 'just put right',
        missing: 'not here yet',
        cut: 'about to lose a column',
        wrong: 'its rename needs a look',
        old: 'a column still has its old name',
        short: aimed ? `${some(lacks(aimed), 'part')} missing` : '',
    };
    let nth = 0;
    return (
        <div className={cn('transition-opacity duration-normal ease-theme', busy && 'opacity-60')}>
            <div
                aria-hidden="true"
                className="flex h-9 items-stretch gap-[clamp(3px,0.8vw,10px)]"
                onPointerLeave={() => onAim(null)}
            >
                {groups.map((group) => (
                    <div
                        key={group.label}
                        className="flex min-w-0 gap-px sm:gap-[2px]"
                        style={{ flexGrow: group.tables.length }}
                    >
                        {group.tables.map((table) => {
                            const state = stateOf(table);
                            return (
                                <Link
                                    key={table}
                                    tabIndex={-1}
                                    to="/admin/infrastructure/database"
                                    search={{ table, page: 1, perPage: 25 }}
                                    disabled={state === 'missing'}
                                    onPointerEnter={() => onAim(table)}
                                    className="flex min-w-0 flex-1 items-center"
                                >
                                    <span
                                        className={cn(
                                            'block w-full origin-left rounded-[2px] transition-[height,background-color] duration-normal ease-theme motion-safe:animate-in motion-safe:fade-in fill-mode-backwards',
                                            state === 'here' && 'h-[3px] bg-input',
                                            state === 'done' && 'h-[3px] bg-primary',
                                            (state === 'short' || state === 'old') && 'h-5 bg-warning',
                                            (state === 'cut' || state === 'wrong') && 'h-5 bg-destructive',
                                            state === 'missing' && 'h-5 border border-dashed border-warning',
                                            aimed === table && 'h-full',
                                            aimed === table && state === 'here' && 'bg-foreground',
                                        )}
                                        style={{ animationDelay: `${nth++ * 7}ms` }}
                                    />
                                </Link>
                            );
                        })}
                    </div>
                ))}
            </div>
            <p aria-hidden="true" className="mt-3 h-5 truncate text-sm text-muted-foreground max-sm:hidden">
                {aimed && owner ? (
                    <>
                        <span className="font-mono text-[0.8125rem] font-medium text-foreground">{aimed}</span>
                        {groups.length > 1 && ` in ${owner.label}`}, {words[stateOf(aimed)]}
                    </>
                ) : (
                    'One piece for each table. Point at one to name it.'
                )}
            </p>
        </div>
    );
}

/** What a run would do, table by table, and the SQL it would do it with. */
function Difference({
    preview,
    groups,
    aimed,
    onAim,
}: {
    preview: MigrationPreview;
    groups: TableGroup[];
    aimed: string | null;
    onAim: (table: string | null) => void;
}) {
    const { plan, pending } = preview;
    const indexes = missingIndexes(plan);
    const tables = plan.tables.filter((table) =>
        [
            plan.renameColumns,
            plan.addColumns,
            plan.blockedColumns,
            plan.blockedIndexes,
            plan.rebuildTables,
            indexes,
        ].some((list) => list.some((entry) => entry.table === table)),
    );
    const sql = planSql(plan);
    const statements = sql ? sql.split(';\n').length : 0;
    const ownerOf = (table: string) => (groups.length > 1 ? groups.find((g) => g.tables.includes(table))?.label : '');
    const row = (table: string) => ({
        aimed: aimed === table,
        onPointerEnter: () => onAim(table),
        onPointerLeave: () => onAim(null),
    });

    return (
        <PageSection title="The difference" description="What a run will do, table by table.">
            <dl className="flex flex-col divide-y border-y text-sm">
                {plan.createTables.map(({ table, columns }) => (
                    <DiffRow
                        key={table}
                        label={<code className="font-mono">{table}</code>}
                        note={ownerOf(table)}
                        {...row(table)}
                    >
                        <DiffLine
                            mark="add"
                            name="The whole table"
                            plain
                            detail={
                                <span className="line-clamp-2 font-mono" title={columns.join(', ')}>
                                    {columns.join(', ')}
                                </span>
                            }
                        />
                    </DiffRow>
                ))}
                {tables.map((table) => (
                    <DiffRow
                        key={table}
                        label={<code className="font-mono">{table}</code>}
                        note={ownerOf(table)}
                        {...row(table)}
                    >
                        {plan.renameColumns
                            .filter((entry) => entry.table === table)
                            .map(({ from, to, copy }) => (
                                <DiffLine
                                    key={from}
                                    mark={copy ? 'copy' : 'rename'}
                                    name={from}
                                    detail={
                                        copy ? (
                                            <>
                                                is copied to <code className="font-mono text-foreground">{to}</code>,
                                                into the rows where that is still empty. The old column stays for now.
                                            </>
                                        ) : (
                                            <>
                                                becomes <code className="font-mono text-foreground">{to}</code>, with
                                                its data
                                            </>
                                        )
                                    }
                                />
                            ))}
                        {plan.addColumns
                            .filter((entry) => entry.table === table)
                            .map(({ column, sql: statement }) => (
                                <DiffLine
                                    key={column}
                                    mark="add"
                                    name={column}
                                    detail={<code className="font-mono">{definitionOf(statement)}</code>}
                                />
                            ))}
                        {plan.rebuildTables
                            .filter((entry) => entry.table === table)
                            .flatMap(({ dropped, lost }) => [
                                ...dropped.map((name) => ({ name, detail: 'deleted, with what is in it' })),
                                ...lost.map((name) => ({ name, detail: 'names a deleted column, so it goes too' })),
                            ])
                            .map((line) => (
                                <DiffLine key={line.name} mark="drop" {...line} />
                            ))}
                        {plan.blockedColumns
                            .filter((entry) => entry.table === table)
                            .map(({ column }) => (
                                <DiffLine
                                    key={column}
                                    mark="blocked"
                                    name={column}
                                    detail="must have a value and has no default, so the rows that exist would have none. Give it a default in the model, or write a migration."
                                />
                            ))}
                        {indexes
                            .filter((entry) => entry.table === table)
                            .map(({ index }) => (
                                <DiffLine key={index} mark="add" name={index} detail="index" />
                            ))}
                        {plan.blockedIndexes
                            .filter((entry) => entry.table === table)
                            .map(({ index, missing }) => (
                                <DiffLine
                                    key={index}
                                    mark="blocked"
                                    name={index}
                                    detail={`index on ${listed(missing)}, which is not there`}
                                />
                            ))}
                    </DiffRow>
                ))}
                {plan.runMigrations.length > 0 && (
                    <DiffRow label="Written by hand" note="Code of their own: read it before you run it.">
                        {plan.runMigrations.map((name) => (
                            <DiffLine key={name} mark="add" name={name} />
                        ))}
                    </DiffRow>
                )}
                {pending.tasks.length > 0 && (
                    <DiffRow label="Scheduled tasks" note="They start with the next minute.">
                        {pending.tasks.map((name) => (
                            <DiffLine key={name} mark="add" name={name} />
                        ))}
                    </DiffRow>
                )}
                {pending.packages.length > 0 && (
                    <DiffRow label="Packages" note="What they do when they arrive.">
                        {pending.packages.map(({ key, name, from, to }) => (
                            <DiffLine
                                key={key}
                                mark="add"
                                name={name}
                                plain
                                detail={from ? `${from} to ${to}` : `${to}, new here`}
                            />
                        ))}
                    </DiffRow>
                )}
            </dl>
            {statements > 0 && (
                <details className="group mt-5 text-sm">
                    <summary className="flex min-h-8 w-fit cursor-pointer list-none items-center gap-1.5 rounded-sm text-muted-foreground transition-colors duration-fast ease-theme hover:text-foreground [&::-webkit-details-marker]:hidden">
                        <ChevronRight
                            aria-hidden="true"
                            className="size-4 transition-transform duration-normal ease-theme group-open:rotate-90"
                        />
                        Read the SQL, {some(statements, 'statement')}
                    </summary>
                    <CodeBlock code={sql} language="sql" maxHeight="26rem" className="mt-3" />
                </details>
            )}
        </PageSection>
    );
}

function DiffRow({
    label,
    note,
    aimed,
    children,
    ...props
}: {
    label: ReactNode;
    note?: string;
    aimed?: boolean;
    children: ReactNode;
    onPointerEnter?: () => void;
    onPointerLeave?: () => void;
}) {
    return (
        <div
            className={cn(
                'grid gap-x-10 gap-y-2 py-4 transition-colors duration-fast ease-theme sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]',
                aimed && 'bg-muted/60 shadow-[-12px_0_0_hsl(var(--muted)/0.6),12px_0_0_hsl(var(--muted)/0.6)]',
            )}
            {...props}
        >
            <dt className="min-w-0">
                <span className="block truncate font-medium">{label}</span>
                {note && <span className="block text-[0.8125rem] text-muted-foreground">{note}</span>}
            </dt>
            <dd className="m-0 min-w-0">
                <ul className="flex flex-col gap-1.5">{children}</ul>
            </dd>
        </div>
    );
}

const MARKS = {
    add: { sign: '+', word: 'Add', className: 'text-success-text' },
    rename: { sign: '→', word: 'Rename', className: 'text-foreground' },
    copy: { sign: '→', word: 'Copy', className: 'text-foreground' },
    drop: { sign: '−', word: 'Delete', className: 'text-destructive-text' },
    blocked: { sign: '!', word: 'Cannot add', className: 'text-destructive-text' },
    done: { sign: null, word: 'Done', className: 'text-success-text' },
};

function DiffLine({
    mark,
    name,
    plain,
    detail,
}: {
    mark: keyof typeof MARKS;
    name: string;
    /** Words, not a name somebody would copy. */
    plain?: boolean;
    detail?: ReactNode;
}) {
    const { sign, word, className } = MARKS[mark];
    return (
        <li className="grid grid-cols-[1rem_minmax(0,1fr)] gap-x-2">
            <span className={cn('flex h-[1.375rem] items-center justify-center font-mono font-semibold', className)}>
                {sign ?? <Check className="draw-in size-3.5" aria-hidden="true" />}
                <span className="sr-only">{word}</span>
            </span>
            <span className="flex min-w-0 flex-wrap items-baseline gap-x-3 leading-[1.375rem]">
                <span className={cn('break-all', plain ? 'break-words' : 'font-mono text-[0.8125rem]')}>{name}</span>
                {detail && (
                    <span className="min-w-0 max-w-[62ch] text-[0.8125rem] text-muted-foreground">{detail}</span>
                )}
            </span>
        </li>
    );
}
