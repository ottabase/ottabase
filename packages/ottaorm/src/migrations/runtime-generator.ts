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
         * of these was destructively rebuilt this run (see rebuiltTables above), the migration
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
     * Whether destructive operations (drops/renames) are allowed.
     * Default: false
     */
    allowDestructive?: boolean;

    /**
     * Optional rename mapping for tables. Example:
     * { posts: { old_col_name: 'new_col_name' } }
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

/**
 * Generate CREATE INDEX statements for a table's declared indexes (index()/uniqueIndex()).
 * Uses IF NOT EXISTS so it is idempotent and also backfills indexes onto existing tables.
 * Composite UNIQUE indexes (e.g. posts(organization_id, app_id, slug)) are emitted here —
 * the in-table generator above only covers PRIMARY KEY and UNIQUE constraints.
 */
function generateIndexStatements(table: SQLiteTable, tableNameOverride?: string): Array<{ name: string; sql: string }> {
    const config = getTableConfig(table);
    const tableName = tableNameOverride ?? config.name;
    const indexes = Object.values((config.indexes ?? {}) as Record<string, any>);
    const statements: Array<{ name: string; sql: string }> = [];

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
            sql: `CREATE ${unique}INDEX IF NOT EXISTS ${quoteIdentifier(name)} ON ${quoteIdentifier(tableName)} (${cols
                .map(quoteIdentifier)
                .join(', ')})${whereClause ? ` WHERE ${whereClause}` : ''}`,
        });
    }

    return statements;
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

/** The indexes the database has, by name. */
async function getExistingIndexes(driver: DbDriver): Promise<Set<string>> {
    return namesIn(await driver.executeRaw(`SELECT name, tbl_name FROM sqlite_master WHERE type='index'`));
}

/** The columns a table has. */
async function getTableColumns(driver: DbDriver, tableName: string): Promise<Set<string>> {
    return namesIn(await driver.executeRaw(`PRAGMA table_info(${quoteIdentifier(tableName)})`));
}

function namesIn(result: unknown): Set<string> {
    const rows = (result as { results?: unknown } | null | undefined)?.results;
    if (!Array.isArray(rows)) return new Set();
    return new Set(rows.map((row) => row?.name).filter((name): name is string => typeof name === 'string' && !!name));
}

