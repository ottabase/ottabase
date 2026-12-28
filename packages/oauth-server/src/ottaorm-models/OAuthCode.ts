import { BaseModel, ConcurrentMutationError, type PackageType } from '@ottabase/ottaorm';
import { and, eq, lt } from 'drizzle-orm';
import { oauthCodesTable } from '../schema';

/** What a code was issued for. Every field is checked again when the code is exchanged. */
export interface CodeGrant {
    appId: string;
    clientId: string;
    clientName: string;
    redirectUri: string;
    codeChallenge: string;
    scopes: string[];
    resource: string;
    userId: string;
    organizationId: string;
}

export interface CodeView extends CodeGrant {
    id: string;
    expiresAt: number;
    usedAt: number | null;
}

/** An authorization code. Only its hash is stored; `markUsed` is the single-use guard. */
export class OAuthCode extends BaseModel {
    static entity = 'oauth_codes';
    static table = oauthCodesTable;
    static primaryKey = 'id';
    static packageName = '@ottabase/oauth-server';
    static packageType: PackageType = 'package';
    static displayName = 'OAuth Code';
    static displayNamePlural = 'OAuth Codes';
    static hidden = ['codeHash', 'codeChallenge'];

    static async issue(grant: CodeGrant, codeHash: string, expiresAt: number) {
        return (await this.create({ ...grant, codeHash, expiresAt, usedAt: null })) as OAuthCode;
    }

    static async findByHash(appId: string, codeHash: string) {
        return (await this.first({ appId, codeHash })) as OAuthCode | null;
    }

    /**
     * Mark the code used, in one statement guarded by `used_at IS NULL`. D1 has no interactive
     * transaction, so this UPDATE is the lock: of any number of concurrent exchanges exactly one
     * changes the row. Returns false when the code was already used.
     */
    static async markUsed(id: string, appId: string, at: number): Promise<boolean> {
        try {
            await this.updateConstrained(id, { usedAt: at }, { where: { appId }, expected: { usedAt: null } });
            return true;
        } catch (error) {
            if (error instanceof ConcurrentMutationError) return false;
            throw error;
        }
    }

    /** Stamp a reuse, so an exchange that won the race but has not issued yet revokes what it issues. */
    static async markReused(id: string, appId: string, at: number): Promise<void> {
        const table = oauthCodesTable;
        await this.getDriver()
            .getDb()
            .update(table)
            .set({ reusedAt: at })
            .where(and(eq(table.appId, appId), eq(table.id, id)));
    }

    /** What happened to a code meanwhile: null, `reused` (presented again after use) or `withdrawn` (its row is gone). */
    static async fateOf(id: string, appId: string): Promise<'reused' | 'withdrawn' | null> {
        const row = (await this.first({ id, appId })) as OAuthCode | null;
        if (!row) return 'withdrawn';
        return row.get('reusedAt') != null ? 'reused' : null;
    }

    /**
     * Take back every code one person's consent produced, for one client or for all of them. The rows go, used ones
     * included: an exchange under way finds its code gone and gives up what it issued. Returns how many there were.
     */
    static async withdraw(appId: string, userId: string, clientId?: string): Promise<number> {
        const table = oauthCodesTable;
        const deleted = await this.getDriver()
            .getDb()
            .delete(table)
            .where(
                and(
                    eq(table.appId, appId),
                    eq(table.userId, userId),
                    clientId === undefined ? undefined : eq(table.clientId, clientId),
                ),
            )
            .returning({ id: table.id });
        return deleted.length;
    }

    /** Delete codes that expired before `before`. A used code past its expiry is no longer reuse evidence worth keeping. */
    static async pruneExpired(appId: string, before: number): Promise<number> {
        const db = this.getDriver().getDb();
        const table = oauthCodesTable;
        const deleted = await db
            .delete(table)
            .where(and(eq(table.appId, appId), lt(table.expiresAt, before)))
            .returning({ id: table.id });
        return deleted.length;
    }

    toView(): CodeView {
        return {
            id: String(this.get('id')),
            appId: String(this.get('appId')),
            clientId: String(this.get('clientId')),
            clientName: String(this.get('clientName')),
            redirectUri: String(this.get('redirectUri')),
            codeChallenge: String(this.get('codeChallenge')),
            scopes: ((this.get('scopes') as string[] | null) ?? []).slice(),
            resource: String(this.get('resource')),
            userId: String(this.get('userId')),
            organizationId: String(this.get('organizationId')),
            expiresAt: Number(this.get('expiresAt')),
            usedAt: this.get('usedAt') == null ? null : Number(this.get('usedAt')),
        };
    }
}
