// @vitest-environment node
/// <reference path="../../../ottabase/__tests__/node-sqlite.d.ts" />
// A comment list read through the generic CRUD route `/api/ottaorm/comments` is enriched with each
// row's author (`_user`) and reactions. D1 refuses a statement with more than 100 bound
// parameters ("too many SQL variables"); wrangler's local D1 refuses it the same way (checked on
// miniflare 5.20260930 / workerd 1.20260930, as wrangler 4.145 ships, and miniflare 3.20250718:
// 100 accepted, 101 "D1_ERROR: too many SQL variables at offset 230: SQLITE_ERROR").
// The node:sqlite harness (`sqliteD1`) does NOT: SQLite's own default is 32,766. So this file runs
// the real Worker on that harness behind a thin wrapper that refuses, as D1 does, any statement
// bound with more than 100 parameters. Local only: the limit is D1's, enforced here by the wrapper.

import { bootstrapFirstUser, createSessionCookieForUser } from '@ottabase/auth/backend';
import { Comment, CommentReaction } from '@ottabase/comments';
import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { Post } from '@ottabase/ottablog';
import { autoInit } from '@ottabase/ottaorm';
import { User } from '@ottabase/ottaorm/models';
import { beforeAll, describe, expect, it } from 'vitest';
import workerHandler from '../../../cloudflare-worker';
import { getOttabaseConfig } from '../../../ottabase/config.loader';
import { getAllSchemas } from '../../../ottabase/db/schemas-helper';
import { buildAppMigrations } from '../../../ottabase/migrations';
import { packages } from '../../../ottabase/packages';
import { memoryKv, sqliteD1 } from '../../../ottabase/__tests__/sqlite-d1';
import { getAuthOptions } from '../../lib/auth-utils';

const ORIGIN = 'https://acme.test';
/** https://developers.cloudflare.com/d1/platform/limits/ : "Maximum bound parameters per query: 100". */
const D1_MAX_BOUND_PARAMETERS = 100;

/** Every statement D1 refused, for the assertions below. */
const refused: string[] = [];

/**
 * The harness D1, refusing (on execution, as D1 does) a statement bound with more than 100
 * parameters, with the error text wrangler's local D1 gives.
 */
function withD1BindingLimit(d1: D1Database): D1Database {
    const prepare = d1.prepare.bind(d1);
    return Object.assign(Object.create(d1), {
        prepare(sql: string) {
            const inner = prepare(sql);
            let count = 0;
            const check = () => {
                if (count > D1_MAX_BOUND_PARAMETERS) {
                    refused.push(sql);
                    return Promise.reject(new Error('D1_ERROR: too many SQL variables: SQLITE_ERROR'));
                }
                return null;
            };
            const stmt = {
                bind(...params: unknown[]) {
                    count = params.length;
                    inner.bind(...params);
                    return stmt;
                },
                all: () => check() ?? inner.all(),
                raw: (...a: unknown[]) => check() ?? (inner.raw as (...x: unknown[]) => Promise<unknown>)(...a),
                first: (...a: unknown[]) => check() ?? (inner.first as (...x: unknown[]) => Promise<unknown>)(...a),
                run: () => check() ?? inner.run(),
            };
            return stmt;
        },
        batch: (stmts: Array<{ all(): Promise<unknown> }>) => Promise.all(stmts.map((s) => s.all())),
        exec: d1.exec.bind(d1),
    }) as unknown as D1Database;
}

let env: CloudflareEnv;
let rawD1: D1Database;
let cookie = '';
let postId = '';

async function list(limit: number) {
    const where = encodeURIComponent(JSON.stringify({ targetType: 'post', targetId: postId }));
    const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined } as unknown as ExecutionContext;
    const response = await workerHandler.fetch!(
        new Request(`${ORIGIN}/api/ottaorm/comments?where=${where}&limit=${limit}`, { headers: { cookie } }),
        env,
        ctx,
    );
    const body: any = await response.json();
    const rows: any[] = Array.isArray(body) ? body : Array.isArray(body?.data) ? body.data : [];
    return {
        status: response.status,
        rows: rows.length,
        withUser: rows.filter((r) => r._user && r._user.name === 'pat').length,
        withReactions: rows.filter((r) => Array.isArray(r.reactions?.['+1'])).length,
    };
}

function sessionKv(): KVNamespace {
    const kv = memoryKv();
    const metadata = new Map<string, unknown>();
    const put = kv.put.bind(kv);
    return Object.assign(kv, {
        async put(name: string, value: string, options?: { expirationTtl?: number; metadata?: unknown }) {
            metadata.set(name, options?.metadata ?? null);
            await put(name, value, options);
        },
        async getWithMetadata(name: string, type?: string) {
            const value = await kv.get(name, type as never);
            return { value, metadata: value === null ? null : (metadata.get(name) ?? null), cacheStatus: null };
        },
    }) as unknown as KVNamespace;
}

