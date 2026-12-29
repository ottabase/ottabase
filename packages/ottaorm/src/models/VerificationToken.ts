// ============================================================
// @ottabase/ottaorm - VerificationToken Model
// ============================================================

import { and, eq, gt, gte, inArray, lt, ne, or, sql, type SQL } from 'drizzle-orm';
import { BaseModel, ModelFields, type PackageType } from '../base/BaseModel';
import { verificationTokensTable } from './VerificationToken.schema';

export {
    verificationTokensTable,
    type NewVerificationTokenType,
    type VerificationTokenType,
} from './VerificationToken.schema';

/**
 * VerificationToken model for email verification, password reset, and magic-link sign-in
 *
 * Used for passwordless sign-in and email verification flows.
 * Composite primary key: (identifier, token)
 *
 * @example
 * ```typescript
 * import { VerificationToken } from "@ottabase/ottaorm/models";
 *
 * // Find token by identifier and token
 * const token = await VerificationToken.findByIdentifierAndToken(
 *   "user@example.com",
 *   "token123"
 * );
 *
 * // Delete token after use
 * await VerificationToken.deleteByIdentifierAndToken(
 *   "user@example.com",
 *   "token123"
 * );
 *
 * // Clean up expired tokens
 * const deleted = await VerificationToken.deleteExpired();
 * ```
 */
export class VerificationToken extends BaseModel {
    static entity = 'verification_tokens';
    static table = verificationTokensTable;
    static primaryKey = 'identifier'; // Composite key (identifier, token) - use custom methods
    static packageName = '@ottabase/ottaorm';
    static packageType: PackageType = 'core';

    // `expires` is validated as a `datetime`, so a number/string/Date all coerce to a Date on the
    // way in — but the column is a plain integer holding a Unix ms timestamp. Without this cast,
    // `prepareForDatabase` never converts the coerced Date back to a number and Drizzle tries to
    // bind a Date to the INTEGER column, which fails the insert.
    static casts = {
        expires: 'datetime' as const,
    };

    protected static fields: ModelFields = {
        identifier: {
            type: 'string',
            primaryKey: true,
            editable: true,
            uiConfig: {
                label: 'Identifier',
                description: 'Email or other identifier',
            },
            validation: {
                rules: 'required',
            },
        },
        token: {
            type: 'string',
            primaryKey: true,
            editable: true,
            uiConfig: { label: 'Token' },
            validation: {
                rules: 'required',
            },
        },
        expires: {
            type: 'datetime',
            editable: true,
            uiConfig: { label: 'Expires', description: 'Date/time' },
            validation: {
                rules: 'required',
            },
        },
    };

    /**
     * Find verification token by identifier and token.
     *
     * NOTE: `getDb()` returns a Drizzle instance (not the raw D1 binding), so this
     * uses the Drizzle query builder rather than the D1 `.prepare().bind()` API.
     * For single-use consumption prefer {@link consumeByIdentifierAndToken}, which
     * deletes and returns the row atomically and is therefore race-safe.
     */
    static async findByIdentifierAndToken(identifier: string, token: string): Promise<VerificationToken | null> {
        const db = this.getDriver().getDb();
        const rows = await db
            .select()
            .from(verificationTokensTable)
            .where(and(eq(verificationTokensTable.identifier, identifier), eq(verificationTokensTable.token, token)))
            .limit(1);

        const row = Array.isArray(rows) ? rows[0] : rows;
        if (!row) return null;

        return new this({ entity: this.entity, data: row as any, loaded: true });
    }

    /**
     * Atomically consume a verification token: delete it and return the deleted row
     * in a single statement (`DELETE ... RETURNING`). SQLite/D1 serializes writes, so
     * of any number of concurrent callers passing the same (identifier, token) exactly
     * one receives the row and the rest receive `null`. This enforces single-use and
     * closes the find-then-delete double-spend race. Callers must still validate expiry
     * on the returned row.
     *
     * @returns the consumed token, or `null` if it did not exist / was already consumed.
     */
    static async consumeByIdentifierAndToken(identifier: string, token: string): Promise<VerificationToken | null> {
        const db = this.getDriver().getDb();
        const deleted = await db
            .delete(verificationTokensTable)
            .where(and(eq(verificationTokensTable.identifier, identifier), eq(verificationTokensTable.token, token)))
            .returning();

        const row = Array.isArray(deleted) ? deleted[0] : deleted;
        if (!row) return null;

        return new this({ entity: this.entity, data: row as any, loaded: true });
    }

    /**
     * Delete verification token by identifier and token.
     * Returns whether a row was actually deleted (affected rows > 0).
     */
    static async deleteByIdentifierAndToken(identifier: string, token: string): Promise<boolean> {
        const db = this.getDriver().getDb();
        const deleted = await db
            .delete(verificationTokensTable)
            .where(and(eq(verificationTokensTable.identifier, identifier), eq(verificationTokensTable.token, token)))
            .returning();

        return Array.isArray(deleted) ? deleted.length > 0 : !!deleted;
    }

