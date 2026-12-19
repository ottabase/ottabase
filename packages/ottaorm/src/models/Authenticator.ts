// ============================================================
// @ottabase/ottaorm - Authenticator Model (passkeys and authenticator apps)
// ============================================================

import { and, eq, inArray, isNotNull, isNull, lt, or, sql, type SQL } from 'drizzle-orm';
import { BaseModel, ModelFields, type PackageType } from '../base/BaseModel';
import { authenticatorsTable, type AuthenticatorType } from './Authenticator.schema';

/** What a new passkey is stored with (the verified registration). */
export interface PasskeyInput {
    userId: string;
    name: string;
    credentialId: string;
    publicKey: string;
    algorithm: number;
    counter: number;
    transports: string[];
}

/** User ids per `withTwoFactor` statement: D1 binds at most 100 parameters. */
const WITH_TWO_FACTOR_CHUNK = 90;

export { authenticatorsTable, type AuthenticatorType, type NewAuthenticatorType } from './Authenticator.schema';

export type AuthenticatorKind = 'passkey' | 'totp';

/**
 * The sign-in factors a person added beyond their password (see Authenticator.schema.ts).
 *
 * `@ottabase/auth` owns every read and write: the verification (WebAuthn signatures, TOTP codes,
 * sealing) lives there, and the persistence lives here. Every method goes straight to the
 * query builder, like VerificationToken, because the sign-in flow runs before there is any
 * security context; the RLS registry denies the table to generic CRUD.
 */
export class Authenticator extends BaseModel {
    static entity = 'authenticators';
    static table = authenticatorsTable;
    static primaryKey = 'id';
    static packageName = '@ottabase/ottaorm';
    static packageType: PackageType = 'core';

    // Never serialized: a sealed secret or a public key has no business in a response.
    protected static hidden = ['secret', 'publicKey', 'credentialId'];

    protected static fields: ModelFields = {
        id: { type: 'id', primaryKey: true, editable: false, uiConfig: { label: 'ID' } },
        userId: { type: 'string', editable: false, uiConfig: { label: 'User' } },
        kind: { type: 'string', editable: false, uiConfig: { label: 'Kind' } },
        name: { type: 'string', editable: true, uiConfig: { label: 'Name' } },
    };

    private static qb() {
        return this.getDriver().getDb();
    }

    private static firstRow<T>(rows: T[] | T): T | null {
        return (Array.isArray(rows) ? rows[0] : rows) ?? null;
    }

    /** Every factor of a person, oldest first. Includes an unconfirmed authenticator app. */
    static async listForUser(userId: string): Promise<AuthenticatorType[]> {
        const rows = await this.qb()
            .select()
            .from(authenticatorsTable)
            .where(eq(authenticatorsTable.userId, userId))
            .orderBy(authenticatorsTable.createdAt);
        return rows as AuthenticatorType[];
    }

    /** The passkey a WebAuthn assertion names, whoever it belongs to. */
    static async findPasskey(credentialId: string): Promise<AuthenticatorType | null> {
        const rows = await this.qb()
            .select()
            .from(authenticatorsTable)
            .where(and(eq(authenticatorsTable.kind, 'passkey'), eq(authenticatorsTable.credentialId, credentialId)))
            .limit(1);
        return this.firstRow(rows as AuthenticatorType[]);
    }

    /** The person's authenticator app (at most one): confirmed, or still waiting for its first code. */
    static async totpFor(userId: string): Promise<AuthenticatorType | null> {
        const rows = await this.qb()
            .select()
            .from(authenticatorsTable)
            .where(and(eq(authenticatorsTable.userId, userId), eq(authenticatorsTable.kind, 'totp')))
            .limit(1);
        return this.firstRow(rows as AuthenticatorType[]);
    }

    /**
     * True when two-factor sign-in is on: a confirmed authenticator app or at least one passkey.
     * A passkey is confirmed when it is added, so "any confirmed row" covers both.
     */
    static async hasTwoFactor(userId: string): Promise<boolean> {
        const rows = await this.qb()
            .select({ id: authenticatorsTable.id })
            .from(authenticatorsTable)
            .where(and(eq(authenticatorsTable.userId, userId), isNotNull(authenticatorsTable.confirmedAt)))
            .limit(1);
        return (rows as unknown[]).length > 0;
    }

    /** Of these people, the ones with two-factor sign-in on. For a roster's status column. */
    static async withTwoFactor(userIds: string[]): Promise<Set<string>> {
        const enabled = new Set<string>();
        const unique = [...new Set(userIds)];
        // D1 binds at most 100 parameters per statement; stay well under it.
        for (let i = 0; i < unique.length; i += WITH_TWO_FACTOR_CHUNK) {
            const rows = (await this.qb()
                .selectDistinct({ userId: authenticatorsTable.userId })
                .from(authenticatorsTable)
                .where(
                    and(
                        inArray(authenticatorsTable.userId, unique.slice(i, i + WITH_TWO_FACTOR_CHUNK)),
                        isNotNull(authenticatorsTable.confirmedAt),
                    ),
                )) as Array<{ userId: string }>;
            for (const row of rows) enabled.add(row.userId);
        }
        return enabled;
    }

