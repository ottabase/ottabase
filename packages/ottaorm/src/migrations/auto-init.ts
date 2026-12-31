// ============================================================
// OttaORM - Automatic Initialization
// ============================================================
//
// This module provides a single function to handle all database
// initialization automatically:
// - Auto-detect and create tables from Models
// - Auto-add new columns to existing tables
// - Run custom migrations
//
// Usage: Just call autoInit() and it handles everything!
// ============================================================

import type { DbDriver } from '@ottabase/db/drizzle';
import { is } from 'drizzle-orm';
import { SQLiteTable } from 'drizzle-orm/sqlite-core';
import { Migration } from './index';
import { planMigrations, runAutoMigrations, type MigrationOutcome, type MigrationPlan } from './runtime-generator';

export interface AutoInitConfig {
    /**
     * Database driver
     */
    driver: DbDriver;

    /**
     * All Model table schemas
     * Can be imported from Models or from a unified schema file
     *
     * @example
     * import * as schema from './db/schema';
     * autoInit({ driver, schema })
     */
    schema: Record<string, SQLiteTable>;

    /**
     * Custom SQL migrations
     * These run AFTER auto-migration
     *
     * @example
     * customMigrations: [
     *   {
     *     name: '0000_seed_data',
     *     up: async (db) => {
     *       await db.executeRaw(`INSERT INTO ...`);
     *     }
     *   }
     * ]
     */
    customMigrations?: Migration[];

    /**
     * Index names the ensure step must NOT (re)create even though the schema
     * declares them — for indexes a tracked custom migration deliberately drops
     * (see runtime-generator suppressIndexes).
     */
    suppressIndexes?: string[];

    /**
     * Enable verbose logging
     * Default: true
     */
    verbose?: boolean;
    /**
     * Delete the columns that left their models, with their data. Default: false.
     * It happens last, and not at all if a step before it failed.
     */
    allowDestructive?: boolean;

    /**
     * Columns that got a new name: table name, old column name, new column name (as in the database).
     * Example: { posts: { old_col_name: 'new_col_name' } }
     * The data moves with the column, and a rename does not need `allowDestructive`.
     */
    renameMap?: Record<string, Record<string, string>>;
}

/**
 * Automatically initialize database from Models
 *
 * This is the ONE function you need to call to set up your database.
 * It handles:
 * - Creating tables that don't exist
 * - Renaming columns named in `renameMap`, with their data
 * - Adding columns to existing tables
 * - Running custom migrations
 *
 * `success` is true when the code can use the database. A column the code no longer has is only named, unless it must have
 * a value: the table refuses new rows then, and `success` is false.
 *
 * @example
 * // In your /api/ottaorm/init route:
 * import { autoInit } from '@ottabase/ottaorm';
 * import * as schema from './db/schema';
 * import { customMigrations } from './migrations';
 *
 * const result = await autoInit({
 *   driver: createD1Driver(env.OBCF_D1),
 *   schema,
 *   customMigrations
 * });
 *
 * return Response.json(result);
 */