    /**
     * Delete all tokens for an identifier (e.g. invalidate previous magic links on re-send).
     * Returns the number of rows removed.
     */
    static async deleteByIdentifier(identifier: string): Promise<number> {
        const db = this.getDriver().getDb();
        const deleted = await db
            .delete(verificationTokensTable)
            .where(eq(verificationTokensTable.identifier, identifier))
            .returning();

        return Array.isArray(deleted) ? deleted.length : 0;
    }

    /** How many tokens an identifier holds (the recovery codes a person has left). */
    static async countByIdentifier(identifier: string): Promise<number> {
        const db = this.getDriver().getDb();
        const rows = await db
            .select({ count: sql<number>`count(*)` })
            .from(verificationTokensTable)
            .where(eq(verificationTokensTable.identifier, identifier));
        return Number((Array.isArray(rows) ? rows[0] : rows)?.count) || 0;
    }

    /** How many unexpired tokens an identifier holds (attempts inside their window). */
    static async countLiveByIdentifier(identifier: string): Promise<number> {
        const db = this.getDriver().getDb();
        const rows = await db
            .select({ count: sql<number>`count(*)` })
            .from(verificationTokensTable)
            .where(
                and(
                    eq(verificationTokensTable.identifier, identifier),
                    gt(verificationTokensTable.expires, Date.now()),
                ),
            );
        return Number((Array.isArray(rows) ? rows[0] : rows)?.count) || 0;
    }

    /**
     * Replace every token of an identifier with these (already hashed) ones: a fresh set of
     * recovery codes. Two statements, the insert one multi-row statement.
     */
    static async replaceForIdentifier(identifier: string, tokens: string[], expires: number): Promise<void> {
        const db = this.getDriver().getDb();
        await db.delete(verificationTokensTable).where(eq(verificationTokensTable.identifier, identifier));
        if (tokens.length === 0) return;
        await db.insert(verificationTokensTable).values(tokens.map((token) => ({ identifier, token, expires })));
    }

    /**
     * Replace every token of an identifier, and the one-row mark kept beside them, in one atomic
     * batch: a fresh set of recovery codes and the id of that set. No reader sees the new codes
     * under the old mark, or the old codes under the new one.
     */
    static async replaceMarkedSet(
        identifier: string,
        tokens: string[],
        mark: { identifier: string; token: string },
        expires: number,
    ): Promise<void> {
        await this.getDriver()
            .getDb()
            .batch(this.markedSetStatements(identifier, tokens, mark, expires));
    }

    /**
     * The statements of {@link replaceMarkedSet}, not yet run, for a caller that must make its own
     * write in the same atomic batch (two-factor turning on with its first recovery codes, see
     * Authenticator.confirmTotp and Authenticator.addPasskeyWith). Opaque to the caller: hand them
     * back to one of those methods.
     *
     * `onlyIf` is an SQL condition every statement carries: when it is false as the batch runs,
     * nothing is deleted or inserted. The LAST statement inserts the mark and returns it, so its
     * result says whether the set was written.
     */
    static markedSetStatements(
        identifier: string,
        tokens: string[],
        mark: { identifier: string; token: string },
        expires: number,
        onlyIf?: SQL,
    ): unknown[] {
        const db = this.getDriver().getDb();
        const t = verificationTokensTable;
        const condition = onlyIf ?? sql`1`;
        // INSERT ... SELECT ... WHERE, so an insert can carry the condition. The select yields
        // every column of the table in its order (identifier, token, expires, app_id), as the
        // query builder's insert-from-select requires. A builder statement, not a raw one: raw
        // statements with parameters cannot run in a D1 batch.
        const guardedInsert = (rows: Array<[string, string, number]>) =>
            db.insert(t).select(
                sql`select column1, column2, column3, null from (values ${sql.join(
                    rows.map(([rowIdentifier, token, rowExpires]) => sql`(${rowIdentifier}, ${token}, ${rowExpires})`),
                    sql`, `,
                )}) where ${condition}`,
            );
        const statements: unknown[] = [
            db.delete(t).where(and(inArray(t.identifier, [identifier, mark.identifier]), onlyIf)),
        ];
        if (tokens.length > 0) {
            statements.push(guardedInsert(tokens.map((token) => [identifier, token, expires])));
        }
        statements.push(guardedInsert([[mark.identifier, mark.token, expires]]).returning({ token: t.token }));
        return statements;
    }