beforeAll(async () => {
    rawD1 = sqliteD1();
    const d1 = withD1BindingLimit(rawD1);
    env = {
        OBCF_KV: sessionKv(),
        OBCF_D1: d1,
        ENVIRONMENT: 'test',
        AUTH_SECRET: 'an-auth-secret-long-enough-to-seal-with',
        AUTH_URL: ORIGIN,
    } as unknown as CloudflareEnv;
    const result = await autoInit({
        driver: createD1Driver(d1),
        schema: getAllSchemas(),
        customMigrations: buildAppMigrations(),
        suppressIndexes: packages.suppressIndexes(),
        verbose: false,
    });
    expect(result.details.errors).toEqual([]);
    const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined } as unknown as ExecutionContext;
    await workerHandler.fetch!(new Request(`${ORIGIN}/api/health`), env, ctx);
    const appId = getOttabaseConfig(env).appId;

    await User.create({ id: 'pat', email: 'pat@acme.test', name: 'pat' } as never);
    const boot = await bootstrapFirstUser(env as never, { id: 'pat', email: 'pat@acme.test', name: 'pat' });
    const workspace = String(boot.organizationId);
    const session = await createSessionCookieForUser(
        { id: 'pat', email: 'pat@acme.test', name: 'pat', authAt: Date.now() },
        env as never,
        new Request(`${ORIGIN}/`),
        getAuthOptions(env),
    );
    cookie = session.cookie.split(';')[0];

    const post = (await Post.create({
        title: 'Busy thread',
        slug: 'busy-thread',
        status: 'published',
        appId,
        organizationId: workspace,
        userId: 'pat',
        authorId: 'pat',
    } as never)) as Post;
    postId = String(post.get('id'));

    // 101 comments on the post, one author, each with one reaction.
    for (let i = 0; i < 101; i += 1) {
        const comment = (await Comment.create({
            body: `Comment ${i}`,
            targetType: 'post',
            targetId: postId,
            userId: 'pat',
            organizationId: workspace,
            appId,
        } as never)) as Comment;
        await CommentReaction.toggle(String(comment.get('id')), '+1', 'pat');
    }
    refused.length = 0;
}, 120_000);

describe('the D1 binding-limit wrapper (setup probe)', () => {
    it('the plain node:sqlite harness accepts 101 bound parameters (it does not enforce D1 limits)', async () => {
        const ids = Array.from({ length: 101 }, (_, i) => `x${i}`);
        const sql = `SELECT id FROM comments WHERE id IN (${ids.map(() => '?').join(',')})`;
        await expect(
            rawD1
                .prepare(sql)
                .bind(...ids)
                .all(),
        ).resolves.toBeTruthy();
    });

    it('the wrapper accepts 100 and refuses 101, as D1 does', async () => {
        const db = env.OBCF_D1;
        const q = (n: number) => {
            const ids = Array.from({ length: n }, (_, i) => `x${i}`);
            return db
                .prepare(`SELECT id FROM comments WHERE id IN (${ids.map(() => '?').join(',')})`)
                .bind(...ids)
                .all();
        };
        await expect(q(100)).resolves.toBeTruthy();
        await expect(q(101)).rejects.toThrow(/too many SQL variables/);
        refused.length = 0;
    });

    it('User.whereIn itself splits a long id list under the limit (not affected)', async () => {
        const ids = ['pat', ...Array.from({ length: 149 }, (_, i) => `nobody-${i}`)];
        const users = await User.whereIn('id', ids);
        expect(users.map((u) => u.get('id'))).toEqual(['pat']);
        expect(refused).toEqual([]);
    });
});

describe('GET /api/ottaorm/comments enrichment (author and reactions)', () => {
    it('100 rows: every row has _user and reactions', async () => {
        const res = await list(100);
        expect(res).toEqual({ status: 200, rows: 100, withUser: 100, withReactions: 100 });
        expect(refused).toEqual([]);
    });

    it('101 rows: every row still has _user and reactions', async () => {
        const res = await list(101);
        const refusedStatements = [...refused];
        refused.length = 0;
        // Before the fix: 200, 101 rows, 0 with _user, 0 with reactions. The reactions lookup bound
        // 101 comment ids in one IN (...), D1 refused it, and the empty catch dropped both maps.
        expect(
            { ...res, refusedStatements: refusedStatements.map((s) => s.slice(0, 90)) },
            'enrichment lost when the id list passes 100',
        ).toEqual({ status: 200, rows: 101, withUser: 101, withReactions: 101, refusedStatements: [] });
    });
});