export async function autoInit(config: AutoInitConfig): Promise<{
    success: boolean;
    message: string;
    details: MigrationOutcome & { tablesDetected: string[] };
    timestamp: number;
}> {
    const {
        driver,
        schema,
        customMigrations = [],
        verbose = true,
        allowDestructive = false,
        renameMap = {},
        suppressIndexes,
    } = config;

    // Basic runtime validation of the schema object to avoid crashes
    const isObject = schema !== null && typeof schema === 'object' && !Array.isArray(schema);
    const schemaKeys = isObject ? Object.keys(schema as object) : [];
    const hasAtLeastOneTable =
        schemaKeys.length > 0 &&
        schemaKeys.some((key) => {
            const value = (schema as any)[key];
            return value !== null && typeof value === 'object';
        });

    if (!isObject || !hasAtLeastOneTable) {
        const message =
            'Invalid schema provided to autoInit: expected a non-empty object mapping table names to SQLiteTable definitions.';

        if (verbose) {
            console.error('🚨 OttaORM Auto-Init aborted:', message);
        }

        return {
            success: false,
            message,
            details: {
                tablesCreated: [],
                columnsAdded: [],
                columnsRenamed: [],
                indexesEnsured: [],
                indexesCreated: [],
                tablesRebuilt: [],
                columnsDropped: [],
                columnsBlocked: [],
                columnsKept: [],
                columnsRefusing: [],
                customMigrationsRun: [],
                customMigrationsSkipped: [],
                tablesDetected: [],
                tablesSkipped: [],
                failures: [message],
                errors: [message],
            },
            timestamp: Date.now(),
        };
    }

    if (verbose) {
        console.log('🚀 OttaORM Auto-Init Starting...\n');
        console.log(`📊 Schema contains ${schemaKeys.length} table(s)`);
        console.log(`🔧 Custom migrations: ${customMigrations.length}\n`);
    }

    // Run auto-migrations
    // Pass schemaKeys to runAutoMigrations so it can include them in its result
    const result = await runAutoMigrations(driver, schema, customMigrations, {
        allowDestructive,
        renameMap,
        suppressIndexes,
        verbose,
    });

    if (verbose) {
        console.log(
            `\n${result.success ? '✅ Auto-Init Complete!' : '⚠️  Auto-Init finished, but the database is not complete'}\n`,
        );
        console.log('Summary:');
        console.log(`  Tables detected: ${schemaKeys.length} (${schemaKeys.join(', ')})`);
        console.log(`  Tables created: ${result.details.tablesCreated.length}`);
        console.log(`  Tables skipped (already exist): ${result.details.tablesSkipped.length}`);
        console.log(`  Columns added: ${result.details.columnsAdded.length}`);
        console.log(`  Columns renamed: ${result.details.columnsRenamed.length}`);
        console.log(`  Columns dropped: ${result.details.columnsDropped.length}`);
        console.log(
            `  Indexes ensured: ${result.details.indexesEnsured.length} (${result.details.indexesCreated.length} new)`,
        );
        console.log(`  Custom migrations run: ${result.details.customMigrationsRun.length}`);
        console.log(`  Custom migrations skipped: ${result.details.customMigrationsSkipped.length}`);

        const { failures, columnsBlocked, columnsKept, columnsRefusing } = result.details;
        if (failures.length > 0) {
            console.log(`  Errors: ${failures.length}`);
            failures.forEach((failure) => console.error(`    ❌ ${failure}`));
        }
        if (columnsBlocked.length > 0) console.log(`  Columns missing: ${columnsBlocked.join(', ')}`);
        if (columnsRefusing.length > 0) console.log(`  Columns that stop new rows: ${columnsRefusing.join(', ')}`);
        if (columnsKept.length > 0) console.log(`  Columns kept: ${columnsKept.join(', ')}`);
    }

    return {
        ...result,
        details: {
            ...result.details,
            tablesDetected: schemaKeys,
        },
        timestamp: Date.now(),
    };
}

/**
 * What `autoInit` would do with the same config, without doing it: the database is only read.
 *
 * @example
 * const plan = await planInit({ driver, schema, customMigrations });
 * plan.addColumns; // [{ table: 'posts', column: 'subtitle', type: 'text', sql: 'ALTER TABLE …' }]
 */
export function planInit(config: Omit<AutoInitConfig, 'verbose'>): Promise<MigrationPlan> {
    const { driver, schema, customMigrations, allowDestructive, renameMap, suppressIndexes } = config;
    return planMigrations({
        driver,
        tables: schema,
        customMigrations,
        allowDestructive,
        renameMap,
        suppressIndexes,
    });
}

/**
 * Helper to collect all table schemas from imported models
 *
 * This scans an object for properties ending with 'Table' and
 * returns them as a Record<string, SQLiteTable>
 *
 * @example
 * import * as schema from './db/schema';
 * const tables = collectTableSchemas(schema);
 */
export function collectTableSchemas(schemaObject: Record<string, unknown>): Record<string, SQLiteTable>;
export function collectTableSchemas(schemaObject: any): Record<string, SQLiteTable>;
export function collectTableSchemas(schemaObject: Record<string, unknown> | any): Record<string, SQLiteTable> {
    const tables: Record<string, SQLiteTable> = {};

    // Runtime validation to handle any type safely
    if (!schemaObject || typeof schemaObject !== 'object' || Array.isArray(schemaObject)) {
        return tables;
    }

    for (const [key, value] of Object.entries(schemaObject)) {
        if (key.endsWith('Table') && is(value, SQLiteTable)) {
            tables[key] = value;
        }
    }

    return tables;
}
