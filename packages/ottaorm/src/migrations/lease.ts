// ============================================================
// OttaORM - One migration run at a time
// ============================================================
// Two people can press "run" in the same second, and a deploy can run migrations while an admin does. Tables and columns
// survive that, but a migration with code of its own would run twice. One row in the database settles who runs: whoever
// writes it first, and the row is given up when the run ends or, if the Worker died half way, when its time is up.
// ============================================================

import type { DbDriver } from '@ottabase/db/drizzle';

const LEASE_TABLE = '_ottabase_migration_lease';

export interface MigrationLeaseOptions {
    /** How long the row stands without a sign of life. A run that is still going renews it. Default: a minute. */
    leaseMs?: number;
    /** How long to wait for another run to finish before giving up. Default: 10 seconds. */
    waitMs?: number;
    /** How often to look whether it has. Default: 300 ms. */
    pollMs?: number;
}

export type MigrationLeaseResult<T> =
    | { ran: true; value: T }
    /** Another run was still going when the wait was over. Nothing was done. */
    | { ran: false };

/**
 * Run `work` while no other run is going. The second of two waits for the first and then runs too, on a database that is
 * already up to date, so it finds nothing to do. Plan inside `work`, never before it: `autoInit` does.
 */
export async function withMigrationLease<T>(
    driver: DbDriver,
    work: () => Promise<T>,
    { leaseMs = 60_000, waitMs = 10_000, pollMs = 300 }: MigrationLeaseOptions = {},
): Promise<MigrationLeaseResult<T>> {
    await driver.executeRaw(
        `CREATE TABLE IF NOT EXISTS "${LEASE_TABLE}" (id INTEGER PRIMARY KEY CHECK (id = 1), holder TEXT NOT NULL, expires_at INTEGER NOT NULL)`,
    );
    const holder = crypto.randomUUID();
    const giveUpAt = Date.now() + waitMs;
    while (!(await take(driver, holder, leaseMs))) {
        if (Date.now() >= giveUpAt) return { ran: false };
        await new Promise((resolve) => setTimeout(resolve, pollMs));
    }

    const alive = setInterval(() => {
        // A renewal that fails is not the run's problem: the next one, or the end of the run, settles it
        driver
            .executeRaw(`UPDATE "${LEASE_TABLE}" SET expires_at = ? WHERE holder = ?`, [Date.now() + leaseMs, holder])
            .catch(() => undefined);
    }, leaseMs / 3);
    try {
        return { ran: true, value: await work() };
    } finally {
        clearInterval(alive);
        // Only its own row: after a long pause somebody else may hold it by now
        await driver.executeRaw(`DELETE FROM "${LEASE_TABLE}" WHERE holder = ?`, [holder]).catch(() => undefined);
    }
}

/** One statement, so two callers cannot both find the row free. It answers with a row only to the one who got it. */
async function take(driver: DbDriver, holder: string, leaseMs: number): Promise<boolean> {
    const now = Date.now();
    const taken = await driver.executeRaw(
        `INSERT INTO "${LEASE_TABLE}" (id, holder, expires_at) VALUES (1, ?, ?)
         ON CONFLICT (id) DO UPDATE SET holder = excluded.holder, expires_at = excluded.expires_at
         WHERE "${LEASE_TABLE}".expires_at <= ?
         RETURNING holder`,
        [holder, now + leaseMs, now],
    );
    return Boolean(taken?.results?.length);
}