/** What a table that exists is missing. SQLite cannot add a NOT NULL column without a DEFAULT, so those are `blocked`. */
function planColumns(
    tableName: string,
    table: SQLiteTable,
    existingColumns: Set<string>,
): { add: MigrationPlan['addColumns']; blocked: MigrationPlan['blockedColumns'] } {
    const add: MigrationPlan['addColumns'] = [];
    const blocked: MigrationPlan['blockedColumns'] = [];

    for (const col of getTableConfig(table).columns) {
        if (existingColumns.has(col.name)) continue;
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

    return { add, blocked };
}

/**
 * The statements that rebuild a table without the columns its model no longer has: create a new one, copy what both have
 * (through `renames`, old name to new), drop the old, rename the new. They run as one batch.
 */
function rebuildStatements(
    tableName: string,
    table: SQLiteTable,
    existingColumns: Set<string>,
    renames: Record<string, string>,
): string[] {
    const newTableName = `${tableName}__new`;
    const insertCols: string[] = [];
    const selectExprs: string[] = [];

    for (const { name } of getTableConfig(table).columns) {
        const renamedFrom = Object.keys(renames).find((old) => renames[old] === name);
        if (renamedFrom && existingColumns.has(renamedFrom)) {
            insertCols.push(name);
            selectExprs.push(`${quoteIdentifier(renamedFrom)} AS ${quoteIdentifier(name)}`);
        } else if (existingColumns.has(name)) {
            insertCols.push(name);
            selectExprs.push(quoteIdentifier(name));
        }
        // A column with no source is left out of the INSERT, so SQLite applies its default
    }

    return [
        // Left behind by a run that failed half way
        `DROP TABLE IF EXISTS ${quoteIdentifier(newTableName)}`,
        generateCreateTableSQL(table, newTableName),
        ...(insertCols.length > 0
            ? [
                  `INSERT INTO ${quoteIdentifier(newTableName)} (${insertCols
                      .map(quoteIdentifier)
                      .join(', ')}) SELECT ${selectExprs.join(', ')} FROM ${quoteIdentifier(tableName)}`,
              ]
            : []),
        `DROP TABLE ${quoteIdentifier(tableName)}`,
        `ALTER TABLE ${quoteIdentifier(newTableName)} RENAME TO ${quoteIdentifier(tableName)}`,
    ];
}

/** What a run would do to this database, and what it would leave alone. */
export interface MigrationPlan {
    /** Every table the code describes, by its name in the database. */
    tables: string[];
    /** Tables the database has and the code does not describe, the framework's own notes (`_ottabase_*`) among them. */
    otherTables: string[];
    createTables: { table: string; columns: string[]; sql: string }[];
    addColumns: { table: string; column: string; type: string; sql: string }[];
    createIndexes: { table: string; index: string; sql: string }[];
    /** Migrations with code of their own that have not run. What they do is in their code, not here. */
    runMigrations: string[];
    doneMigrations: string[];
    /** Columns no run can add: NOT NULL without a DEFAULT, on a table that exists. */
    blockedColumns: { table: string; column: string; type: string }[];
    /** Columns the database has and the code does not. They stay unless destructive changes are allowed. */
    leftoverColumns: { table: string; columns: string[] }[];
    /** With destructive changes allowed: the tables rebuilt without their leftover columns. Empty otherwise. */
    rebuildTables: { table: string; dropped: string[]; sql: string[] }[];
}

/**
 * Compare the database with the code and say what `autoMigrate` would do, without doing any of it. It only reads, and it
 * is the first half of `autoMigrate`, so the two cannot disagree.
 */
export async function planMigrations(config: RuntimeMigrationConfig): Promise<MigrationPlan> {
    const { driver, tables, customMigrations = [], allowDestructive = false, renameMap = {} } = config;
    const suppressed = new Set(config.suppressIndexes);
    const existingTables = await getExistingTables(driver);
    const existingIndexes = await getExistingIndexes(driver);

    const plan: MigrationPlan = {
        tables: [],
        otherTables: [],
        createTables: [],
        addColumns: [],
        createIndexes: [],
        runMigrations: [],
        doneMigrations: [],
        blockedColumns: [],
        leftoverColumns: [],
        rebuildTables: [],
    };

    for (const table of Object.values(tables)) {
        const { name: tableName, columns } = getTableConfig(table);
        // Two keys may describe one table: the first says it
        if (plan.tables.includes(tableName)) continue;
        plan.tables.push(tableName);

        if (!existingTables.has(tableName)) {
            plan.createTables.push({
                table: tableName,
                columns: columns.map((col) => col.name),
                sql: generateCreateTableSQL(table),
            });
        } else {
            const existingColumns = await getTableColumns(driver, tableName);
            const { add, blocked } = planColumns(tableName, table, existingColumns);
            plan.addColumns.push(...add);

            const wanted = new Set(columns.map((col) => col.name));
            const leftover = [...existingColumns].filter((column) => !wanted.has(column));
            if (leftover.length > 0) plan.leftoverColumns.push({ table: tableName, columns: leftover });

            if (leftover.length > 0 && allowDestructive) {
                const renames = renameMap[tableName] ?? {};
                plan.rebuildTables.push({
                    table: tableName,
                    dropped: leftover.filter((column) => !wanted.has(renames[column])),
                    sql: rebuildStatements(tableName, table, existingColumns, renames),
                });
            } else {
                // A rebuild makes these with the table, or fails out loud
                plan.blockedColumns.push(...blocked);
            }
        }

        for (const { name, sql } of generateIndexStatements(table)) {
            if (!suppressed.has(name) && !existingIndexes.has(name)) {
                plan.createIndexes.push({ table: tableName, index: name, sql });
            }
        }
    }

    plan.otherTables = [...existingTables].filter((name) => !plan.tables.includes(name));

    // A rebuild takes the table's indexes with it, the ones a migration made included: that migration runs again
    const rebuilt = new Set(plan.rebuildTables.map(({ table }) => table));
    for (const migration of customMigrations) {
        const done =
            (await isRecorded(driver, migration.name)) &&
            !(migration.affectedTables ?? []).some((table) => rebuilt.has(table));
        (done ? plan.doneMigrations : plan.runMigrations).push(migration.name);
    }

    return plan;
}

/** Whether a migration has run here. Before the first run there is no table to ask, and then none has. */
async function isRecorded(driver: DbDriver, name: string): Promise<boolean> {
    try {
        const found = await driver.executeRaw(
            `SELECT name FROM ${quoteIdentifier(MIGRATION_TABLE_NAME)} WHERE name = ?`,
            [name],
        );
        return Boolean(found?.results?.length);
    } catch (error) {
        if (error instanceof Error && /no such table/i.test(error.message)) return false;
        throw error;
    }
}

/** What a run did. */
export interface MigrationOutcome {
    tablesCreated: string[];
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
    /** `table.column`: wanted by the code and not addable, NOT NULL without a DEFAULT. */
    columnsBlocked: string[];
    customMigrationsRun: string[];
    customMigrationsSkipped: string[];
    tablesSkipped: string[];
    /** What went wrong. */
    failures: string[];
    /** `failures`, and a line for each table with columns the code no longer has and this run was not allowed to drop. */
    errors: string[];
}

/**
 * Apply schema changes automatically (like drizzle-kit push): plan, then carry out the plan. A statement that fails is
 * an entry in `errors` and does not stop the rest.
 */
export async function autoMigrate(config: RuntimeMigrationConfig): Promise<MigrationOutcome> {
    const { driver, tables, customMigrations = [], verbose = false, allowDestructive = false } = config;
    const suppressed = new Set(config.suppressIndexes);
    const log = (line: string) => {
        if (verbose) console.log(line);
    };

    const result: MigrationOutcome = {
        tablesCreated: [],
        columnsAdded: [],
        indexesEnsured: [],
        indexesCreated: [],
        tablesRebuilt: [],
        columnsDropped: [],
        columnsBlocked: [],
        customMigrationsRun: [],
        customMigrationsSkipped: [],
        tablesSkipped: [],
        failures: [],
        errors: [],
    };
    const failed = (what: string, error: unknown) => {
        const message = `${what}: ${error instanceof Error ? error.message : String(error)}`;
        result.failures.push(message);
        result.errors.push(message);
        console.error(`❌ ${message}`);
    };

    try {
        const plan = await planMigrations(config);
        const missing = new Set(plan.createTables.map(({ table }) => table));
        result.tablesSkipped = plan.tables.filter((table) => !missing.has(table));

        for (const { table, sql } of plan.createTables) {
            log(`\n🆕 Creating table: ${table}\n${sql}`);
            try {
                await driver.executeRaw(sql);
                result.tablesCreated.push(table);
            } catch (error) {
                failed(`Failed to create table ${table}`, error);
            }
        }

        for (const { table, column, sql } of plan.addColumns) {
            log(`\n➕ Adding column to ${table}\n${sql}`);
            try {
                await driver.executeRaw(sql);
                result.columnsAdded.push(`${table}.${column}`);
            } catch (error) {
                // Another run was faster: the column is there, which is all this one wanted
                if (error instanceof Error && /duplicate column name/i.test(error.message)) continue;
                failed(`Failed to alter table ${table}`, error);
            }
        }

        for (const { table, column } of plan.blockedColumns) {
            result.columnsBlocked.push(`${table}.${column}`);
            console.warn(
                `⚠️  Cannot add NOT NULL column '${column}' to existing table '${table}' without DEFAULT value\n   Add a DEFAULT value to the column definition or handle the migration manually`,
            );
        }

        if (!allowDestructive) {
            for (const { table, columns } of plan.leftoverColumns) {
                const message = `⚠️  Detected removed columns on ${table}: ${columns.join(', ')} (skipped - destructive ops disabled)`;
                console.warn(message);
                result.errors.push(message);
            }
        }

        // What a rebuild takes with it (indexes, a migration's own included) is made again below
        const rebuilt = new Set<string>();
        for (const { table, dropped, sql } of plan.rebuildTables) {
            log(`\n🗑️  Destructive changes on ${table}: ${dropped.join(', ')}\n  ${sql.join('\n  ')}`);
            try {
                if (driver.executeBatch) {
                    await driver.executeBatch(sql); // all of it or none of it
                } else {
                    console.warn(
                        '⚠️  Driver does not support executeBatch; running statements sequentially (not atomic)',
                    );
                    for (const statement of sql) await driver.executeRaw(statement);
                }
                rebuilt.add(table);
                result.tablesRebuilt.push(table);
                result.columnsDropped.push(...dropped.map((column) => `${table}.${column}`));
            } catch (error) {
                failed(`Failed destructive migration on ${table}`, error);
            }
        }

        // Every declared index: the missing ones are made, and so are those a rebuild just dropped
        const planned = new Set(plan.createIndexes.map(({ index }) => index));
        const seen = new Set<string>();
        for (const table of Object.values(tables)) {
            const tableName = getTableConfig(table).name;
            for (const { name, sql } of generateIndexStatements(table)) {
                if (seen.has(name)) continue;
                seen.add(name);
                if (suppressed.has(name)) {
                    log(`\n⏭️  Skipping suppressed index ${name} on ${tableName} (migration-owned)`);
                    continue;
                }
                if (planned.has(name) || rebuilt.has(tableName)) {
                    log(`\n🔎 Ensuring index ${name} on ${tableName}\n${sql}`);
                    try {
                        await driver.executeRaw(sql);
                    } catch (error) {
                        failed(`Failed to ensure index ${name} on ${tableName}`, error);
                        continue;
                    }
                    if (planned.has(name)) result.indexesCreated.push(`${tableName}.${name}`);
                }
                result.indexesEnsured.push(`${tableName}.${name}`);
            }
        }

        if (customMigrations.length > 0) {
            const quotedMigrationTable = quoteIdentifier(MIGRATION_TABLE_NAME);
            await driver.executeRaw(`
        CREATE TABLE IF NOT EXISTS ${quotedMigrationTable} (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL UNIQUE,
          executed_at INTEGER NOT NULL,
          driver_type TEXT DEFAULT 'd1-drizzle'
        )
      `);

            for (const migration of customMigrations) {
                const recorded = await isRecorded(driver, migration.name);
                // Its indexes went with a table this run rebuilt: `up()` is pure, idempotent DDL and runs again.
                // Asked of what was rebuilt, not of what was planned, so a rebuild that failed repeats nothing.
                const again = recorded && (migration.affectedTables ?? []).some((table) => rebuilt.has(table));
                if (recorded && !again) {
                    log(`⏭️  Skipping already executed migration: ${migration.name}`);
                    result.customMigrationsSkipped.push(migration.name);
                    continue;
                }

                log(
                    again
                        ? `\n🔧 Re-running migration after destructive rebuild: ${migration.name}`
                        : `\n🔧 Running custom migration: ${migration.name}`,
                );
                try {
                    await migration.up(driver);
                    if (!recorded) {
                        await driver.executeRaw(
                            `INSERT INTO ${quotedMigrationTable} (name, executed_at) VALUES (?, ?)`,
                            [migration.name, Date.now()],
                        );
                    }
                    result.customMigrationsRun.push(migration.name);
                } catch (error) {
                    failed(`Failed to run migration ${migration.name}`, error);
                }
            }
        }
    } catch (error) {
        failed('Auto-migration failed', error);
    }

    return result;
}

/**
 * Simplified auto-migrate that returns a summary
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
    },
): Promise<{ success: boolean; message: string; details: MigrationOutcome }> {
    const result = await autoMigrate({
        driver,
        tables,
        customMigrations,
        verbose: true,
        allowDestructive: options?.allowDestructive,
        renameMap: options?.renameMap,
        suppressIndexes: options?.suppressIndexes,
    });

    const { errors } = result;
    const totalChanges = [
        result.tablesCreated,
        result.columnsAdded,
        result.indexesCreated,
        result.tablesRebuilt,
        result.customMigrationsRun,
    ].reduce((sum, names) => sum + names.length, 0);

    return {
        success: errors.length === 0,
        message:
            errors.length > 0
                ? `Migrations completed with ${errors.length} error(s)`
                : totalChanges > 0
                  ? `Successfully applied ${totalChanges} change(s)`
                  : 'No changes detected - database is up to date',
        details: result,
    };
}