    /**
     * Insert one token only while the mark row still holds this value. One statement, so no other
     * writer comes between the check and the insert. True when the token was inserted.
     */
    static async insertIfMarked(
        identifier: string,
        token: string,
        expires: number,
        mark: { identifier: string; token: string },
    ): Promise<boolean> {
        // Plain SQL: the query builder's insert-from-select wants every column of the table.
        const result = await this.getDriver().executeRaw(
            'INSERT INTO verification_tokens (identifier, token, expires) SELECT ?, ?, ? ' +
                'WHERE EXISTS (SELECT 1 FROM verification_tokens WHERE identifier = ? AND token = ?) RETURNING token',
            [identifier, token, expires, mark.identifier, mark.token],
        );
        const rows = Array.isArray(result) ? result : result?.results;
        return Array.isArray(rows) && rows.length > 0;
    }

    /** Delete every token of these identifiers in one statement; returns the rows removed. */
    static async deleteByIdentifiers(identifiers: string[]): Promise<number> {
        if (identifiers.length === 0) return 0;
        const db = this.getDriver().getDb();
        const deleted = await db
            .delete(verificationTokensTable)
            .where(inArray(verificationTokensTable.identifier, identifiers))
            .returning();
        return Array.isArray(deleted) ? deleted.length : 0;
    }

    /**
     * Count one attempt against each of these identifiers, then answer how many live attempts
     * each holds now, this one included. Insert-then-count is what makes a limit race-safe: of
     * any number of parallel attempts, the k-th insert sees at least k rows, so no more than
     * `limit` of them can see a count within the limit. Expired attempts are purged first: those
     * of these identifiers, and every expired one under `sweepPrefix` (identifiers that are never
     * counted again once their window ends, such as one per pending sign-in).
     */
    static async recordAttempts(
        attempts: Array<{ identifier: string; expires: number }>,
        sweepPrefix?: string,
    ): Promise<number[]> {
        if (attempts.length === 0) return [];
        const db = this.getDriver().getDb();
        const identifiers = attempts.map((attempt) => attempt.identifier);
        const t = verificationTokensTable;
        // The prefix as a range, not a LIKE: this runs on requests anyone can make, and only a range
        // uses the index (a LIKE reads the whole table).
        await db
            .delete(t)
            .where(
                and(
                    sweepPrefix
                        ? or(
                              inArray(t.identifier, identifiers),
                              and(gte(t.identifier, sweepPrefix), lt(t.identifier, `${sweepPrefix}\u{10ffff}`)),
                          )
                        : inArray(t.identifier, identifiers),
                    lt(t.expires, Date.now()),
                ),
            );
        await db.insert(verificationTokensTable).values(
            attempts.map((attempt) => ({
                identifier: attempt.identifier,
                token: crypto.randomUUID(),
                expires: attempt.expires,
            })),
        );
        return Promise.all(identifiers.map((identifier) => this.countLiveByIdentifier(identifier)));
    }

    /**
     * Delete one identifier's expired tokens. Cheap housekeeping for identifiers anyone can add
     * rows under (passkey sign-in challenges), run each time a new one is issued.
     */
    static async deleteExpiredFor(identifier: string): Promise<number> {
        const db = this.getDriver().getDb();
        const deleted = await db
            .delete(verificationTokensTable)
            .where(
                and(
                    eq(verificationTokensTable.identifier, identifier),
                    lt(verificationTokensTable.expires, Date.now()),
                ),
            )
            .returning();
        return Array.isArray(deleted) ? deleted.length : 0;
    }

    /**
     * Delete the expired tokens of every identifier that starts with `prefix`. Housekeeping for a family of
     * identifiers (one per ended session of a person) that nothing would visit again. A range, not a LIKE, so it
     * uses the index.
     */
    static async deleteExpiredUnder(prefix: string): Promise<void> {
        const t = verificationTokensTable;
        await this.getDriver()
            .getDb()
            .delete(t)
            .where(and(gte(t.identifier, prefix), lt(t.identifier, `${prefix}\u{10ffff}`), lt(t.expires, Date.now())));
    }

    /**
     * Delete what a new token of `identifier` takes the place of: the identifier's other tokens, and every token of
     * the identifiers that start with `childPrefix`. For a value where only the newest counts, kept as one row a
     * reader never finds missing: the new row is written first, then this.
     */
    static async deleteReplacedBy(identifier: string, token: string, childPrefix: string): Promise<void> {
        const t = verificationTokensTable;
        await this.getDriver()
            .getDb()
            .delete(t)
            .where(
                or(
                    and(eq(t.identifier, identifier), ne(t.token, token)),
                    and(gte(t.identifier, childPrefix), lt(t.identifier, `${childPrefix}\u{10ffff}`)),
                ),
            );
    }

    /**
     * Delete expired tokens for cleanup
     */
    static async deleteExpired(): Promise<number> {
        const db = this.getDriver().getDb();
        const deleted = await db
            .delete(verificationTokensTable)
            .where(lt(verificationTokensTable.expires, Date.now()))
            .returning();

        return Array.isArray(deleted) ? deleted.length : 0;
    }
}
