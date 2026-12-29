// ============================================================
// Vault (@ottabase/vault): backups to R2, restore, per-tenant export
// ============================================================
// Nightly, every D1 table lands in OBCF_R2_VAULT as NDJSON under `vault/<appId>/<backupId>/`,
// a bucket of its own that no route reads (backups hold every tenant's rows under guessable
// keys). The two file buckets, public OBCF_R2 and private OBCF_R2_PRIVATE, are snapshotted
// beside them: listed per backup, their bytes kept once per etag under `vault/<appId>/_objects/`. Platform admins restore
// from `/api/vault/backups/:id/restore`; any signed-in user can take their organization's
// (or their own) rows from `/api/vault/export/me`, of the tables and columns listed below.
// ============================================================

import { createVault, createVaultPackage, d1Driver, type ExportTables } from '@ottabase/vault';
import { getOttabaseConfig } from '../config.loader';
import { resolvePackageCaller } from './caller';

export const vault = createVault<CloudflareEnv>({
    driver: (env) => d1Driver(env.OBCF_D1),
    bucket: (env) => env.OBCF_R2_VAULT ?? null,
    appId: (env) => getOttabaseConfig(env).appId,
    // Rendered social images are drawn again on demand: not worth keeping.
    objects: {
        buckets: { public: (env) => env.OBCF_R2, private: (env) => env.OBCF_R2_PRIVATE },
        exclude: ['og/'],
    },
});

/**
 * What a person, or whoever manages an organization, may download of it: what they wrote and uploaded. Nothing that
 * is not listed leaves through `/export/me`, so a new table or column stays in until you add it here. Leave out what
 * the app's own pages do not show them: hashes and secrets, other people's addresses, notes kept from readers. A
 * table of a package that is not installed is skipped.
 */
export const vaultExportTables: ExportTables = {
    todos: { columns: ['id', 'title', 'completed', 'created_at', 'updated_at'] },
    posts: {
        columns: [
            'id',
            'title',
            'slug',
            'language',
            'excerpt',
            'content',
            'content_type',
            'status',
            'hero_image',
            'publish_at',
            'published_at',
            'created_at',
            'updated_at',
        ],
    },
    post_translations: {
        columns: [
            'id',
            'post_id',
            'language',
            'title',
            'slug',
            'excerpt',
            'content',
            'status',
            'published_at',
            'created_at',
            'updated_at',
        ],
    },
    series: { columns: ['id', 'title', 'slug', 'description', 'created_at'] },
    categories: { columns: ['id', 'name', 'slug', 'description', 'type'] },
    post_tags: { columns: ['id', 'name', 'slug', 'type'] },
    comments: {
        columns: ['id', 'body', 'target_type', 'target_id', 'parent_id', 'status', 'created_at', 'updated_at'],
    },
    comment_reactions: { columns: ['id', 'comment_id', 'emoji', 'created_at'] },
    media: {
        columns: [
            'id',
            'purpose',
            'original_name',
            'title',
            'alt_text',
            'caption',
            'mime_type',
            'file_size',
            'width',
            'height',
            'created_at',
        ],
    },
    organization_members: { columns: ['user_id', 'role', 'status', 'joined_at'] },
    api_keys: {
        columns: ['id', 'name', 'prefix', 'scopes', 'created_at', 'last_used_at', 'expires_at', 'revoked_at'],
    },
};

export const vaultPackage = createVaultPackage<CloudflareEnv>({
    vault,
    resolveCaller: resolvePackageCaller,
    exportTables: vaultExportTables,
    env: {
        required: [
            { key: 'OBCF_D1', kind: 'binding', description: 'The database Vault backs up.' },
            { key: 'OBCF_R2_VAULT', kind: 'binding', description: 'Where backups are stored. No route reads it.' },
        ],
    },
});
