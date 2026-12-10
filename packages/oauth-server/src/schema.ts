// Tables of @ottabase/oauth-server. Every row carries `app_id`; codes and tokens are stored only
// as the SHA-256 of their plaintext, which is shown once and never kept.

import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

/**
 * Clients that registered themselves (RFC 7591). A client identified by a Client ID Metadata
 * Document has no row: its `client_id` is the document's URL, fetched when it asks.
 */
export const oauthClientsTable = sqliteTable(
    'oauth_clients',
    {
        id: text('id')
            .primaryKey()
            .$defaultFn(() => crypto.randomUUID()),
        appId: text('app_id').notNull(),
        clientId: text('client_id').notNull(),
        clientName: text('client_name').notNull(),
        redirectUris: text('redirect_uris', { mode: 'json' }).$type<string[]>().notNull(),
        createdAt: integer('created_at')
            .notNull()
            .$defaultFn(() => Date.now()),
    },
    (table) => ({
        clientIdx: uniqueIndex('oauth_clients_client_idx').on(table.appId, table.clientId),
    }),
);

/**
 * Authorization codes: single use, short lived, bound to everything the consent covered.
 * `used_at` is set by a guarded UPDATE (`... AND used_at IS NULL`), which is what makes a
 * code single use on D1.
 */
export const oauthCodesTable = sqliteTable(
    'oauth_codes',
    {
        id: text('id')
            .primaryKey()
            .$defaultFn(() => crypto.randomUUID()),
        appId: text('app_id').notNull(),
        /** Hex SHA-256 of the plaintext code. */
        codeHash: text('code_hash').notNull(),
        clientId: text('client_id').notNull(),
        clientName: text('client_name').notNull(),
        /** The redirect_uri exactly as the client sent it; the token request must repeat it. */
        redirectUri: text('redirect_uri').notNull(),
        codeChallenge: text('code_challenge').notNull(),
        scopes: text('scopes', { mode: 'json' }).$type<string[]>().notNull(),
        resource: text('resource').notNull(),
        userId: text('user_id').notNull(),
        organizationId: text('organization_id').notNull(),
        expiresAt: integer('expires_at').notNull(),
        usedAt: integer('used_at'),
        /** Set when the code comes back after use; the exchange that won re-checks it after issuing. */
        reusedAt: integer('reused_at'),
        createdAt: integer('created_at')
            .notNull()
            .$defaultFn(() => Date.now()),
    },
    (table) => ({
        hashIdx: uniqueIndex('oauth_codes_hash_idx').on(table.codeHash),
        expiresIdx: index('oauth_codes_expires_idx').on(table.expiresAt),
    }),
);

/**
 * One row per issued access and refresh token pair. A refresh makes a new row in the same
 * family and marks the old one rotated; the family id is the id of the code that started it,
 * so a reused code and a reused refresh token revoke the same set.
 */
export const oauthTokensTable = sqliteTable(
    'oauth_tokens',
    {
        id: text('id')
            .primaryKey()
            .$defaultFn(() => crypto.randomUUID()),
        appId: text('app_id').notNull(),
        familyId: text('family_id').notNull(),
        clientId: text('client_id').notNull(),
        clientName: text('client_name').notNull(),
        userId: text('user_id').notNull(),
        organizationId: text('organization_id').notNull(),
        scopes: text('scopes', { mode: 'json' }).$type<string[]>().notNull(),
        resource: text('resource').notNull(),
        /** Hex SHA-256 of the plaintext access token. */
        accessHash: text('access_hash').notNull(),
        /** Hex SHA-256 of the plaintext refresh token. */
        refreshHash: text('refresh_hash').notNull(),
        accessExpiresAt: integer('access_expires_at').notNull(),
        refreshExpiresAt: integer('refresh_expires_at').notNull(),
        /** Set when this pair's refresh token was exchanged; presenting it again is reuse. */
        rotatedAt: integer('rotated_at'),
        revokedAt: integer('revoked_at'),
        createdAt: integer('created_at')
            .notNull()
            .$defaultFn(() => Date.now()),
    },
    (table) => ({
        accessIdx: uniqueIndex('oauth_tokens_access_idx').on(table.accessHash),
        refreshIdx: uniqueIndex('oauth_tokens_refresh_idx').on(table.refreshHash),
        familyIdx: index('oauth_tokens_family_idx').on(table.familyId),
        userIdx: index('oauth_tokens_user_idx').on(table.appId, table.userId),
    }),
);

export type OAuthClientRecord = typeof oauthClientsTable.$inferSelect;
export type OAuthCodeRecord = typeof oauthCodesTable.$inferSelect;
export type OAuthTokenRecord = typeof oauthTokensTable.$inferSelect;