    /**
     * Start (or restart) authenticator-app setup: the one unconfirmed row now holds this sealed
     * secret. One upsert against the partial unique index, so two setups racing leave one row.
     * False when the person already has a confirmed app (nothing is changed then).
     */
    static async beginTotp(userId: string, sealedSecret: string): Promise<boolean> {
        const now = Date.now();
        const rows = await this.qb()
            .insert(authenticatorsTable)
            .values({ userId, kind: 'totp', secret: sealedSecret })
            .onConflictDoUpdate({
                target: authenticatorsTable.userId,
                targetWhere: sql`${authenticatorsTable.kind} = 'totp'`,
                set: { secret: sealedSecret, lastStep: null, lastUsedAt: null, createdAt: now, updatedAt: now },
                setWhere: isNull(authenticatorsTable.confirmedAt),
            })
            .returning({ id: authenticatorsTable.id });
        return (rows as unknown[]).length > 0;
    }

    /**
     * Record that a code for `step` was accepted. One statement, so of two requests carrying the
     * same code exactly one wins: the row only moves forward when `step` is newer than the last
     * accepted one. False when the step was already used. It does not confirm an app still being
     * set up: that is {@link confirmTotp}, written together with the first recovery codes.
     * `secret`, when given, must still be the row's sealed secret (the one the code was checked
     * against), so a setup restarted meanwhile is not touched.
     */
    static async acceptTotpStep(id: string, step: number, secret?: string): Promise<boolean> {
        const rows = await this.qb()
            .update(authenticatorsTable)
            .set({ lastStep: step, lastUsedAt: Date.now() })
            .where(
                and(
                    eq(authenticatorsTable.id, id),
                    or(isNull(authenticatorsTable.lastStep), lt(authenticatorsTable.lastStep, step)),
                    secret === undefined ? undefined : eq(authenticatorsTable.secret, secret),
                ),
            )
            .returning({ id: authenticatorsTable.id });
        return (rows as unknown[]).length > 0;
    }

    /**
     * True, as a statement runs, while the person has no confirmed factor other than `id`: the
     * factor `id` is the one turning two-factor on, so its first recovery codes may be written.
     */
    private static onlyConfirmedFactor(userId: string, id: string): SQL {
        const t = authenticatorsTable;
        return sql`not exists (select 1 from ${t} where ${t.userId} = ${userId} and ${t.confirmedAt} is not null and ${t.id} <> ${id})`;
    }

    /** Rows a batch statement returned (the last one, with `at: -1`). */
    private static batchRows(results: unknown[], at: number): unknown[] {
        const rows = results[at < 0 ? results.length + at : at];
        return Array.isArray(rows) ? rows : [];
    }

    /**
     * Confirm an authenticator app whose first code was accepted, in one atomic batch with the
     * person's first recovery codes when this turns two-factor on. The confirm matches only the
     * app as checked: still unconfirmed, still holding `secret`, and with `step` as its last
     * accepted step, so a setup restarted, removed or finished by another code meanwhile is left
     * alone. `firstCodes` builds the codes' statements (VerificationToken.markedSetStatements)
     * under the condition it is given, which holds only when this confirm matched and no other
     * factor is on: when it does not, no code is written. If the batch fails nothing changes, so
     * the setup stays pending and the next code finishes it.
     */
    static async confirmTotp(
        totp: { id: string; userId: string; secret: string; step: number },
        firstCodes?: (onlyIf: SQL) => unknown[],
    ): Promise<{ confirmed: boolean; codesWritten: boolean }> {
        const db = this.qb();
        const t = authenticatorsTable;
        const now = Date.now();
        const confirm = db
            .update(t)
            .set({ confirmedAt: now })
            .where(and(eq(t.id, totp.id), isNull(t.confirmedAt), eq(t.secret, totp.secret), eq(t.lastStep, totp.step)))
            .returning({ id: t.id });
        // This confirm's own mark: the row holding this secret, confirmed at `now` with this step. A
        // sealed secret is new on every setup and a step is accepted once per secret, so a setup
        // restarted on the same row and confirmed in the same millisecond does not match.
        const confirmedHere = sql`exists (select 1 from ${t} where ${t.id} = ${totp.id} and ${t.secret} = ${totp.secret} and ${t.confirmedAt} = ${now} and ${t.lastStep} = ${totp.step})`;
        const codes = firstCodes?.(sql`${confirmedHere} and ${this.onlyConfirmedFactor(totp.userId, totp.id)}`) ?? [];
        const results = (await db.batch([confirm, ...codes])) as unknown[];
        const confirmed = this.batchRows(results, 0).length > 0;
        return {
            confirmed,
            codesWritten: confirmed && codes.length > 0 && this.batchRows(results, -1).length > 0,
        };
    }

