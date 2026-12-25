/** What `POST /api/ottaorm/init` says it would do (`dryRun`) or did, and the words the Migrations page puts it in. */
import type { MigrationPlan } from '@ottabase/ottaorm';
import { listed, some, someStart } from '../words';

export interface MigrationPreview {
    /** The server's word that this was only a question. An answer without it is not a plan. */
    dryRun: true;
    plan: MigrationPlan;
    pending: {
        tasks: string[];
        packages: { key: string; name: string; transition: 'install' | 'upgrade'; from: string | null; to: string }[];
    };
    destructive: { allowed: boolean; always: boolean };
    timestamp: number;
}

export interface MigrationRun {
    /** What went wrong. The rest was done. */
    failures: string[];
    /** What changed, by kind, each thing by its name. Empty when there was nothing to do. */
    changes: Record<string, string[]>;
    timestamp: number;
}

/** One kind of thing a run would do, in the order a run does them. */
export interface Step {
    count: number;
    /** On a button: "add 2 columns". */
    act: string;
    /** As what is wrong now: "2 columns are missing". */
    state: string;
    deletes?: true;
}

interface StepWords {
    act: string;
    one: string;
    many?: string;
    /** [of one, of many] */
    is: [string, string];
    deletes?: true;
}

function step(count: number, { act, one, many, is, deletes }: StepWords): Step[] {
    if (count === 0) return [];
    const state = `${someStart(count, one, many)} ${count === 1 ? is[0] : is[1]}`;
    return [{ count, act: `${act} ${some(count, one, many)}`, state, ...(deletes && { deletes }) }];
}

/** Indexes on tables that are here already: a new table brings its own, which is not worth a line. */
export function missingIndexes(plan: MigrationPlan): MigrationPlan['createIndexes'] {
    const fresh = new Set(plan.createTables.map(({ table }) => table));
    return plan.createIndexes.filter(({ table }) => !fresh.has(table));
}

const MISSING: [string, string] = ['is missing', 'are missing'];

export function stepsOf({ plan, pending }: MigrationPreview): Step[] {
    const dropped = plan.rebuildTables.reduce((sum, table) => sum + table.dropped.length, 0);
    return [
        ...step(plan.createTables.length, { act: 'create', one: 'table', is: MISSING }),
        ...step(plan.addColumns.length, { act: 'add', one: 'column', is: MISSING }),
        ...step(dropped, { act: 'delete', one: 'column', is: ['is left over', 'are left over'], deletes: true }),
        ...step(missingIndexes(plan).length, { act: 'create', one: 'index', many: 'indexes', is: MISSING }),
        ...step(plan.runMigrations.length, {
            act: 'run',
            one: 'migration',
            is: ['has not run yet', 'have not run yet'],
        }),
        ...step(pending.tasks.length, {
            act: 'schedule',
            one: 'task',
            is: ['is not scheduled yet', 'are not scheduled yet'],
        }),
        ...step(pending.packages.length, {
            act: 'set up',
            one: 'package',
            is: ['is not set up yet', 'are not set up yet'],
        }),
    ];
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The button says what it will do: "Add 2 columns", "Create 1 table and add 2 columns", "Make all 14 changes". */
export function runLabel(steps: Step[]): string {
    if (steps.length === 0) return 'Run migrations';
    if (steps.length <= 2) return capital(listed(steps.map(({ act }) => act)));
    return `Make all ${steps.reduce((sum, { count }) => sum + count, 0).toLocaleString()} changes`;
}

/** The page's answer before anything has run. */
export function planTitle(preview: MigrationPreview): string {
    const steps = stepsOf(preview);
    if (steps.length === 1) return steps[0].state;
    if (steps.length > 1) {
        return `The database is ${some(
            steps.reduce((sum, { count }) => sum + count, 0),
            'step',
        )} behind the code`;
    }
    const blocked = preview.plan.blockedColumns.length;
    if (blocked > 0) return `${someStart(blocked, 'column')} cannot be added`;
    if (preview.plan.leftoverColumns.length > 0) return 'Nothing is missing';
    return 'The database matches the code';
}

/** "55 of the 57 tables belong to the code. The other 2 are Ottabase's own notes." */
export function tablesLine({ tables, createTables, otherTables }: MigrationPlan): string {
    const here = tables.length - createTables.length;
    const notes = otherTables.filter((name) => name.startsWith('_ottabase_'));
    const strays = otherTables.filter((name) => !name.startsWith('_ottabase_'));
    if (here === 0) return `The code describes ${some(tables.length, 'table')}, and none of them is here yet.`;
    if (otherTables.length === 0) return `${some(here, 'table')}, all of them in the code.`;
    const rest = [
        notes.length > 0 &&
            `${strays.length > 0 ? '' : 'the other '}${notes.length} ${notes.length === 1 ? 'holds' : 'hold'} Ottabase's own notes`,
        strays.length > 0 &&
            `${strays.length} the code does not know, and no run touches ${strays.length === 1 ? 'it' : 'them'}`,
    ].filter((part): part is string => Boolean(part));
    return `${here} of the ${here + otherTables.length} tables belong to the code; ${listed(rest)}.`;
}

/** `"views" integer DEFAULT 0 NOT NULL` from the statement that adds it: the definition, without the name. */
export const definitionOf = (sql: string) => sql.replace(/^.*? ADD COLUMN "(?:[^"]|"")*" /, '');

/** Every statement a run would make, as a script to read. Migrations with code of their own are named, not shown. */
export function planSql(plan: MigrationPlan): string {
    return [
        ...plan.createTables.map(({ sql }) => sql),
        ...plan.addColumns.map(({ sql }) => sql),
        ...plan.rebuildTables.flatMap(({ sql }) => sql),
        ...plan.createIndexes.map(({ sql }) => sql),
    ]
        .map((sql) => `${sql};`)
        .join('\n');
}
