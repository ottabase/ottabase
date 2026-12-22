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

/** Whether a piece of SQL names one of these columns. */
function mentions(sql: string, columns: string[]): boolean {
    const names = columns.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
    return new RegExp(`(^|[^\\w$])(${names})($|[^\\w$])`, 'i').test(sql);
}

/**
 * Generate CREATE INDEX statements for a table's declared indexes (index()/uniqueIndex()).
 * Uses IF NOT EXISTS so it is idempotent and also backfills indexes onto existing tables.
 * Composite UNIQUE indexes (e.g. posts(organization_id, app_id, slug)) are emitted here —
 * the in-table generator above only covers PRIMARY KEY and UNIQUE constraints.
 */
function generateIndexStatements(
    table: SQLiteTable,
    tableNameOverride?: string,
): Array<{ name: string; columns: string[]; sql: string }> {
    const config = getTableConfig(table);
    const tableName = tableNameOverride ?? config.name;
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
            sql: `CREATE ${unique}INDEX IF NOT EXISTS ${quoteIdentifier(name)} ON ${quoteIdentifier(tableName)} (${cols
                .map(quoteIdentifier)
                .join(', ')})${whereClause ? ` WHERE ${whereClause}` : ''}`,
        });
    }

    return statements;
}

/**
 * Get list of existing tables in the database. A failed read throws: taken for "no tables", it would
 * make every table look new.
 */
async function getExistingTables(driver: DbDriver): Promise<Set<string>> {
    if (!driver.executeRaw) {
        throw new Error('Driver does not support executeRaw - required for automated migrations');
    }
    // Exclude system tables (sqlite_*) and migration tracking tables (_ottabase_*)
    const result = await driver.executeRaw(`
      SELECT name FROM sqlite_master
      WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_ottabase_%'
    `);
    return namesIn(result);
}

/**
 * Get column information for an existing table. A failed read throws: taken for "no columns", it would
 * make a column that has to be renamed look like one that is not there.
 */
async function getTableColumns(driver: DbDriver, tableName: string): Promise<Set<string>> {
    return namesIn(await driver.executeRaw(`PRAGMA table_info(${quoteIdentifier(tableName)})`));
}

function namesIn(result: { results?: Array<{ name?: string }> }): Set<string> {
    return new Set((result.results ?? []).flatMap((row) => (row.name ? [row.name] : [])));
}

/**
 * Generate ALTER TABLE SQL for new columns
 */
function generateAddColumnSQL(tableName: string, table: SQLiteTable, existingColumns: Set<string>): string[] {
    const config = getTableConfig(table);
    const columns = config.columns;
    const alterStatements: string[] = [];

    for (const col of columns) {
        if (!existingColumns.has(col.name)) {
            let def = `${quoteIdentifier(col.name)} ${col.getSQLType()}`;

            // Note: SQLite has limitations on ALTER TABLE
            // We can't add NOT NULL columns without a DEFAULT value
            if (!col.notNull || col.default !== undefined) {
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

                if (col.notNull) {
                    def += ' NOT NULL';
                }

                alterStatements.push(`ALTER TABLE ${quoteIdentifier(tableName)} ADD COLUMN ${def}`);
            } else {
                console.warn(
                    `⚠️  Cannot add NOT NULL column '${col.name}' to existing table '${tableName}' without DEFAULT value`,
                );
                console.warn(`   Add a DEFAULT value to the column definition or handle the migration manually`);
            }
        }
    }

    return alterStatements;
}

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

async function isMigrationRecorded(driver: DbDriver, ...names: string[]): Promise<boolean> {
    const found = await driver.executeRaw(
        `SELECT name FROM ${quoteIdentifier(MIGRATION_TABLE_NAME)} WHERE ${names.map(() => 'name = ?').join(' OR ')}`,
        names,
    );
    return Boolean(found.results && found.results.length > 0);
}

/** Runs the statements as one transaction where the driver has one (D1 does). */
async function executeTogether(driver: DbDriver, statements: string[]): Promise<void> {
    if (driver.executeBatch) {
        await driver.executeBatch(statements);
        return;
    }
    console.warn('⚠️  Driver does not support executeBatch; running statements sequentially (not atomic)');
    for (const sql of statements) await driver.executeRaw(sql);
}

interface ColumnRename {
    from: string;
    to: string;
    /** Every name the column had after `from`, ending with `to`. */
    path: string[];
}

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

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

