// ============================================================
// OttaORM - Runtime Migration Generator
// ============================================================
//
// This module provides runtime migration generation that works
// directly in API routes without requiring Drizzle Kit CLI.
//
// It uses Drizzle's built-in schema introspection and diff logic
// to automatically detect and apply schema changes.
// ============================================================

import { type DbDriver } from '@ottabase/db/drizzle';
import type { SQL } from 'drizzle-orm';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';
import { getTableConfig, SQLiteSyncDialect } from 'drizzle-orm/sqlite-core';

const sqliteDialect = new SQLiteSyncDialect();

/**
 * Render a partial index's `.where(sql\`...\`)` condition to raw SQL text.
 * Every declared partial index condition today is a static column-vs-NULL check
 * (see Post/PostCategory/PostTag/PostSeries schemas), so it compiles with no bind
 * params; a condition that DOES need params can't be safely inlined into a DDL
 * statement, so it is dropped (with a warning) rather than emitting broken SQL.
 */
function renderIndexWhere(where: SQL | undefined, indexName: string): string | null {
    if (!where) return null;
    const { sql, params } = sqliteDialect.sqlToQuery(where);
    if (params.length > 0) {
        console.warn(`Index "${indexName}" has a parameterized WHERE clause, which DDL cannot bind — dropping it.`);
        return null;
    }
    return sql;
}

/**
 * Migration tracking table name constant
 */
const MIGRATION_TABLE_NAME = '_ottabase_migrations';

/**
 * Escape single quotes in string values for SQL
 */