    /** Remove the authenticator app, confirmed or not. */
    static async removeTotp(userId: string): Promise<boolean> {
        const rows = await this.qb()
            .delete(authenticatorsTable)
            .where(and(eq(authenticatorsTable.userId, userId), eq(authenticatorsTable.kind, 'totp')))
            .returning({ id: authenticatorsTable.id });
        return (rows as unknown[]).length > 0;
    }

    /** Remove every factor a person has (an administrator's reset). Returns how many went. */
    static async removeAllForUser(userId: string): Promise<number> {
        const rows = await this.qb()
            .delete(authenticatorsTable)
            .where(eq(authenticatorsTable.userId, userId))
            .returning({ id: authenticatorsTable.id });
        return (rows as unknown[]).length;
    }

    /** Store a passkey (confirmed when added). */
    static async addPasskey(input: PasskeyInput): Promise<AuthenticatorType> {
        return (await this.addPasskeyWith(input)).passkey;
    }

    /**
     * Store a passkey, and with it, in the same atomic batch, the person's first recovery codes
     * when this passkey turns two-factor on: a failure leaves neither. `firstCodes` builds the
     * codes' statements (VerificationToken.markedSetStatements) under the condition it is given,
     * which holds only while no other factor is on, so a passkey or an app that landed meanwhile
     * keeps the codes it came with.
     */
    static async addPasskeyWith(
        input: PasskeyInput,
        firstCodes?: (onlyIf: SQL) => unknown[],
    ): Promise<{ passkey: AuthenticatorType; codesWritten: boolean }> {
        const db = this.qb();
        // Named here, so the codes' condition can tell this passkey from any other factor.
        const id = crypto.randomUUID();
        const insert = db
            .insert(authenticatorsTable)
            .values({
                id,
                userId: input.userId,
                kind: 'passkey',
                name: input.name,
                credentialId: input.credentialId,
                publicKey: input.publicKey,
                algorithm: input.algorithm,
                counter: input.counter,
                transports: JSON.stringify(input.transports),
                confirmedAt: Date.now(),
            })
            .returning();
        const codes = firstCodes?.(this.onlyConfirmedFactor(input.userId, id)) ?? [];
        if (codes.length === 0) {
            return {
                passkey: this.firstRow((await insert) as AuthenticatorType[]) as AuthenticatorType,
                codesWritten: false,
            };
        }
        const results = (await db.batch([insert, ...codes])) as unknown[];
        return {
            passkey: this.firstRow(this.batchRows(results, 0) as AuthenticatorType[]) as AuthenticatorType,
            codesWritten: this.batchRows(results, -1).length > 0,
        };
    }

    /**
     * After a passkey signed in: its new counter and when. The counter only moves forward (a
     * synced passkey reports 0 every time and always passes): false when another assertion with
     * this counter or a later one landed first, which the caller treats as a replay.
     */
    static async touchPasskey(id: string, counter: number): Promise<boolean> {
        const rows = await this.qb()
            .update(authenticatorsTable)
            .set({ counter, lastUsedAt: Date.now() })
            .where(
                counter === 0
                    ? eq(authenticatorsTable.id, id)
                    : and(eq(authenticatorsTable.id, id), lt(authenticatorsTable.counter, counter)),
            )
            .returning({ id: authenticatorsTable.id });
        return (rows as unknown[]).length > 0;
    }

    static async renamePasskey(userId: string, id: string, name: string): Promise<boolean> {
        const rows = await this.qb()
            .update(authenticatorsTable)
            .set({ name })
            .where(
                and(
                    eq(authenticatorsTable.id, id),
                    eq(authenticatorsTable.userId, userId),
                    eq(authenticatorsTable.kind, 'passkey'),
                ),
            )
            .returning({ id: authenticatorsTable.id });
        return (rows as unknown[]).length > 0;
    }

    /** Only the owner's own passkey: the user id is part of the match, never trusted from the id alone. */
    static async removePasskey(userId: string, id: string): Promise<boolean> {
        const rows = await this.qb()
            .delete(authenticatorsTable)
            .where(
                and(
                    eq(authenticatorsTable.id, id),
                    eq(authenticatorsTable.userId, userId),
                    eq(authenticatorsTable.kind, 'passkey'),
                ),
            )
            .returning({ id: authenticatorsTable.id });
        return (rows as unknown[]).length > 0;
    }
}
