import { BaseModel, ConcurrentMutationError, type PackageType } from '@ottabase/ottaorm';
import { and, eq, isNull, lt } from 'drizzle-orm';
import { oauthTokensTable } from '../schema';

/** Who a token pair acts for, and what it may do. */
export interface TokenGrant {
    appId: string;
    familyId: string;
    clientId: string;
    clientName: string;
    userId: string;
    organizationId: string;
    scopes: string[];
    resource: string;
}

export interface TokenView extends TokenGrant {
    id: string;
    accessExpiresAt: number;
    refreshExpiresAt: number;
    rotatedAt: number | null;
    revokedAt: number | null;
    createdAt: number;
}

/**
 * One access and refresh token pair. Only hashes are stored. A refresh rotates: `markRotated`
 * guards the old row, a new row joins the family. Revocation is per family, never per row, so
 * a leaked refresh token cannot outlive the family it came from.
 */
export class OAuthToken extends BaseModel {
    static entity = 'oauth_tokens';
    static table = oauthTokensTable;
    static primaryKey = 'id';
    static packageName = '@ottabase/oauth-server';
    static packageType: PackageType = 'package';
    static displayName = 'OAuth Token';
    static displayNamePlural = 'OAuth Tokens';
    static hidden = ['accessHash', 'refreshHash'];

    static async issue(
        grant: TokenGrant,
        hashes: { accessHash: string; refreshHash: string },
        times: { createdAt: number; accessExpiresAt: number; refreshExpiresAt: number },
    ) {
        return (await this.create({ ...grant, ...hashes, ...times, rotatedAt: null, revokedAt: null })) as OAuthToken;
    }

    static async findByAccessHash(appId: string, accessHash: string) {
        return (await this.first({ appId, accessHash })) as OAuthToken | null;
    }

    static async findByRefreshHash(appId: string, refreshHash: string) {
        return (await this.first({ appId, refreshHash })) as OAuthToken | null;
    }

    /**
     * Mark this pair's refresh token used, guarded by `rotated_at IS NULL AND revoked_at IS NULL`
     * in the UPDATE itself. Of two concurrent refreshes with the same token one wins; the other
     * gets false and is treated as reuse.
     */
    static async markRotated(id: string, appId: string, at: number): Promise<boolean> {
        try {
            await this.updateConstrained(
                id,
                { rotatedAt: at },
                { where: { appId }, expected: { rotatedAt: null, revokedAt: null } },
            );
            return true;
        } catch (error) {
            if (error instanceof ConcurrentMutationError) return false;
            throw error;
        }
    }

    /** Whether this pair has been revoked (by a reuse of its refresh token, say). */
    static async isRevoked(id: string, appId: string): Promise<boolean> {
        const row = (await this.first({ id, appId })) as OAuthToken | null;
        return row?.get('revokedAt') != null;
    }

    /** Revoke every live pair of a family in one statement. Returns how many rows it changed. */
    static async revokeFamily(appId: string, familyId: string, at: number): Promise<number> {
        const table = oauthTokensTable;
        const changed = await this.getDriver()
            .getDb()
            .update(table)
            .set({ revokedAt: at })
            .where(and(eq(table.appId, appId), eq(table.familyId, familyId), isNull(table.revokedAt)))
            .returning({ id: table.id });
        return changed.length;
    }

    /** Revoke every live pair one person granted one client (disconnecting an app). */
    static async revokeForClient(appId: string, userId: string, clientId: string, at: number): Promise<number> {
        const table = oauthTokensTable;
        const changed = await this.getDriver()
            .getDb()
            .update(table)
            .set({ revokedAt: at })
            .where(
                and(
                    eq(table.appId, appId),
                    eq(table.userId, userId),
                    eq(table.clientId, clientId),
                    isNull(table.revokedAt),
                ),
            )
            .returning({ id: table.id });
        return changed.length;
    }

    /** Revoke every live pair one person granted, whatever the client. Returns how many rows changed, per client. */
    static async revokeForUser(appId: string, userId: string, at: number): Promise<Map<string, number>> {
        const table = oauthTokensTable;
        const changed: Array<{ clientId: string }> = await this.getDriver()
            .getDb()
            .update(table)
            .set({ revokedAt: at })
            .where(and(eq(table.appId, appId), eq(table.userId, userId), isNull(table.revokedAt)))
            .returning({ clientId: table.clientId });
        const byClient = new Map<string, number>();
        for (const { clientId } of changed) byClient.set(clientId, (byClient.get(clientId) ?? 0) + 1);
        return byClient;
    }

    /** The person's pairs that can still be used or refreshed, newest first. */
    static async liveForUser(appId: string, userId: string, now: number) {
        const rows = (await this.where(
            { appId, userId, revokedAt: null, rotatedAt: null },
            { orderBy: 'createdAt', orderDirection: 'desc', limit: 500 },
        )) as OAuthToken[];
        return rows.map((row) => row.toView()).filter((token) => token.refreshExpiresAt > now);
    }

    /** Delete pairs whose refresh token expired before `before`: past that they prove nothing. */
    static async pruneExpired(appId: string, before: number): Promise<number> {
        const table = oauthTokensTable;
        const deleted = await this.getDriver()
            .getDb()
            .delete(table)
            .where(and(eq(table.appId, appId), lt(table.refreshExpiresAt, before)))
            .returning({ id: table.id });
        return deleted.length;
    }

    toView(): TokenView {
        const ms = (value: unknown) => (value == null ? null : Number(value));
        return {
            id: String(this.get('id')),
            appId: String(this.get('appId')),
            familyId: String(this.get('familyId')),
            clientId: String(this.get('clientId')),
            clientName: String(this.get('clientName')),
            userId: String(this.get('userId')),
            organizationId: String(this.get('organizationId')),
            scopes: ((this.get('scopes') as string[] | null) ?? []).slice(),
            resource: String(this.get('resource')),
            accessExpiresAt: Number(this.get('accessExpiresAt')),
            refreshExpiresAt: Number(this.get('refreshExpiresAt')),
            rotatedAt: ms(this.get('rotatedAt')),
            revokedAt: ms(this.get('revokedAt')),
            createdAt: Number(this.get('createdAt')),
        };
    }
}
