// @vitest-environment node
/// <reference path="../../__tests__/node-sqlite.d.ts" />
// What a scheduled run costs in KV, through the real Worker: the `scheduled` entrypoint, the
// app scheduler, the real `cron:run` consumer behind `queue`, the seeded `landing:notify-leads`
// task and a real SQLite database. Only the bindings are stand-ins: KV records every call, the
// queue keeps what was sent so the test can deliver it. Workers Free allows 1,000 KV writes a
// day, so a task that runs every minute must not write any when it succeeds.

import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { autoInit } from '@ottabase/ottaorm';
import { ScheduledTask } from '@ottabase/ottaorm/models';
import { CRON_JOB_TYPE } from '@ottabase/cron';
import { dispatch, type QueuedJob } from '@ottabase/queue';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import workerHandler from '../../../cloudflare-worker';
import { ensureDbConnection } from '../../../worker/lib/db-utils';
import { ensurePackageSchedules } from '../../../worker/lib/package-schedules';
import { LEAD_NOTIFY_HANDLER } from '../../../worker/lib/landing-notify';
import { getOttabaseConfig } from '../../config.loader';
import { getAllSchemas } from '../../db/schemas-helper';
import { buildAppMigrations } from '../../migrations';
import { packages } from '../../packages';
import { memoryKv, sqliteD1 } from '../../__tests__/sqlite-d1';

type KvCall = { op: 'get' | 'put' | 'delete' | 'list'; key: string };

/** The Map KV, with every call it receives written down. */
function recordingKv() {
    const kv = memoryKv();
    const calls: KvCall[] = [];
    const wrap =
        <A extends unknown[], R>(op: KvCall['op'], fn: (...args: A) => Promise<R>) =>
        (...args: A) => {
            const first = args[0] as string | { prefix?: string } | undefined;
            calls.push({ op, key: typeof first === 'string' ? first : (first?.prefix ?? '') });
            return fn(...args);
        };
    return Object.assign(kv, {
        calls,
        get: wrap('get', kv.get.bind(kv)),
        put: wrap('put', kv.put.bind(kv)),
        delete: wrap('delete', kv.delete.bind(kv)),
        list: wrap('list', kv.list.bind(kv)),
    });
}

/**
 * A D1 binding over SQLite that can be told to fail the scheduler's row updates. Like real D1,
 * `all()` on a write reports `meta.changes`: the scheduler's lock reads it.
 */
function faultyD1() {
    const d1 = sqliteD1();
    const fault = { scheduledTaskUpdates: false };
    const prepare = d1.prepare.bind(d1);
    d1.prepare = ((sql: string) => {
        if (fault.scheduledTaskUpdates && /UPDATE\s+scheduled_tasks/i.test(sql)) {
            throw new Error('D1_ERROR: database is locked');
        }
        const stmt = prepare(sql);
        if (/^\s*(UPDATE|DELETE|INSERT)\b/i.test(sql) && !/\bRETURNING\b/i.test(sql)) {
            stmt.all = (async () => {
                const result = await stmt.run();
                return { results: [], success: true, meta: result.meta };
            }) as typeof stmt.all;
        }
        return stmt;
    }) as typeof d1.prepare;
    return { d1, fault };
}

const sent: QueuedJob[] = [];
const queue = {
    send: async (body: QueuedJob) => void sent.push(body),
    sendBatch: async (messages: Array<{ body: QueuedJob }>) => void sent.push(...messages.map((m) => m.body)),
};

let env: CloudflareEnv;
let kv: ReturnType<typeof recordingKv>;
let fault: { scheduledTaskUpdates: boolean };
let appId: string;
let now = Date.parse('2027-01-04T10:00:30.000Z');

const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined } as unknown as ExecutionContext;
const puts = () => kv.calls.filter((call) => call.op === 'put').map((call) => call.key);

/** Cloudflare's minute trigger, one minute after the last. */
async function tick() {
    now += 60_000;
    vi.setSystemTime(now);
    const controller = { cron: '* * * * *', scheduledTime: now, noRetry: vi.fn() } as unknown as ScheduledController;
    await workerHandler.scheduled!(controller, env, ctx);
}