/** Statements that drop the declared indexes naming a column the table does not have (D1 creates those). */
function dropEarlyIndexesSQL(table: SQLiteTable, existingColumns: Set<string>): string[] {
    const present = new Set([...existingColumns].map((column) => column.toLowerCase()));
    return generateIndexStatements(table)
        .filter(({ columns }) => columns.some((column) => !present.has(column.toLowerCase())))
        .map(({ name }) => `DROP INDEX IF EXISTS ${quoteIdentifier(name)}`);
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
 * Move the data of renamed columns to their new names. Runs before new columns are added, so the
 * column itself is renamed in place: its data, constraints and indexes stay with it.
 */
async function applyRenames(
    driver: DbDriver,
    table: SQLiteTable,
    renames: ColumnRename[],
    existingColumns: Set<string>,
): Promise<{ renamed: string[]; copied: string[]; problems: string[] }> {
    const { name: tableName, columns } = getTableConfig(table);
    const quotedTable = quoteIdentifier(tableName);
    const renamed: string[] = [];
    const copied: string[] = [];
    const problems: string[] = [];
    const inDatabase = (name: string) => [...existingColumns].find((column) => sameName(column, name));

    await ensureMigrationTable(driver);

    // An old name the table does not have is normal once the rename is done. While the table also has a
    // column nobody knows, it is more likely a typo, and that column the one that was meant.
    const known = new Set([...columns.map((col) => col.name), ...renames.map(({ from }) => inDatabase(from))]);
    const unknown = [...existingColumns].filter((column) => !known.has(column));
    for (const { from, to } of unknown.length > 0 ? renames : []) {
        // One of the names a column had is enough
        const sameColumn = renames.filter((other) => other.to === to);
        if (sameColumn.some((other) => inDatabase(other.from))) continue;
        const records = sameColumn.flatMap((other) => [
            ...renameRecords('rename', tableName, other),
            ...renameRecords('rename-copy', tableName, other),
        ]);
        if (await isMigrationRecorded(driver, ...records)) continue;
        problems.push(
            `the table has no column "${from}", but it has ${unknown.join(', ')}, which is not in the model. Correct the old name in renameMap, or remove the entry if that rename is done`,
        );
    }

    for (const rename of renames) {
        const { to } = rename;
        const from = inDatabase(rename.from);
        if (!from || from === to) continue;
        const present = inDatabase(to);

        if (!present || present === from) {
            await executeTogether(driver, [
                // With such an index on the table, D1 refuses the rename
                ...dropEarlyIndexesSQL(table, existingColumns),
                `ALTER TABLE ${quotedTable} RENAME COLUMN ${quoteIdentifier(from)} TO ${quoteIdentifier(to)}`,
                recordRenameSQL('rename', tableName, rename),
            ]);
            existingColumns.delete(from);
            existingColumns.add(to);
            renamed.push(`${tableName}.${from} -> ${to}`);
            continue;
        }

        // Both columns exist: an init ran before the rename was declared and added the new one, empty, or
        // an older version of the app ran after it and added the old one back. Fill the rows nothing was
        // written to since, and keep the old column. Recorded, so that a value someone clears later does
        // not come back on the next run.
        if (await isMigrationRecorded(driver, ...renameRecords('rename-copy', tableName, rename))) continue;
        // The table's name in front: D1 reads a quoted name it does not know as text, and would copy that
        const source = `${quotedTable}.${quoteIdentifier(from)}`;
        const target = `${quotedTable}.${quoteIdentifier(present)}`;
        const { results: info = [] } = await driver.executeRaw(`PRAGMA table_info(${quotedTable})`);
        const defaultValue = info.find((column: { name: string }) => column.name === present)?.dflt_value;
        const untouched = [`${target} IS NULL`];
        if (defaultValue != null) untouched.push(`${target} = (${defaultValue})`);
        await executeTogether(driver, [
            `UPDATE ${quotedTable} SET ${quoteIdentifier(present)} = ${source} WHERE ${source} IS NOT NULL AND (${untouched.join(' OR ')})`,
            recordRenameSQL('rename-copy', tableName, rename),
        ]);
        renamed.push(`${tableName}.${from} -> ${to} (copied, old column kept)`);
        copied.push(from);
    }

    return { renamed, copied, problems };
}

/**
 * Rebuild a table with its model's columns only, copying every column the two have in common. Indexes
 * and triggers the model does not declare (a migration made them) are put back in the same transaction.
 * Returns those that were not, because they name a column that is gone. An index on that column itself
 * is not worth a word.
 */
async function rebuildTable(
    driver: DbDriver,
    table: SQLiteTable,
    existingColumns: Set<string>,
    removedColumns: string[],
): Promise<string[]> {
    const { name: tableName, columns } = getTableConfig(table);
    const newTableName = `${tableName}__new`;
    const quotedTable = quoteIdentifier(tableName);
    // A new column without a source is left out, so that SQLite applies its default.
    const shared = columns.map((col) => col.name).filter((name) => existingColumns.has(name));

    const declared = new Set(generateIndexStatements(table).map(({ name }) => name));
    const { results: attached = [] } = await driver.executeRaw(
        `SELECT type, name, sql FROM sqlite_master WHERE tbl_name = ? AND type IN ('index', 'trigger') AND sql IS NOT NULL`,
        [tableName],
    );
    const own = (attached as Array<{ type: string; name: string; sql: string }>).filter(
        ({ name }) => !declared.has(name),
    );
    const restored = own.filter(({ sql }) => !mentions(sql, removedColumns));

    const lost: string[] = [];
    for (const { type, name } of own.filter((item) => !restored.includes(item))) {
        if (type === 'index') {
            const indexed = namesIn(await driver.executeRaw(`PRAGMA index_info(${quoteIdentifier(name)})`));
            if (removedColumns.some((column) => indexed.has(column))) continue;
        }
        lost.push(`${type} ${name}`);
    }

    await executeTogether(driver, [
        // Left over from a run that failed
        `DROP TABLE IF EXISTS ${quoteIdentifier(newTableName)}`,
        generateCreateTableSQL(table, newTableName),
        ...(shared.length > 0
            ? [
                  `INSERT INTO ${quoteIdentifier(newTableName)} (${shared.map(quoteIdentifier).join(', ')}) SELECT ${shared
                      .map((name) => `${quotedTable}.${quoteIdentifier(name)}`)
                      .join(', ')} FROM ${quotedTable}`,
              ]
            : []),
        `DROP TABLE ${quotedTable}`,
        `ALTER TABLE ${quoteIdentifier(newTableName)} RENAME TO ${quotedTable}`,
        ...restored.map(({ sql }) => sql),
    ]);
    return lost;
}

/**
 * Apply schema changes automatically (like drizzle-kit push).
 *
 * The order protects the data: columns are renamed, then added, then the waiting migrations run, and
 * only then may a column that left its model be deleted. If one of those steps failed, nothing is
 * deleted, because the data it was meant to move is still in the old column.
 */
export async function autoMigrate(config: RuntimeMigrationConfig): Promise<{
    tablesCreated: string[];
    columnsAdded: string[];
    columnsRenamed: string[];
    columnsDropped: string[];
    indexesEnsured: string[];
    customMigrationsRun: string[];
    customMigrationsSkipped: string[];
    tablesSkipped: string[];
    errors: string[];
}> {
    const {
        driver,
        tables,
        customMigrations = [],
        verbose = false,
        allowDestructive = false,
        renameMap = {},
        suppressIndexes = [],
    } = config;
    const suppressedIndexNames = new Set(suppressIndexes);
    // Tables with columns their model no longer has. Looked at again once the migrations have run.
    const tablesWithLeftovers: SQLiteTable[] = [];
    // A change to a column or a migration failed, so the data it moves may still be in a column we would delete.
    let keepEverything = false;
    // Columns this run copied to a new name. Kept until the next run, so that someone can look first.
    const copiedColumns = new Map<string, string[]>();
    // The columns of the tables that already existed, as this run leaves them
    const columnsNow = new Map<string, Set<string>>();

    const result = {
        tablesCreated: [] as string[],
        columnsAdded: [] as string[],
        columnsRenamed: [] as string[],
        columnsDropped: [] as string[],
        indexesEnsured: [] as string[],
        customMigrationsRun: [] as string[],
        customMigrationsSkipped: [] as string[],
        tablesSkipped: [] as string[],
        errors: [] as string[],
    };

    try {
        // Get existing tables
        const existingTables = await getExistingTables(driver);

        if (verbose) {
            console.log('📊 Existing tables:', Array.from(existingTables));
        }

        const modelTables = new Set(Object.values(tables).map((table) => getTableConfig(table).name));
        for (const tableName of Object.keys(renameMap)) {
            if (modelTables.has(tableName)) continue;
            keepEverything = true;
            const errorMsg = `renameMap names the table "${tableName}", which no model has`;
            result.errors.push(errorMsg);
            console.error(`❌ ${errorMsg}`);
        }
        const failRenames = (tableName: string, reason: string) => {
            keepEverything = true;
            const errorMsg = `Failed to rename columns on ${tableName}: ${reason}`;
            result.errors.push(errorMsg);
            console.error(`❌ ${errorMsg}`);
        };

        // With no unknown column left in a table, its renames are done. Recorded, so that a column which
        // leaves the model later is not taken for a mistyped old name.
        const settleRenames = async (tableName: string, renames: ColumnRename[]) => {
            if (renames.length === 0) return;
            await ensureMigrationTable(driver);
            for (const rename of renames) {
                await driver.executeRaw(recordRenameSQL('rename', tableName, rename));
            }
        };

        // Process each table from Models
        for (const table of Object.values(tables)) {
            const config = getTableConfig(table);
            const tableName = config.name;
            let renames: ColumnRename[] = [];
            let renamesAreValid = true;
            try {
                renames = resolveRenames(table, renameMap[tableName] ?? {});
            } catch (error: any) {
                renamesAreValid = false;
                failRenames(tableName, error.message);
            }

            if (!existingTables.has(tableName)) {
                // Create new table
                const createSQL = generateCreateTableSQL(table);

                if (verbose) {
                    console.log(`\n🆕 Creating table: ${tableName}`);
                    console.log(createSQL);
                }

                try {
                    await driver.executeRaw(createSQL);
                    result.tablesCreated.push(tableName);
                    await settleRenames(tableName, renames);
                } catch (error: any) {
                    const errorMsg = `Failed to create table ${tableName}: ${error.message}`;
                    result.errors.push(errorMsg);
                    console.error(`❌ ${errorMsg}`);
                }
            } else {
                // Track as skipped (already exists)
                result.tablesSkipped.push(tableName);

                const existingColumns = await getTableColumns(driver, tableName);
                columnsNow.set(tableName, existingColumns);

                // Leave a table alone if a rename on it fails: adding the new column now would split its data
                // over two. A wrong old name is reported, but does not hold up the rest.
                if (!renamesAreValid) continue;
                if (renames.length > 0) {
                    try {
                        const outcome = await applyRenames(driver, table, renames, existingColumns);
                        if (outcome.copied.length > 0) copiedColumns.set(tableName, outcome.copied);
                        result.columnsRenamed.push(...outcome.renamed);
                        outcome.problems.forEach((problem) => failRenames(tableName, problem));
                        if (verbose) outcome.renamed.forEach((entry) => console.log(`\n✏️  Renamed ${entry}`));
                    } catch (error: any) {
                        failRenames(tableName, error.message);
                        continue;
                    }
                }

                // Check for new columns
                const alterStatements = generateAddColumnSQL(tableName, table, existingColumns);

                let dropIndexes = dropEarlyIndexesSQL(table, existingColumns);

                for (const alterSQL of alterStatements) {
                    if (verbose) {
                        console.log(`\n➕ Adding column to ${tableName}`);
                        console.log(alterSQL);
                    }

                    try {
                        // An index made before its column was there holds text, not the column's values
                        if (dropIndexes.length > 0) await executeTogether(driver, [...dropIndexes, alterSQL]);
                        else await driver.executeRaw(alterSQL);
                        dropIndexes = [];
                        // Extract column name from ALTER TABLE ... ADD COLUMN statement
                        const columnMatch = alterSQL.match(
                            /ADD\s+COLUMN\s+("(?:""|[^"])*"|`(?:``|[^`])*`|\[(?:\]\]|[^\]])*\]|\S+)/i,
                        );
                        const rawColumnName = columnMatch?.[1];
                        let cleanedColumnName = 'unknown_column';

                        if (rawColumnName) {
                            // Remove quotes/brackets and unescape internal doubled characters
                            if (rawColumnName.startsWith('"') && rawColumnName.endsWith('"')) {
                                // Double-quoted identifier: "" inside becomes "
                                cleanedColumnName = rawColumnName.slice(1, -1).replace(/""/g, '"');
                            } else if (rawColumnName.startsWith('`') && rawColumnName.endsWith('`')) {
                                // Backtick-quoted identifier: `` inside becomes `
                                cleanedColumnName = rawColumnName.slice(1, -1).replace(/``/g, '`');
                            } else if (rawColumnName.startsWith('[') && rawColumnName.endsWith(']')) {
                                // Bracket-quoted identifier: ]] inside becomes ]
                                cleanedColumnName = rawColumnName.slice(1, -1).replace(/]]/g, ']');
                            } else {
                                cleanedColumnName = rawColumnName;
                            }
                        }
                        result.columnsAdded.push(`${tableName}.${cleanedColumnName}`);
                        existingColumns.add(cleanedColumnName);
                    } catch (error: any) {
                        keepEverything = true;
                        const errorMsg = `Failed to alter table ${tableName}: ${error.message}`;
                        result.errors.push(errorMsg);
                        console.error(`❌ ${errorMsg}`);
                    }
                }
                // Columns in the database that the model no longer has
                const desiredColumns = new Set(config.columns.map((c) => c.name));
                if ([...existingColumns].some((c) => !desiredColumns.has(c))) {
                    tablesWithLeftovers.push(table);
                } else {
                    await settleRenames(tableName, renames);
                }
            }
        }

        // Tables without a column that one of their indexes needs. Tried again at the end, since a
        // migration or a rebuild may add it.
        const waitingForColumns = new Set<SQLiteTable>();
        // Declared indexes. Idempotent (IF NOT EXISTS), so this also backfills indexes onto tables that
        // already existed, and restores them after a rebuild (which takes a table's indexes with it).
        const ensureIndexes = async (table: SQLiteTable, reportMissing: boolean) => {
            const tableName = getTableConfig(table).name;
            const present = columnsNow.get(tableName);
            for (const { name, columns, sql } of generateIndexStatements(table)) {
                if (suppressedIndexNames.has(name)) {
                    if (verbose) {
                        console.log(`\n⏭️  Skipping suppressed index ${name} on ${tableName} (migration-owned)`);
                    }
                    continue;
                }
                // D1 would accept the index and store the column's name as text in it
                const missing = present
                    ? columns.filter((column) => ![...present].some((c) => sameName(c, column)))
                    : [];
                if (missing.length > 0) {
                    waitingForColumns.add(table);
                    if (reportMissing) {
                        const errorMsg = `Failed to ensure index ${name} on ${tableName}: the table has no column ${missing.join(', ')}`;
                        result.errors.push(errorMsg);
                        console.error(`❌ ${errorMsg}`);
                    }
                    continue;
                }
                if (verbose) {
                    console.log(`\n🔎 Ensuring index ${name} on ${tableName}`);
                    console.log(sql);
                }
                try {
                    await driver.executeRaw(sql);
                    const entry = `${tableName}.${name}`;
                    if (!result.indexesEnsured.includes(entry)) result.indexesEnsured.push(entry);
                } catch (error: any) {
                    const errorMsg = `Failed to ensure index ${name} on ${tableName}: ${error.message}`;
                    result.errors.push(errorMsg);
                    console.error(`❌ ${errorMsg}`);
                }
            }
        };
        for (const table of Object.values(tables)) await ensureIndexes(table, false);

        // Run custom migrations
        if (customMigrations.length > 0) {
            await ensureMigrationTable(driver);

            for (const migration of customMigrations) {
                if (await isMigrationRecorded(driver, migration.name)) {
                    if (verbose) {
                        console.log(`⏭️  Skipping already executed migration: ${migration.name}`);
                    }
                    result.customMigrationsSkipped.push(migration.name);
                    continue;
                }

                if (verbose) console.log(`\n🔧 Running custom migration: ${migration.name}`);
                try {
                    await migration.up(driver);
                    await driver.executeRaw(
                        `INSERT INTO ${quoteIdentifier(MIGRATION_TABLE_NAME)} (name, executed_at) VALUES (?, ?)`,
                        [migration.name, Date.now()],
                    );
                    result.customMigrationsRun.push(migration.name);
                } catch (error: any) {
                    keepEverything = true;
                    const errorMsg = `Failed to run migration ${migration.name}: ${error.message}`;
                    result.errors.push(errorMsg);
                    console.error(`❌ ${errorMsg}`);
                }
            }
        }

        // Delete the columns that left their models, last (see above)
        const rebuiltTables = new Set<string>();
        for (const table of tablesWithLeftovers) {
            const { name: tableName, columns } = getTableConfig(table);
            // Read again: this run added columns to copy, and a migration may have dropped the old ones itself.
            const existingColumns = await getTableColumns(driver, tableName);
            const desiredColumns = new Set(columns.map((c) => c.name));
            const removedColumns = [...existingColumns].filter((c) => !desiredColumns.has(c));
            if (removedColumns.length === 0) continue;

            const copied = copiedColumns.get(tableName);
            if (!allowDestructive || keepEverything || copied) {
                const columnList = removedColumns.join(', ');
                const msg = copied
                    ? `⚠️  Copied ${copied.join(', ')} on ${tableName} to its new name and kept the old column. Rows that already had a new value kept it. Check them: the next destructive run deletes ${columnList}`
                    : allowDestructive
                      ? `⚠️  Kept the removed columns on ${tableName}: ${columnList}. Nothing is deleted while a change to a column or a migration has failed`
                      : `⚠️  Detected removed columns on ${tableName}: ${columnList} (skipped - destructive ops disabled). A destructive run deletes them with their data: if one was renamed and is not in renameMap yet, add it first`;
                console.warn(msg);
                result.errors.push(msg);
                continue;
            }

            if (verbose) console.log(`\n🗑️  Deleting from ${tableName}: ${removedColumns.join(', ')}`);
            try {
                const lost = await rebuildTable(driver, table, existingColumns, removedColumns);
                rebuiltTables.add(tableName);
                columnsNow.delete(tableName);
                waitingForColumns.delete(table);
                for (const item of lost) {
                    const errorMsg = `The ${item} on ${tableName} is gone, because it names a deleted column`;
                    result.errors.push(errorMsg);
                    console.error(`❌ ${errorMsg}`);
                }
                result.columnsDropped.push(...removedColumns.map((column) => `${tableName}.${column}`));
            } catch (error: any) {
                const errorMsg = `Failed destructive migration on ${tableName}: ${error.message}`;
                result.errors.push(errorMsg);
                console.error(`❌ ${errorMsg}`);
                continue;
            }
            await ensureIndexes(table, true);
        }
        for (const table of waitingForColumns) {
            const { name: tableName } = getTableConfig(table);
            columnsNow.set(tableName, await getTableColumns(driver, tableName));
            await ensureIndexes(table, true);
        }

        // A migration that swaps a table's declared indexes for its own has to do so again after a
        // rebuild, also when it ran for the first time just now.
        for (const migration of customMigrations) {
            if (!(migration.affectedTables ?? []).some((name) => rebuiltTables.has(name))) continue;
            if (verbose) console.log(`\n🔧 Re-running migration after destructive rebuild: ${migration.name}`);
            try {
                await migration.up(driver);
                result.customMigrationsSkipped = result.customMigrationsSkipped.filter((n) => n !== migration.name);
                if (!result.customMigrationsRun.includes(migration.name)) {
                    result.customMigrationsRun.push(migration.name);
                }
            } catch (error: any) {
                const errorMsg = `Failed to run migration ${migration.name}: ${error.message}`;
                result.errors.push(errorMsg);
                console.error(`❌ ${errorMsg}`);
            }
        }
    } catch (error: any) {
        const errorMsg = `Auto-migration failed: ${error.message}`;
        result.errors.push(errorMsg);
        console.error(`❌ ${errorMsg}`);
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
): Promise<{
    success: boolean;
    message: string;
    details: {
        tablesCreated: string[];
        columnsAdded: string[];
        columnsRenamed: string[];
        columnsDropped: string[];
        indexesEnsured: string[];
        customMigrationsRun: string[];
        customMigrationsSkipped: string[];
        tablesSkipped: string[];
        errors: string[];
    };
}> {
    const result = await autoMigrate({
        driver,
        tables,
        customMigrations,
        verbose: true,
        allowDestructive: options?.allowDestructive,
        renameMap: options?.renameMap,
        suppressIndexes: options?.suppressIndexes,
    });

    const { tablesCreated, columnsAdded, columnsRenamed, columnsDropped, customMigrationsRun, errors } = result;

    const totalChanges =
        tablesCreated.length +
        columnsAdded.length +
        columnsRenamed.length +
        columnsDropped.length +
        customMigrationsRun.length;
    const deleted = columnsDropped.length > 0 ? `. Deleted columns: ${columnsDropped.join(', ')}` : '';

    return {
        success: errors.length === 0,
        message:
            errors.length > 0
                ? `Migrations completed with ${errors.length} error(s)${deleted}`
                : totalChanges > 0
                  ? `Successfully applied ${totalChanges} change(s)${deleted}`
                  : 'No changes detected - database is up to date',
        details: result,
    };
}