function escapeSQLString(value: string): string {
    return value.replace(/'/g, "''");
}

/**
 * Quote SQLite identifier (table name, column name, etc.)
 */
function quoteIdentifier(identifier: string): string {
    if (typeof identifier !== 'string') {
        throw new TypeError('quoteIdentifier: identifier must be a string');
    }
    return `"${identifier.replace(/"/g, '""')}"`;
}

export interface RuntimeMigrationConfig {
    /**
     * Database driver
     */
    driver: DbDriver;

    /**
     * All table schemas (from Models)
     */
    tables: Record<string, SQLiteTable>;

    /**
     * Include custom SQL migrations
     */
    customMigrations?: Array<{
        name: string;
        up: (db: DbDriver) => Promise<void>;
        down?: (db: DbDriver) => Promise<void>;
        /**
         * Tables this migration's `up()` creates/modifies indexes or constraints on. When ANY
         * of these was destructively rebuilt this run, the migration
         * re-runs even if already recorded — so `up()` MUST be side-effect-free to repeat (pure
         * idempotent DDL like the ottablog org-mode index swap, never a one-time data mutation).
         */
        affectedTables?: string[];
    }>;

    /**
     * Enable verbose logging
     */
    verbose?: boolean;
    /**
     * Whether a column that left its model may be deleted, with its data.
     * Default: false
     */
    allowDestructive?: boolean;

    /**
     * Columns that got a new name: table name, old column name, new column name (as in the database).
     * Example: { posts: { old_col_name: 'new_col_name' } }
     * The data moves with the column, and a rename does not need `allowDestructive`.
     */
    renameMap?: Record<string, Record<string, string>>;

    /**
     * Index names the ensure step must NOT (re)create, even though the Drizzle
     * schema declares them. Needed when a tracked custom migration deliberately
     * DROPS a schema-declared index (e.g. ottablog org mode swaps app-scoped
     * unique slug indexes for org-aware partials): the migration runs once, but
     * the ensure loop runs every init — without suppression it would silently
     * restore the dropped index on the next run.
     */
    suppressIndexes?: string[];
}

/**
 * Generate CREATE TABLE SQL from Drizzle table definition
 */
function generateCreateTableSQL(table: SQLiteTable, overrideName?: string): string {
    const config = getTableConfig(table);
    const tableName = overrideName ?? config.name;
    const columns = config.columns;

    const columnDefs = columns.map((col) => {
        let def = `${quoteIdentifier(col.name)} ${col.getSQLType()}`;

        // Primary key
        if (col.primary) {
            def += ' PRIMARY KEY';
        }

        // Not null
        if (col.notNull) {
            def += ' NOT NULL';
        }

        // Unique
        if (col.isUnique) {
            def += ' UNIQUE';
        }

        // Default value (simplified - Drizzle handles this via $defaultFn)
        if (col.default !== undefined && col.default !== null) {
            if (typeof col.default === 'string') {
                const escapedDefault = escapeSQLString(col.default);
                def += ` DEFAULT '${escapedDefault}'`;
            } else if (typeof col.default === 'number') {
                def += ` DEFAULT ${col.default}`;
            } else if (typeof col.default === 'boolean') {
                def += ` DEFAULT ${col.default ? 1 : 0}`;
            }
        }

        return def;
    });

    // Composite primary keys — primaryKey({ columns: [...] }) lives in config.primaryKeys,
    // NOT on individual columns (col.primary). Without emitting these, composite-key tables
    // (e.g. organization_members, user_roles, verification_tokens) are created with NO primary
    // key and therefore NO uniqueness guarantee — silently allowing duplicate rows.
    const tableConstraints: string[] = [];
    for (const pk of (config.primaryKeys ?? []) as Array<{ columns?: Array<{ name: string }> }>) {
        const cols = (pk.columns ?? []).map((c) => quoteIdentifier(c.name));
        if (cols.length > 0) tableConstraints.push(`PRIMARY KEY (${cols.join(', ')})`);
    }

    // Table-level UNIQUE constraints — unique().on(colA, colB)
    for (const uc of (config.uniqueConstraints ?? []) as Array<{ columns?: Array<{ name: string }> }>) {
        const cols = (uc.columns ?? []).map((c) => quoteIdentifier(c.name));
        if (cols.length > 0) tableConstraints.push(`UNIQUE (${cols.join(', ')})`);
    }

    const allDefs = [...columnDefs, ...tableConstraints];

    return `CREATE TABLE IF NOT EXISTS ${quoteIdentifier(tableName)} (\n  ${allDefs.join(',\n  ')}\n)`;
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Whether a piece of SQL names one of these columns. */
function mentions(sql: string, columns: string[]): boolean {
    const names = columns.map(escapeRegExp).join('|');
    return new RegExp(`(^|[^\\w$])(${names})($|[^\\w$])`, 'i').test(sql);
}

/** The SQL of an index or a trigger as the database keeps it once a column it names has a new name. */
function renamedIn(sql: string, from: string, to: string): string {
    const column = new RegExp(`(?<![\\w$'])["\`[]?${escapeRegExp(from)}["\`\\]]?(?![\\w$'])`, 'gi');
    return sql.replace(column, () => quoteIdentifier(to));
}

/**
 * Generate CREATE INDEX statements for a table's declared indexes (index()/uniqueIndex()).
 * Uses IF NOT EXISTS so it is idempotent and also backfills indexes onto existing tables.
 * Composite UNIQUE indexes (e.g. posts(organization_id, app_id, slug)) are emitted here —
 * the in-table generator above only covers PRIMARY KEY and UNIQUE constraints.
 */
function generateIndexStatements(table: SQLiteTable): Array<{ name: string; columns: string[]; sql: string }> {
    const config = getTableConfig(table);
    const indexes = Object.values((config.indexes ?? {}) as Record<string, any>);
    const statements: Array<{ name: string; columns: string[]; sql: string }> = [];

    for (const idx of indexes) {
        const cfg = idx?.config ?? idx;
        const name: string | undefined = cfg?.name;
        const cols = (cfg?.columns ?? [])
            .map((c: any) => c?.name)
            .filter((n: unknown): n is string => typeof n === 'string');
        if (!name || cols.length === 0) continue;
        const unique = cfg?.unique ? 'UNIQUE ' : '';
        // Partial index (.where(...)) — e.g. a unique slug index scoped to
        // `appId IS NULL` — MUST carry its condition into the emitted SQL, or a
        // schema-declared partial unique index silently becomes a global one.
        const whereClause = renderIndexWhere(cfg?.where, name);
        statements.push({
            name,
            // Those the index is on, and those its condition names
            columns: config.columns
                .map((col) => col.name)
                .filter((col) => cols.includes(col) || (whereClause && mentions(whereClause, [col]))),
            sql: `CREATE ${unique}INDEX IF NOT EXISTS ${quoteIdentifier(name)} ON ${quoteIdentifier(config.name)} (${cols
                .map(quoteIdentifier)
                .join(', ')})${whereClause ? ` WHERE ${whereClause}` : ''}`,
        });
    }

    return statements;
}

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** The database does not tell `Body` from `body`. */
const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** A table's columns, each with its default as the database writes it. */
type Columns = Map<string, string | null>;

/** A column's name as the table has it. */
const findColumn = (columns: Columns, name: string) => [...columns.keys()].find((column) => sameName(column, name));

/** The columns a table has and its model does not, under any case. */
function leftoverIn(table: SQLiteTable, columns: Columns): string[] {
    const wanted = getTableConfig(table).columns.map((col) => col.name);
    return [...columns.keys()].filter((column) => !wanted.some((name) => sameName(name, column)));
}

function renameIn(columns: Columns, from: string, to: string): void {
    const defaultValue = columns.get(from) ?? null;
    columns.delete(from);
    columns.set(to, defaultValue);
}

function rowsOf<Row>(result: { results?: Row[] } | null | undefined): Row[] {
    return result?.results ?? [];
}

function namesIn(result: { results?: Array<{ name?: string }> } | null | undefined): Set<string> {
    return new Set(rowsOf(result).flatMap(({ name }) => (name ? [name] : [])));
}

/**
 * The tables the database has, without the ones SQLite and Cloudflare keep there for themselves. A read that fails throws:
 * taken for "no tables", it would plan to create every one of them.
 */
async function getExistingTables(driver: DbDriver): Promise<Set<string>> {
    if (!driver.executeRaw) throw new Error('Driver does not support executeRaw - required for automated migrations');
    const names = namesIn(await driver.executeRaw(`SELECT name FROM sqlite_master WHERE type='table'`));
    return new Set([...names].filter((name) => !/^(sqlite|_cf)_/.test(name)));
}

/** The indexes the database has, by name, with the SQL that made them. */
async function getExistingIndexes(driver: DbDriver): Promise<Map<string, string>> {
    const rows = rowsOf<{ name: string; sql: string | null }>(
        await driver.executeRaw(`SELECT name, sql FROM sqlite_master WHERE type='index'`),
    );
    return new Map(rows.map(({ name, sql }) => [name, sql ?? '']));
}

/** A read that fails throws: taken for "no columns", it would hide a column that has to be renamed. */
async function getTableColumns(driver: DbDriver, tableName: string): Promise<Columns> {
    const rows = rowsOf<{ name: string; dflt_value?: string | null }>(
        await driver.executeRaw(`PRAGMA table_info(${quoteIdentifier(tableName)})`),
    );
    return new Map(rows.map(({ name, dflt_value }) => [name, dflt_value ?? null]));
}

/** Those of these columns that have to be filled in, so the database refuses every new row from code without them. */
async function mustBeFilled(driver: DbDriver, tableName: string, columns: string[]): Promise<string[]> {
    const rows = rowsOf<{ name: string; type?: string; notnull?: number; dflt_value?: string | null; pk?: number }>(
        await driver.executeRaw(`PRAGMA table_info(${quoteIdentifier(tableName)})`),
    );
    // SQLite numbers the rows itself in a lone INTEGER PRIMARY KEY
    const keys = rows.filter(({ pk }) => pk);
    const numbered = keys.length === 1 && /^integer$/i.test(keys[0].type ?? '') ? keys[0].name : undefined;
    return rows.flatMap(({ name, notnull, dflt_value }) =>
        notnull && isNoDefault(dflt_value) && name !== numbered && columns.includes(name) ? [name] : [],
    );
}

/** `DEFAULT NULL` is no default for a column that may not be empty. SQLite gives it back as it was written. */
const isNoDefault = (value?: string | null) => value == null || /^[\s(]*null[\s)]*$/i.test(value);

async function ensureMigrationTable(driver: DbDriver): Promise<void> {
    await driver.executeRaw(`
        CREATE TABLE IF NOT EXISTS ${quoteIdentifier(MIGRATION_TABLE_NAME)} (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL UNIQUE,
          executed_at INTEGER NOT NULL,
          driver_type TEXT DEFAULT 'd1-drizzle'
        )
      `);
}

/** Whether one of these is on record here. Before the first run there is no table to ask, and then none is. */
async function isRecorded(driver: DbDriver, ...names: string[]): Promise<boolean> {
    try {
        const found = await driver.executeRaw(
            `SELECT name FROM ${quoteIdentifier(MIGRATION_TABLE_NAME)} WHERE ${names.map(() => 'name = ?').join(' OR ')}`,
            names,
        );
        return rowsOf(found).length > 0;
    } catch (error) {
        if (/no such table/i.test(reason(error))) return false;
        throw error;
    }
}

/** Runs the statements as one transaction where the driver has one (D1 does). */
async function executeTogether(driver: DbDriver, statements: string[]): Promise<void> {
    if (driver.executeBatch && statements.length > 1) {
        await driver.executeBatch(statements);
        return;
    }
    if (statements.length > 1) {
        console.warn('⚠️  Driver does not support executeBatch; running statements sequentially (not atomic)');
    }
    for (const sql of statements) await driver.executeRaw(sql);
}

interface ColumnRename {
    from: string;
    to: string;
    /** Every name the column had after `from`, ending with `to`. */
    path: string[];
}

/**
 * What is recorded about a rename, next to the migrations. `rename`: it is done, so its old name may be
 * missing. `rename-copy`: the old values were copied, and must not be copied again.
 */
type RenameRecord = 'rename' | 'rename-copy';

const renameRecords = (kind: RenameRecord, tableName: string, { from, path }: ColumnRename) =>
    path.map((to) => `${kind}:${tableName}.${from}:${to}`);

function recordRenameSQL(kind: RenameRecord, tableName: string, rename: ColumnRename): string {
    const name = escapeSQLString(renameRecords(kind, tableName, rename)[rename.path.length - 1]);
    // A second copy at the same time has to fail, and roll back. Recording "done" twice is fine.
    const insert = kind === 'rename' ? 'INSERT OR IGNORE' : 'INSERT';
    return `${insert} INTO ${quoteIdentifier(MIGRATION_TABLE_NAME)} (name, executed_at) VALUES ('${name}', ${Date.now()})`;
}

/**
 * The renames of one table, each old name with the column it is called today. A column renamed twice
 * (a to b, later b to c) ends at c from either name. The name closest to today's comes first.
 * Throws when a rename cannot be right: guessing here could lose the column's data.
 */
function resolveRenames(table: SQLiteTable, renames: Record<string, string>): ColumnRename[] {
    const { name: tableName, columns } = getTableConfig(table);
    const inModel = new Set(columns.map((col) => col.name));
    const next = new Map(Object.entries(renames));

    return [...next.keys()]
        .map((from) => {
            if (inModel.has(from)) {
                throw new Error(`${tableName}.${from} is still a column of the model, so it was not renamed`);
            }
            const path: string[] = [];
            let to = from;
            while (next.has(to) && path.length <= next.size) {
                to = next.get(to)!;
                path.push(to);
            }
            if (!inModel.has(to)) {
                throw new Error(`${tableName}.${from} is renamed to "${to}", which is not a column of the model`);
            }
            return { from, to, path };
        })
        .sort((a, b) => a.path.length - b.path.length);
}

/**
 * How the data of renamed columns gets to their new names, and which old names look wrong. `columns` is changed to what
 * the table has afterwards. A column is renamed in place, so its data, constraints and indexes stay with it.
 */
async function planRenames(
    driver: DbDriver,
    table: SQLiteTable,
    renames: ColumnRename[],
    columns: Columns,
): Promise<{ steps: MigrationPlan['renameColumns']; problems: string[] }> {
    const { name: tableName, columns: modelColumns } = getTableConfig(table);
    const quotedTable = quoteIdentifier(tableName);
    const steps: MigrationPlan['renameColumns'] = [];
    const problems: string[] = [];

    // An old name the table does not have is normal once the rename is done. While the table also has a
    // column nobody knows, it is more likely a typo, and that column the one that was meant.
    const known = new Set([
        ...modelColumns.map((col) => col.name),
        ...renames.map(({ from }) => findColumn(columns, from)),
    ]);
    const unknown = [...columns.keys()].filter((column) => !known.has(column));
    for (const { from, to } of unknown.length > 0 ? renames : []) {
        // One of the names a column had is enough
        const sameColumn = renames.filter((other) => other.to === to);
        if (sameColumn.some((other) => findColumn(columns, other.from))) continue;
        const records = sameColumn.flatMap((other) => [
            ...renameRecords('rename', tableName, other),
            ...renameRecords('rename-copy', tableName, other),
        ]);
        if (await isRecorded(driver, ...records)) continue;
        problems.push(
            `the table has no column "${from}", but it has ${unknown.join(', ')}, which is not in the model. Correct the old name in renameMap, or remove the entry if that rename is done`,
        );
    }

    for (const rename of renames) {
        const { to } = rename;
        const from = findColumn(columns, rename.from);
        if (!from || from === to) continue;
        const present = findColumn(columns, to);

        if (!present || present === from) {
            steps.push({
                table: tableName,
                from,
                to,
                copy: false,
                sql: [
                    `ALTER TABLE ${quotedTable} RENAME COLUMN ${quoteIdentifier(from)} TO ${quoteIdentifier(to)}`,
                    recordRenameSQL('rename', tableName, rename),
                ],
            });
            renameIn(columns, from, to);
            continue;
        }

        // Both columns exist: an init ran before the rename was declared and added the new one, empty, or
        // an older version of the app ran after it and added the old one back. Fill the rows nothing was
        // written to since, and keep the old column. Recorded, so that a value someone clears later does
        // not come back on the next run.
        if (await isRecorded(driver, ...renameRecords('rename-copy', tableName, rename))) continue;
        // The table's name in front: D1 reads a quoted name it does not know as text, and would copy that
        const source = `${quotedTable}.${quoteIdentifier(from)}`;
        const target = `${quotedTable}.${quoteIdentifier(present)}`;
        const defaultValue = columns.get(present);
        const untouched = [`${target} IS NULL`];
        if (defaultValue != null) untouched.push(`${target} = (${defaultValue})`);
        steps.push({
            table: tableName,
            from,
            to,
            copy: true,
            sql: [
                `UPDATE ${quotedTable} SET ${quoteIdentifier(present)} = ${source} WHERE ${source} IS NOT NULL AND (${untouched.join(' OR ')})`,
                recordRenameSQL('rename-copy', tableName, rename),
            ],
        });
    }

    return { steps, problems };
}

/** What a table that exists is missing. SQLite cannot add a NOT NULL column without a DEFAULT, so those are `blocked`. */
function planColumns(
    table: SQLiteTable,
    columns: Columns,
): { add: MigrationPlan['addColumns']; blocked: MigrationPlan['blockedColumns']; problems: string[] } {
    const { name: tableName, columns: modelColumns } = getTableConfig(table);
    const add: MigrationPlan['addColumns'] = [];
    const blocked: MigrationPlan['blockedColumns'] = [];
    const problems: string[] = [];

    for (const col of modelColumns) {
        if (columns.has(col.name)) continue;
        const otherCase = findColumn(columns, col.name);
        if (otherCase) {
            problems.push(
                `it has the column ${col.name} as "${otherCase}", and one table cannot have both. Declare ${otherCase} in renameMap`,
            );
            continue;
        }
        const type = col.getSQLType();
        if (col.notNull && col.default === undefined) {
            blocked.push({ table: tableName, column: col.name, type });
            continue;
        }

        let def = `${quoteIdentifier(col.name)} ${type}`;
        if (col.default !== undefined && col.default !== null) {
            if (typeof col.default === 'string') {
                def += ` DEFAULT '${escapeSQLString(col.default)}'`;
            } else if (typeof col.default === 'number') {
                def += ` DEFAULT ${col.default}`;
            } else if (typeof col.default === 'boolean') {
                def += ` DEFAULT ${col.default ? 1 : 0}`;
            }
        }
        if (col.notNull) def += ' NOT NULL';

        add.push({
            table: tableName,
            column: col.name,
            type,
            sql: `ALTER TABLE ${quoteIdentifier(tableName)} ADD COLUMN ${def}`,
        });
    }

    return { add, blocked, problems };
}

/**
 * How a table is rebuilt with its model's columns only, copying every column the two have in common. The statements run
 * as one transaction. Indexes and triggers the model does not declare (a migration made them) are put back in it, and
 * `lost` names those that cannot be, because they name a dropped column. An index on that column itself is not worth a
 * word. `renames` are the ones that run before this: the database then writes the new name into the SQL it keeps.
 */
async function planRebuild(
    driver: DbDriver,
    table: SQLiteTable,
    columns: Columns,
    renames: MigrationPlan['renameColumns'] = [],
): Promise<{ dropped: string[]; lost: string[]; sql: string[] }> {
    const { name: tableName, columns: modelColumns } = getTableConfig(table);
    const quotedTable = quoteIdentifier(tableName);
    const newTable = quoteIdentifier(`${tableName}__new`);
    const dropped = leftoverIn(table, columns);
    // A new column without a source is left out, so that SQLite applies its default
    const shared = modelColumns.map((col) => col.name).filter((name) => findColumn(columns, name));

    const declared = new Set(generateIndexStatements(table).map(({ name }) => name));
    const attached = rowsOf<{ type: string; name: string; sql: string }>(
        await driver.executeRaw(
            `SELECT type, name, sql FROM sqlite_master WHERE tbl_name = ? AND type IN ('index', 'trigger') AND sql IS NOT NULL`,
            [tableName],
        ),
    );
    const restored: string[] = [];
    const lost: string[] = [];
    for (const { type, name, sql } of attached) {
        if (declared.has(name)) continue;
        if (!mentions(sql, dropped)) {
            restored.push(renames.reduce((text, { from, to }) => renamedIn(text, from, to), sql));
            continue;
        }
        if (type === 'index') {
            const indexed = namesIn(await driver.executeRaw(`PRAGMA index_info(${quoteIdentifier(name)})`));
            if (dropped.some((column) => indexed.has(column))) continue;
        }
        lost.push(`${type} ${name}`);
    }

    return {
        dropped,
        lost,
        sql: [
            // Left behind by a run that failed half way
            `DROP TABLE IF EXISTS ${newTable}`,
            generateCreateTableSQL(table, `${tableName}__new`),
            ...(shared.length > 0
                ? [
                      `INSERT INTO ${newTable} (${shared.map(quoteIdentifier).join(', ')}) SELECT ${shared
                          .map((name) => `${quotedTable}.${quoteIdentifier(name)}`)
                          .join(', ')} FROM ${quotedTable}`,
                  ]
                : []),
            `DROP TABLE ${quotedTable}`,
            `ALTER TABLE ${newTable} RENAME TO ${quotedTable}`,
            ...restored,
        ],
    };
}

/** What a run would do to this database, and what it would leave alone. */
export interface MigrationPlan {
    /** Every table the code describes, by its name in the database. */
    tables: string[];
    /** Tables the database has and the code does not describe, the framework's own notes (`_ottabase_*`) among them. */
    otherTables: string[];
    createTables: { table: string; columns: string[]; sql: string }[];
    /**
     * Columns whose data moves to a new name (`renameMap`): renamed in place, or, with both columns there, copied (`copy`)
     * into the rows whose new column is empty. The old column then stays for this run, whatever is allowed.
     */
    renameColumns: { table: string; from: string; to: string; copy: boolean; sql: string[] }[];
    addColumns: { table: string; column: string; type: string; sql: string }[];
    createIndexes: { table: string; index: string; sql: string }[];
    /** Indexes made before their column was there, so they hold its name as text. `createIndexes` makes them again. */
    dropIndexes: { table: string; index: string; sql: string }[];
    /** Migrations with code of their own that have not run. What they do is in their code, not here. */
    runMigrations: string[];
    doneMigrations: string[];
    /** Columns no run can add: NOT NULL without a DEFAULT, on a table that exists. */
    blockedColumns: { table: string; column: string; type: string }[];
    /** Indexes on columns the table will not have, unless a migration brings them. */
    blockedIndexes: { table: string; index: string; missing: string[] }[];
    /** Columns the database has and the code does not. They stay unless destructive changes are allowed. */
    leftoverColumns: { table: string; columns: string[] }[];
    /** Those of `leftoverColumns` that must have a value: the table refuses new rows until they are gone. */
    refusingColumns: { table: string; columns: string[] }[];
    /**
     * With destructive changes allowed: the tables rebuilt without their leftover columns, after everything else. `lost`
     * are the indexes and triggers of a migration that name such a column, and go with it.
     */
    rebuildTables: { table: string; dropped: string[]; lost: string[]; sql: string[] }[];
    /** Renames that cannot be right, in the words the run puts in `failures`. While there is one, no run deletes anything. */
    problems: { table: string; message: string }[];
}

/** The plan, and what `autoMigrate` needs beside it to carry it out. */
interface Outlook {
    plan: MigrationPlan;
    models: Map<string, SQLiteTable>;
    /** The columns of the tables that exist, as they are now. */
    columns: Map<string, Columns>;
    renames: Map<string, ColumnRename[]>;
    /** `blockedColumns`, those a rebuild would make included. */
    blocked: MigrationPlan['blockedColumns'];
}

/**
 * Compare the database with the code and say what `autoMigrate` would do, without doing any of it. It only reads, and it
 * is the first half of `autoMigrate`, so the two cannot disagree. Only a migration with code of its own can change what
 * the plan says about the columns and indexes left over.
 */
export async function planMigrations(config: RuntimeMigrationConfig): Promise<MigrationPlan> {
    return (await lookAhead(config)).plan;
}

async function lookAhead(config: RuntimeMigrationConfig): Promise<Outlook> {
    const { driver, tables, customMigrations = [], allowDestructive = false, renameMap = {} } = config;
    const suppressed = new Set(config.suppressIndexes);
    const existingTables = await getExistingTables(driver);
    const existingIndexes = await getExistingIndexes(driver);

    // Two keys may describe one table: the first says it
    const models = new Map<string, SQLiteTable>();
    for (const table of Object.values(tables)) {
        const { name } = getTableConfig(table);
        if (!models.has(name)) models.set(name, table);
    }
    const plan: MigrationPlan = {
        tables: [...models.keys()],
        otherTables: [...existingTables].filter((name) => !models.has(name)),
        createTables: [],
        renameColumns: [],
        addColumns: [],
        createIndexes: [],
        dropIndexes: [],
        runMigrations: [],
        doneMigrations: [],
        blockedColumns: [],
        blockedIndexes: [],
        leftoverColumns: [],
        refusingColumns: [],
        rebuildTables: [],
        problems: Object.keys(renameMap)
            .filter((name) => !models.has(name))
            .map((name) => ({ table: name, message: `renameMap names the table "${name}", which no model has` })),
    };
    const columns: Outlook['columns'] = new Map();
    const renames: Outlook['renames'] = new Map();
    const blocked: Outlook['blocked'] = [];
    /** The columns those tables have once the plan is carried out, but for what a rebuild drops and makes. */
    const columnsAfter: Outlook['columns'] = new Map();

    for (const [tableName, table] of models) {
        const wrong = (message: string) => plan.problems.push({ table: tableName, message });
        let renamesAreValid = true;
        try {
            const resolved = resolveRenames(table, renameMap[tableName] ?? {});
            if (resolved.length > 0) renames.set(tableName, resolved);
        } catch (error) {
            renamesAreValid = false;
            wrong(renameFailure(tableName, error));
        }

        if (!existingTables.has(tableName)) {
            plan.createTables.push({
                table: tableName,
                columns: getTableConfig(table).columns.map((col) => col.name),
                sql: generateCreateTableSQL(table),
            });
            continue;
        }

        const now = await getTableColumns(driver, tableName);
        const after = new Map(now);
        columns.set(tableName, now);
        columnsAfter.set(tableName, after);
        // Left alone: adding the new column now would split the data over two
        if (!renamesAreValid) continue;

        const moves = await planRenames(driver, table, renames.get(tableName) ?? [], after);
        plan.renameColumns.push(...moves.steps);
        moves.problems.forEach((problem) => wrong(renameFailure(tableName, problem)));

        const missing = planColumns(table, after);
        plan.addColumns.push(...missing.add);
        blocked.push(...missing.blocked);
        missing.problems.forEach((problem) => wrong(`Failed to alter table ${tableName}: ${problem}`));
        for (const { column } of missing.add) after.set(column, null);

        if (moves.steps.length > 0 || missing.add.length > 0) {
            for (const { name, columns: indexed } of generateIndexStatements(table)) {
                const absent = indexed.filter((column) => !findColumn(now, column));
                if (absent.length === 0 || !mentions(existingIndexes.get(name) ?? '', absent)) continue;
                const sql = `DROP INDEX IF EXISTS ${quoteIdentifier(name)}`;
                plan.dropIndexes.push({ table: tableName, index: name, sql });
            }
        }

        const leftover = leftoverIn(table, after);
        if (leftover.length === 0) continue;
        plan.leftoverColumns.push({ table: tableName, columns: leftover });
        const refusing = await mustBeFilled(driver, tableName, leftover);
        if (refusing.length > 0) plan.refusingColumns.push({ table: tableName, columns: refusing });
    }

    if (allowDestructive && plan.problems.length === 0) {
        for (const { table } of plan.leftoverColumns) {
            const moves = plan.renameColumns.filter((step) => step.table === table);
            // Kept until the next run, so that someone can look at the copied rows first
            if (moves.some(({ copy }) => copy)) continue;
            const model = models.get(table)!;
            const { sql, ...rebuild } = await planRebuild(driver, model, columnsAfter.get(table)!, moves);
            const indexes = generateIndexStatements(model).filter(({ name }) => !suppressed.has(name));
            plan.rebuildTables.push({ table, ...rebuild, sql: [...sql, ...indexes.map((index) => index.sql)] });
        }
    }
    const rebuilt = new Set(plan.rebuildTables.map(({ table }) => table));
    // A rebuild makes these with the table, or fails out loud
    plan.blockedColumns = blocked.filter(({ table }) => !rebuilt.has(table));

    const early = new Set(plan.dropIndexes.map(({ index }) => index));
    for (const [tableName, table] of models) {
        const there = rebuilt.has(tableName) ? undefined : columnsAfter.get(tableName);
        for (const { name, columns: indexed, sql } of generateIndexStatements(table)) {
            if (suppressed.has(name)) continue;
            const missing = there ? indexed.filter((column) => !findColumn(there, column)) : [];
            if (missing.length > 0) {
                plan.blockedIndexes.push({ table: tableName, index: name, missing });
            } else if (!existingIndexes.has(name) || early.has(name)) {
                plan.createIndexes.push({ table: tableName, index: name, sql });
            }
        }
    }

    // A rebuild takes the table's indexes with it, the ones a migration made included: that migration runs again
    for (const migration of customMigrations) {
        const done =
            (await isRecorded(driver, migration.name)) &&
            !(migration.affectedTables ?? []).some((table) => rebuilt.has(table));
        (done ? plan.doneMigrations : plan.runMigrations).push(migration.name);
    }

    return { plan, models, columns, renames, blocked };
}

const renameFailure = (tableName: string, error: unknown) =>
    `Failed to rename columns on ${tableName}: ${reason(error)}`;

/** What a run did. */
export interface MigrationOutcome {
    tablesCreated: string[];
    /** `table.old -> new`, and `(copied, old column kept)` behind it when both columns were there. */
    columnsRenamed: string[];
    /** `table.column` */
    columnsAdded: string[];
    /** `table.index`: every declared index that is there after the run, new or not. */
    indexesEnsured: string[];
    /** `table.index`: the ones that were missing before it. */
    indexesCreated: string[];
    /** Tables rebuilt without the columns the code no longer has. Only with destructive changes allowed. */
    tablesRebuilt: string[];
    /** `table.column`: dropped, with everything that was in them. */
    columnsDropped: string[];
    /** `table.column`: the code needs it and the database still lacks it, because it is NOT NULL without a DEFAULT. */
    columnsBlocked: string[];
    /** `table.column`: the code no longer has it and this run did not drop it, on purpose. No failure. */
    columnsKept: string[];
    /** `table.column`: those of `columnsKept` that must have a value, so the table refuses every new row. */
    columnsRefusing: string[];
    customMigrationsRun: string[];
    customMigrationsSkipped: string[];
    tablesSkipped: string[];
    /** The steps that went wrong. */
    failures: string[];
    /** Everything worth a look: `failures`, and a line for each table in `columnsBlocked` and in `columnsKept`. */
    errors: string[];
}

/**
 * Apply schema changes automatically (like drizzle-kit push): plan, then carry out the plan. A statement that fails is
 * an entry in `errors` and does not stop the rest.
 *
 * The order protects the data: columns are renamed, then added, then the waiting migrations run, and only then may a
 * column that left its model be deleted. If a step before that failed, nothing is deleted, because the data it was meant
 * to move is still in the old column.
 */
export async function autoMigrate(config: RuntimeMigrationConfig): Promise<MigrationOutcome> {
    const { driver, customMigrations = [], verbose = false, allowDestructive = false } = config;
    const suppressed = new Set(config.suppressIndexes);
    const log = (line: string) => {
        if (verbose) console.log(line);
    };

    const result: MigrationOutcome = {
        tablesCreated: [],
        columnsRenamed: [],
        columnsAdded: [],
        indexesEnsured: [],
        indexesCreated: [],
        tablesRebuilt: [],
        columnsDropped: [],
        columnsBlocked: [],
        columnsKept: [],
        columnsRefusing: [],
        customMigrationsRun: [],
        customMigrationsSkipped: [],
        tablesSkipped: [],
        failures: [],
        errors: [],
    };
    const fail = (message: string) => {
        // An index may be tried twice
        if (result.failures.includes(message)) return;
        result.failures.push(message);
        result.errors.push(message);
        console.error(`❌ ${message}`);
    };

    try {
        const { plan, models, columns, renames, blocked } = await lookAhead(config);
        result.tablesSkipped = [...columns.keys()];
        plan.problems.forEach(({ message }) => fail(message));
        if (renames.size > 0 || customMigrations.length > 0) await ensureMigrationTable(driver);

        /** Tables that could not be made, or have a rename that failed. Nothing more is done to them. */
        const unfinished = new Set<string>();
        for (const { table, sql } of plan.createTables) {
            log(`\n🆕 Creating table: ${table}\n${sql}`);
            try {
                await driver.executeRaw(sql);
                result.tablesCreated.push(table);
            } catch (error) {
                unfinished.add(table);
                fail(`Failed to create table ${table}: ${reason(error)}`);
            }
        }

        // D1 refuses to rename a column while an index names one that is not there, so those go in the same transaction
        const change = (table: string, statements: string[]) =>
            executeTogether(driver, [
                ...plan.dropIndexes.filter((index) => index.table === table).map(({ sql }) => sql),
                ...statements,
            ]);

        for (const { table, from, to, copy, sql } of plan.renameColumns) {
            if (unfinished.has(table)) continue;
            log(`\n✏️  ${copy ? 'Copying' : 'Renaming'} ${table}.${from} to ${to}\n${sql.join('\n')}`);
            try {
                await change(table, sql);
                if (!copy) renameIn(columns.get(table)!, from, to);
                result.columnsRenamed.push(`${table}.${from} -> ${to}${copy ? ' (copied, old column kept)' : ''}`);
            } catch (error) {
                unfinished.add(table);
                fail(renameFailure(table, error));
            }
        }

        for (const { table, column, sql } of plan.addColumns) {
            if (unfinished.has(table)) continue;
            log(`\n➕ Adding column to ${table}\n${sql}`);
            try {
                await change(table, [sql]);
                result.columnsAdded.push(`${table}.${column}`);
            } catch (error) {
                // Another run was faster: the column is there, which is all this one wanted
                if (!/duplicate column name/i.test(reason(error))) {
                    fail(`Failed to alter table ${table}: ${reason(error)}`);
                    continue;
                }
            }
            columns.get(table)!.set(column, null);
        }

        // With no unknown column left in a table, its renames are done. Recorded, so that a column which leaves the
        // model later is not taken for a mistyped old name.
        const settled = [...renames].filter(([table]) => {
            const known = new Set(getTableConfig(models.get(table)!).columns.map((col) => col.name));
            return !unfinished.has(table) && [...(columns.get(table)?.keys() ?? [])].every((name) => known.has(name));
        });
        await executeTogether(
            driver,
            settled.flatMap(([table, done]) => done.map((rename) => recordRenameSQL('rename', table, rename))),
        );

        const rebuilt = new Set<string>();
        const toMake = new Set([...plan.createIndexes, ...plan.blockedIndexes].map(({ index }) => index));
        /** Tables without a column that one of their indexes needs. A migration or a rebuild may bring it. */
        const waiting = new Set<string>();
        /** Every declared index of a table: the missing ones are made, and so are those a rebuild just dropped. */
        const ensureIndexes = async (tableName: string, { last }: { last: boolean }) => {
            const there = rebuilt.has(tableName) ? undefined : columns.get(tableName);
            for (const { name, columns: indexed, sql } of generateIndexStatements(models.get(tableName)!)) {
                if (suppressed.has(name)) {
                    log(`\n⏭️  Skipping suppressed index ${name} on ${tableName} (migration-owned)`);
                    continue;
                }
                // D1 would accept the index and store the column's name as text in it
                const missing = there ? indexed.filter((column) => !findColumn(there, column)) : [];
                if (missing.length > 0) {
                    waiting.add(tableName);
                    if (last) {
                        fail(
                            `Failed to ensure index ${name} on ${tableName}: the table has no column ${missing.join(', ')}`,
                        );
                    }
                    continue;
                }
                const entry = `${tableName}.${name}`;
                if (toMake.has(name) || rebuilt.has(tableName)) {
                    log(`\n🔎 Ensuring index ${name} on ${tableName}\n${sql}`);
                    try {
                        await driver.executeRaw(sql);
                    } catch (error) {
                        fail(`Failed to ensure index ${name} on ${tableName}: ${reason(error)}`);
                        continue;
                    }
                    if (toMake.has(name) && !result.indexesCreated.includes(entry)) result.indexesCreated.push(entry);
                }
                if (!result.indexesEnsured.includes(entry)) result.indexesEnsured.push(entry);
            }
        };
        for (const tableName of models.keys()) await ensureIndexes(tableName, { last: false });

        for (const migration of customMigrations) {
            if (await isRecorded(driver, migration.name)) {
                log(`⏭️  Skipping already executed migration: ${migration.name}`);
                result.customMigrationsSkipped.push(migration.name);
                continue;
            }
            log(`\n🔧 Running custom migration: ${migration.name}`);
            try {
                await migration.up(driver);
                await driver.executeRaw(
                    `INSERT INTO ${quoteIdentifier(MIGRATION_TABLE_NAME)} (name, executed_at) VALUES (?, ?)`,
                    [migration.name, Date.now()],
                );
                result.customMigrationsRun.push(migration.name);
            } catch (error) {
                fail(`Failed to run migration ${migration.name}: ${reason(error)}`);
            }
        }

        const keepEverything = result.failures.length > 0;
        for (const { table: tableName } of plan.leftoverColumns) {
            if (unfinished.has(tableName)) continue;
            const table = models.get(tableName)!;
            // Read again: a migration may have dropped the old columns itself
            const now = await getTableColumns(driver, tableName);
            const leftover = leftoverIn(table, now);
            const removed = leftover.join(', ');
            if (!removed) continue;

            const copied = plan.renameColumns.filter((step) => step.copy && step.table === tableName);
            if (!allowDestructive || keepEverything || copied.length > 0) {
                const message =
                    copied.length > 0
                        ? `⚠️  Copied ${copied.map(({ from }) => from).join(', ')} on ${tableName} to its new name and kept the old column. Rows that already had a new value kept it. Check them: the next destructive run deletes ${removed}`
                        : allowDestructive
                          ? `⚠️  Kept the removed columns on ${tableName}: ${removed}. Nothing is deleted while a step before it has failed`
                          : `⚠️  Detected removed columns on ${tableName}: ${removed} (skipped - destructive ops disabled). A destructive run deletes them with their data: if one was renamed and is not in renameMap yet, add it first`;
                const required = await mustBeFilled(driver, tableName, leftover);
                const refused =
                    required.length > 0
                        ? `. Until then the table refuses new rows, because ${required.join(', ')} must have a value and the code gives none`
                        : '';
                console.warn(message + refused);
                result.errors.push(message + refused);
                result.columnsKept.push(...leftover.map((column) => `${tableName}.${column}`));
                result.columnsRefusing.push(...required.map((column) => `${tableName}.${column}`));
                continue;
            }

            log(`\n🗑️  Deleting from ${tableName}: ${removed}`);
            try {
                const { dropped, lost, sql } = await planRebuild(driver, table, now);
                await executeTogether(driver, sql);
                rebuilt.add(tableName);
                result.tablesRebuilt.push(tableName);
                result.columnsDropped.push(...dropped.map((column) => `${tableName}.${column}`));
                for (const item of lost) {
                    fail(`The ${item} on ${tableName} is gone, because it names a deleted column`);
                }
            } catch (error) {
                fail(`Failed destructive migration on ${tableName}: ${reason(error)}`);
            }
        }

        for (const tableName of new Set([...rebuilt, ...waiting])) {
            if (!rebuilt.has(tableName)) columns.set(tableName, await getTableColumns(driver, tableName));
            await ensureIndexes(tableName, { last: true });
        }

        // A migration that swaps a table's declared indexes for its own has to do so again after a rebuild, also when it
        // ran for the first time just now. `up()` is pure, idempotent DDL then.
        for (const migration of customMigrations) {
            const { name, affectedTables = [] } = migration;
            if (!affectedTables.some((table) => rebuilt.has(table))) continue;
            log(`\n🔧 Re-running migration after destructive rebuild: ${name}`);
            try {
                await migration.up(driver);
                result.customMigrationsSkipped = result.customMigrationsSkipped.filter((skipped) => skipped !== name);
                if (!result.customMigrationsRun.includes(name)) result.customMigrationsRun.push(name);
            } catch (error) {
                fail(`Failed to run migration ${name}: ${reason(error)}`);
            }
        }

        for (const table of new Set(blocked.map((entry) => entry.table))) {
            if (rebuilt.has(table)) continue;
            // Read again: a migration may have added the column itself
            const now = await getTableColumns(driver, table);
            const missing = blocked.filter((entry) => entry.table === table && !findColumn(now, entry.column));
            if (missing.length === 0) continue;
            const message = `⚠️  Missing columns on ${table}: ${missing.map(({ column }) => column).join(', ')}. The code needs them, and a run cannot add a NOT NULL column without a default. Give them a .default() or add them in a custom migration`;
            console.warn(message);
            result.errors.push(message);
            result.columnsBlocked.push(...missing.map(({ column }) => `${table}.${column}`));
        }
    } catch (error) {
        fail(`Auto-migration failed: ${reason(error)}`);
    }

    return result;
}

/**
 * `autoMigrate` with a verdict. `success` says that the code can use the database now: no step failed, no column is
 * missing, and no kept column makes a table refuse new rows. Any other column the code no longer has is kept on purpose,
 * so it does not count, and the message names it. To decide whether work that only needs the tables may go on, ask
 * `details.failures`: neither kind of column is in it.
 */
export async function runAutoMigrations(
    driver: DbDriver,
    tables: Record<string, SQLiteTable>,
    customMigrations?: Array<{
        name: string;
        up: (db: DbDriver) => Promise<void>;
        affectedTables?: string[];
    }>,
    options?: {
        allowDestructive?: boolean;
        renameMap?: Record<string, Record<string, string>>;
        suppressIndexes?: string[];
        /** Log each statement as it runs. Default: true. */
        verbose?: boolean;
    },
): Promise<{ success: boolean; message: string; details: MigrationOutcome }> {
    const result = await autoMigrate({
        driver,
        tables,
        customMigrations,
        verbose: options?.verbose ?? true,
        allowDestructive: options?.allowDestructive,
        renameMap: options?.renameMap,
        suppressIndexes: options?.suppressIndexes,
    });

    const { columnsDropped, columnsBlocked, columnsKept, columnsRefusing, failures } = result;
    const totalChanges = [
        result.tablesCreated,
        result.columnsRenamed,
        result.columnsAdded,
        result.indexesCreated,
        columnsDropped,
        result.customMigrationsRun,
    ].reduce((sum, names) => sum + names.length, 0);
    const success = failures.length === 0 && columnsBlocked.length === 0 && columnsRefusing.length === 0;
    let outcome = 'No changes detected - database is up to date';
    if (failures.length > 0) outcome = `Migrations completed with ${failures.length} error(s)`;
    else if (totalChanges > 0) outcome = `${success ? 'Successfully applied' : 'Applied'} ${totalChanges} change(s)`;
    else if (!success) outcome = 'No changes made';
    const named = (label: string, columns: string[]) => (columns.length > 0 ? [`${label}: ${columns.join(', ')}`] : []);

    return {
        success,
        message: [
            outcome,
            ...named('Deleted columns', columnsDropped),
            ...named('Missing columns (NOT NULL without a default)', columnsBlocked),
            ...named('New rows are refused, because these old columns must have a value', columnsRefusing),
            ...named('Kept columns the code no longer has', columnsKept),
        ].join('. '),
        details: result,
    };
}