/** Deliver everything sent so far to the Worker's queue consumer, one message per batch as in production. */
async function drain(attempts = 1) {
    const delivered: Array<{ body: QueuedJob; ack: ReturnType<typeof vi.fn>; retry: ReturnType<typeof vi.fn> }> = [];
    while (sent.length) {
        const body = sent.shift()!;
        const message = {
            id: String(body.meta?.id),
            timestamp: new Date(now),
            body,
            attempts,
            ack: vi.fn(),
            retry: vi.fn(),
        };
        delivered.push(message);
        const batch = { queue: 'ottabase-queue', messages: [message], ackAll: vi.fn(), retryAll: vi.fn() };
        await workerHandler.queue!(batch as unknown as MessageBatch<QueuedJob<unknown>>, env);
    }
    return delivered;
}

async function landingTask() {
    const task = await ScheduledTask.findByName(appId, LEAD_NOTIFY_HANDLER);
    expect(task).toBeTruthy();
    return task!;
}

beforeAll(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
    const faulty = faultyD1();
    fault = faulty.fault;
    kv = recordingKv();
    env = {
        OBCF_KV: kv,
        OBCF_D1: faulty.d1,
        OBCF_QUEUE: queue,
        ENVIRONMENT: 'test',
        AUTH_SECRET: 'an-auth-secret-long-enough-to-seal-with',
        AUTH_URL: 'https://acme.test',
    } as unknown as CloudflareEnv;
    const result = await autoInit({
        driver: createD1Driver(faulty.d1),
        schema: getAllSchemas(),
        customMigrations: buildAppMigrations(),
        suppressIndexes: packages.suppressIndexes(),
        verbose: false,
    });
    expect(result.details.errors).toEqual([]);
    ensureDbConnection(env);
    appId = getOttabaseConfig(env).appId;

    // Seeded the way install does it; every other seeded task is paused so only this one runs.
    const seeded = await ensurePackageSchedules(packages, appId);
    expect(seeded).toContain(LEAD_NOTIFY_HANDLER);
    const landing = await landingTask();
    expect(landing.get('schedule')).toBe('* * * * *');
    expect(landing.get('isActive')).toBe(true);
    for (const name of seeded.filter((name) => name !== LEAD_NOTIFY_HANDLER)) {
        const task = await ScheduledTask.findByName(appId, name);
        await ScheduledTask.update(task!.get('id') as string, { isActive: false });
    }
});

afterAll(() => {
    vi.useRealTimers();
});

beforeEach(() => {
    sent.length = 0;
    kv.calls.length = 0;
    kv.store.clear();
    fault.scheduledTaskUpdates = false;
});

