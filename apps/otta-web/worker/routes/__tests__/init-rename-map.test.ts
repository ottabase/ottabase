// @vitest-environment node
/// <reference path="../../../ottabase/__tests__/node-sqlite.d.ts" />
// A package's `renameMap` reaches the database through both ways init runs in this app: POST /api/ottaorm/init
// (Admin > Migrations and the docs) and the setup wizard's init step. The old database is one whose
// scheduled_tasks table still has the column under the name it had before.

import { afterEach, describe, expect, it, vi } from 'vitest';
import workerHandler from '../../../cloudflare-worker';
import { memoryKv, sqliteD1 } from '../../../ottabase/__tests__/sqlite-d1';
import { corePackage } from '../../../ottabase/packages/core';

vi.mock('../../../ottabase/packages/core', async (importOriginal) => {
    const real = (await importOriginal()) as { corePackage: object };
    return {
        ...real,
        corePackage: { ...real.corePackage, renameMap: { scheduled_tasks: { summary: 'description' } } },
    };
});

const ORIGIN = 'https://app.test';
const SECRET = 'a-secret-for-the-test';

afterEach(() => vi.restoreAllMocks());

async function post(env: CloudflareEnv, path: string, headers: Record<string, string>) {
    const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined } as unknown as ExecutionContext;
    const request = new Request(`${ORIGIN}${path}`, { method: 'POST', headers, body: '{}' });
    const response = await workerHandler.fetch!(request, env, ctx);
    return { status: response.status, body: (await response.json()) as any };
}

describe('renameMap', () => {
    it.each([
        ['POST /api/ottaorm/init', '/api/ottaorm/init', { authorization: `Bearer ${SECRET}` }, 'details'],
        ['the setup wizard', '/__bootstrap__/api/init', { 'X-Bootstrap-Secret': SECRET }, 'autoInit'],
    ])('renames the column with its data through %s', async (_name, path, headers, details) => {
        expect(corePackage.renameMap).toBeDefined();
        for (const method of ['log', 'warn', 'error'] as const) vi.spyOn(console, method).mockImplementation(() => {});
        const env = {
            OBCF_D1: sqliteD1(),
            OBCF_KV: memoryKv(),
            ENVIRONMENT: 'test',
            AUTH_SECRET: 'an-auth-secret-long-enough-to-seal-with',
            AUTH_URL: ORIGIN,
            MIGRATION_SECRET: SECRET,
            BOOTSTRAP_OWNER_SECRET: SECRET,
        } as unknown as CloudflareEnv;
        await env.OBCF_D1.prepare('CREATE TABLE scheduled_tasks (id TEXT PRIMARY KEY, summary TEXT)').run();
        await env.OBCF_D1.prepare("INSERT INTO scheduled_tasks VALUES ('t1', 'nightly clean-up')").run();

        const { status, body } = await post(env, path, { 'content-type': 'application/json', ...headers });

        expect(status).toBe(200);
        expect(body[details].columnsRenamed).toEqual(['scheduled_tasks.summary -> description']);
        const row = await env.OBCF_D1.prepare("SELECT * FROM scheduled_tasks WHERE id = 't1'").first();
        expect(row).toMatchObject({ description: 'nightly clean-up' });
        expect(row).not.toHaveProperty('summary');
    });
});
