// @vitest-environment node
/// <reference path="../../../ottabase/__tests__/node-sqlite.d.ts" />
// A rename that a package declares, on the way to Admin > Migrations: told before it happens (`dryRun`), named in what
// the run changed, and on record in the audit log.

import { clearConnection, hasConnection } from '@ottabase/ottaorm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import workerHandler from '../../../cloudflare-worker';
import { memoryKv, sqliteD1 } from '../../../ottabase/__tests__/sqlite-d1';
import { resetDbConnectionForTests } from '../../lib/db-utils';

vi.mock('../../../ottabase/packages/core', async (importOriginal) => {
    const real = (await importOriginal()) as { corePackage: object };
    return {
        ...real,
        corePackage: { ...real.corePackage, renameMap: { scheduled_tasks: { summary: 'description' } } },
    };
});

const ORIGIN = 'https://my-app.test';
const MIGRATION_SECRET = 'a-migration-secret-for-the-test';

let env: CloudflareEnv;

beforeEach(() => {
    for (const method of ['log', 'warn', 'info', 'error'] as const) {
        vi.spyOn(console, method).mockImplementation(() => undefined);
    }
    resetDbConnectionForTests();
    if (hasConnection('default')) clearConnection('default');
    env = {
        OBCF_D1: sqliteD1(),
        OBCF_KV: memoryKv(),
        ENVIRONMENT: 'test',
        AUTH_SECRET: 'an-auth-secret-long-enough-to-seal-with',
        AUTH_URL: ORIGIN,
        MIGRATION_SECRET,
    } as unknown as CloudflareEnv;
});

async function init(body: Record<string, unknown> = {}) {
    const waiting: Promise<unknown>[] = [];
    const ctx = { waitUntil: (work: Promise<unknown>) => waiting.push(work), passThroughOnException: () => undefined };
    const response = await workerHandler.fetch!(
        new Request(`${ORIGIN}/api/ottaorm/init`, {
            method: 'POST',
            headers: { authorization: `Bearer ${MIGRATION_SECRET}`, 'content-type': 'application/json' },
            body: JSON.stringify(body),
        }),
        env,
        ctx as unknown as ExecutionContext,
    );
    expect(response.status).toBe(200);
    const answer = (await response.json()) as any;
    await Promise.all(waiting);
    return answer;
}

describe('POST /api/ottaorm/init with a renamed column', () => {
    it('has it in the plan before the run, and in the audit log after it', async () => {
        const audited = async () =>
            (await env.OBCF_D1.prepare("SELECT changes FROM audit_logs WHERE action = 'migrate'").all()).results;
        await init();
        await env.OBCF_D1.prepare('ALTER TABLE scheduled_tasks RENAME COLUMN description TO summary').run();
        const logged = (await audited()).length;

        const { plan, pending } = await init({ dryRun: true });
        expect(plan).toMatchObject({
            renameColumns: [{ table: 'scheduled_tasks', from: 'summary', to: 'description', copy: false }],
            addColumns: [],
            leftoverColumns: [],
            problems: [],
        });
        // The tasks are there, in a table that is about to change
        expect(pending.tasks).toEqual([]);

        const { changes } = await init();
        expect(changes).toEqual({ 'columns renamed': ['scheduled_tasks.summary -> description'] });
        const rows = await audited();
        expect(rows).toHaveLength(logged + 1);
        expect(JSON.parse(String(rows.at(-1)!.changes))).toEqual({
            'columns renamed': { to: 'scheduled_tasks.summary -> description' },
        });
        expect((await init()).changes).toEqual({});
    });

    it('has it in the plan for a table that lacks the columns its rows are found by', async () => {
        await env.OBCF_D1.prepare('CREATE TABLE scheduled_tasks (id TEXT PRIMARY KEY, summary TEXT)').run();
        const { plan, pending } = await init({ dryRun: true });
        expect(plan.renameColumns).toMatchObject([{ from: 'summary', to: 'description' }]);
        expect(pending.tasks).toContain('audit:prune');
    });
});