describe('a scheduled run of landing:notify-leads, through the Worker', () => {
    it('should write nothing to KV when the scheduler-dispatched job succeeds', async () => {
        const before = Number((await landingTask()).get('runCount'));

        await tick();
        expect(sent.map((job) => job.type)).toEqual([CRON_JOB_TYPE]);
        const tickPuts = puts();

        const [message] = await drain();
        expect(message!.ack).toHaveBeenCalled();
        expect(message!.retry).not.toHaveBeenCalled();
        const task = await landingTask();
        expect(task.get('lastStatus')).toBe('success');
        expect(Number(task.get('runCount'))).toBe(before + 1);

        expect(tickPuts).toEqual([]);
        expect(puts()).toEqual([]);
    });

    it('should cost zero KV writes over one idle day (1,440 runs)', async () => {
        const before = Number((await landingTask()).get('runCount'));

        for (let minute = 0; minute < 1440; minute++) {
            await tick();
            await drain();
        }

        expect(Number((await landingTask()).get('runCount'))).toBe(before + 1440);
        expect(puts().length).toBe(0);
    }, 120_000);

    it('keeps every run on the task row the Cron admin lists', async () => {
        const before = await landingTask();
        await tick();
        await drain();
        const after = await landingTask();

        expect(Number(after.get('runCount'))).toBe(Number(before.get('runCount')) + 1);
        expect(after.get('lastStatus')).toBe('success');
        expect(after.get('lastError')).toBeNull();
        expect(new Date(after.get('lastRunAt') as Date).getTime()).toBeGreaterThan(
            new Date(before.get('lastRunAt') as Date).getTime(),
        );
    });

    it('still records a scheduler-dispatched job that fails for good: stats, failed record, dead letter', async () => {
        await tick();
        expect(sent).toHaveLength(1);
        const jobId = String(sent[0]!.meta?.id);
        fault.scheduledTaskUpdates = true;

        const [message] = await drain(3);

        expect(message!.ack).toHaveBeenCalled();
        const stats = JSON.parse(kv.store.get('queue:stats')!.value);
        expect(stats.totalFailed).toBe(1);
        expect(stats.byJobType[CRON_JOB_TYPE]).toMatchObject({ failed: 1 });
        expect(stats.totalDLQ).toBe(1);
        expect(puts().some((key) => key.startsWith('queue:failed:') && key.endsWith(`:${jobId}`))).toBe(true);
        expect(kv.store.has(`queue:dlq:${jobId}`)).toBe(true);
        expect(puts().some((key) => key.startsWith('queue:processed:'))).toBe(false);

        // The task is due again next minute; let it catch up so later tests start clean.
        fault.scheduledTaskUpdates = false;
    });

    it('writes nothing while a failing scheduler-dispatched job still has retries left', async () => {
        await tick();
        fault.scheduledTaskUpdates = true;

        const [message] = await drain(1);

        expect(message!.retry).toHaveBeenCalled();
        expect(message!.ack).not.toHaveBeenCalled();
        expect(puts()).toEqual([]);
        fault.scheduledTaskUpdates = false;
    });

    it('records a run the platform stopped as failed, raises an alert, and runs again at its next time', async () => {
        const before = Number((await landingTask()).get('failCount'));
        // What a killed run leaves behind: `running`, and a due time that has passed.
        const started = now - 20 * 60_000;
        await env.OBCF_D1.prepare(
            "UPDATE scheduled_tasks SET last_status = 'running', last_run_at = ?, next_run_at = ? WHERE name = ?",
        )
            .bind(started, started - 30_000, LEAD_NOTIFY_HANDLER)
            .run();

        await tick();
        const [message] = await drain();

        expect(message!.ack).toHaveBeenCalled();
        const lost = await landingTask();
        expect(lost.get('lastStatus')).toBe('failed');
        expect(lost.get('lastError')).toContain('never reported back');
        expect(Number(lost.get('failCount'))).toBe(before + 1);
        expect(new Date(lost.get('nextRunAt') as Date).getTime()).toBeGreaterThan(now);
        // otta:begin alerts
        const alerts = await env.OBCF_D1.prepare(
            "SELECT title FROM alert_events WHERE source = 'errors' AND kind = 'cron' AND title LIKE '%never reported back%'",
        ).all();
        expect(alerts.results).toHaveLength(1);
        // otta:end alerts

        await tick();
        await drain();
        expect((await landingTask()).get('lastStatus')).toBe('success');
    });
});

describe('a job the app dispatches itself', () => {
    it('still writes its stats and its processed record when it succeeds', async () => {
        const result = await dispatch(env.OBCF_QUEUE, 'batch-task', { userId: 'u1', taskNumber: 1 });
        expect(result.success).toBe(true);
        const jobId = String(sent[0]!.meta?.id);

        const [message] = await drain();

        expect(message!.ack).toHaveBeenCalled();
        const stats = JSON.parse(kv.store.get('queue:stats')!.value);
        expect(stats.totalProcessed).toBe(1);
        expect(stats.byJobType['batch-task']).toMatchObject({ processed: 1 });
        expect(puts()).toEqual(['queue:stats', expect.stringMatching(new RegExp(`^queue:processed:\\d+:${jobId}$`))]);
    });
});
