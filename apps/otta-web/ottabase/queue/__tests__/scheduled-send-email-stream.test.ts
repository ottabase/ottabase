// @vitest-environment node
/// <reference path="../../__tests__/node-sqlite.d.ts" />
// The mail stream of a `send-email` job, whichever way it was queued: from code (`dispatch`), or by
// a `queue:send-email` scheduled task. Through the real Worker: the `scheduled` entrypoint, the app
// scheduler, the real `cron:run` consumer and the real send-email consumer behind `queue`, over a
// real SQLite database. Only the edges are stand-ins: the queue keeps what was sent so the test
// can deliver it, the `OBCF_EMAIL` send_email binding records what it is handed, and `fetch`
// answers for Resend's API.
//
// Cloudflare Email Service carries transactional mail only; a job marked `stream: 'bulk'` must
// leave through a bulk provider (here Resend) from EMAIL_BULK_FROM, or not at all.

import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { autoInit } from '@ottabase/ottaorm';
import { ScheduledTask } from '@ottabase/ottaorm/models';
import { CRON_JOB_TYPE } from '@ottabase/cron';
import { dispatch, type QueuedJob } from '@ottabase/queue';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import workerHandler from '../../../cloudflare-worker';
import { ensureDbConnection } from '../../../worker/lib/db-utils';
import { getRegisteredAppCronHandlers } from '../../cron';
import { getOttabaseConfig } from '../../config.loader';
import { getAllSchemas } from '../../db/schemas-helper';
import { buildAppMigrations } from '../../migrations';
import { packages } from '../../packages';
import { memoryKv, sqliteD1 } from '../../__tests__/sqlite-d1';

const TRANSACTIONAL_FROM = 'noreply@acme.test';
const BULK_FROM = 'news@news.acme.test';
const NEWSLETTER = { to: 'ana@example.com', subject: 'News', body: '<p>News</p>', stream: 'bulk' };

const sent: QueuedJob[] = [];
const queue = {
    send: async (body: QueuedJob) => void sent.push(body),
    sendBatch: async (messages: Array<{ body: QueuedJob }>) => void sent.push(...messages.map((m) => m.body)),
};

/** The send_email binding: records each message, as Cloudflare would accept it. */
const cloudflareSends: Array<{ from: unknown; to: unknown; subject: string }> = [];
const emailBinding = {
    send: async (message: { from: unknown; to: unknown; subject: string }) => {
        cloudflareSends.push(message);
        return { messageId: `cf-${cloudflareSends.length}` };
    },
};

/** Resend's API: records each request body. */
const resendSends: Array<{ from: string; to: string[]; subject: string }> = [];

let env: CloudflareEnv & Record<string, unknown>;
let appId: string;
let now = Date.parse('2027-01-04T10:00:30.000Z');
let taskCount = 0;

/** The SQLite D1 binding where, like real D1, `all()` on a write reports `meta.changes` (the scheduler's lock reads it). */
function d1WithWriteMeta() {
    const d1 = sqliteD1();
    const prepare = d1.prepare.bind(d1);
    d1.prepare = ((sql: string) => {
        const stmt = prepare(sql);
        if (/^\s*(UPDATE|DELETE|INSERT)\b/i.test(sql) && !/\bRETURNING\b/i.test(sql)) {
            stmt.all = (async () => {
                const result = await stmt.run();
                return { results: [], success: true, meta: result.meta };
            }) as typeof stmt.all;
        }
        return stmt;
    }) as typeof d1.prepare;
    return d1;
}

const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined } as unknown as ExecutionContext;

async function tick() {
    now += 60_000;
    vi.setSystemTime(now);
    const controller = { cron: '* * * * *', scheduledTime: now, noRetry: vi.fn() } as unknown as ScheduledController;
    await workerHandler.scheduled!(controller, env, ctx);
}

/** Deliver one queued message to the Worker's queue consumer, as production does. */
async function deliverNext() {
    const body = sent.shift();
    expect(body, 'a queued message').toBeTruthy();
    const message = {
        id: String(body!.meta?.id),
        timestamp: new Date(now),
        body,
        attempts: 1,
        ack: vi.fn(),
        retry: vi.fn(),
    };
    const batch = { queue: 'ottabase-queue', messages: [message], ackAll: vi.fn(), retryAll: vi.fn() };
    await workerHandler.queue!(batch as unknown as MessageBatch<QueuedJob<unknown>>, env);
    return message;
}

/** A scheduled task as the admin's Cron page creates it, due on the next tick. */
async function scheduleTask(payload: object) {
    taskCount += 1;
    const task = await ScheduledTask.createRegistered(
        {
            name: `newsletter-${taskCount}`,
            schedule: '* * * * *',
            taskType: 'handler',
            task: 'queue:send-email',
            payload: JSON.stringify(payload),
            isActive: true,
            appId,
        },
        getRegisteredAppCronHandlers().map((handler) => handler.name),
    );
    return task.get('id') as string;
}

/** Runs a scheduled task once, through the tick and the `cron:run` consumer; returns the job it queued. */
async function runScheduled(payload: object) {
    const id = await scheduleTask(payload);
    await tick();
    expect(sent.map((job) => job.type)).toEqual([CRON_JOB_TYPE]);
    const cronRun = await deliverNext();
    expect(cronRun.ack).toHaveBeenCalled();
    await ScheduledTask.update(id, { isActive: false }); // runs once
    const task = await ScheduledTask.findForApp(id, appId);
    return { status: task!.get('lastStatus'), job: sent[0] as QueuedJob<Record<string, unknown>> | undefined };
}

beforeAll(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
    const d1 = d1WithWriteMeta();
    env = {
        OBCF_KV: memoryKv(),
        OBCF_D1: d1,
        OBCF_QUEUE: queue,
        OBCF_EMAIL: emailBinding,
        ENVIRONMENT: 'test',
        AUTH_SECRET: 'an-auth-secret-long-enough-to-seal-with',
        AUTH_URL: 'https://acme.test',
        EMAIL_FROM: TRANSACTIONAL_FROM,
        EMAIL_BULK_FROM: BULK_FROM,
    } as unknown as CloudflareEnv & Record<string, unknown>;
    const result = await autoInit({
        driver: createD1Driver(d1),
        schema: getAllSchemas(),
        customMigrations: buildAppMigrations(),
        suppressIndexes: packages.suppressIndexes(),
        verbose: false,
    });
    expect(result.details.errors).toEqual([]);
    ensureDbConnection(env);
    appId = getOttabaseConfig(env).appId;
});

afterAll(() => {
    vi.useRealTimers();
});

beforeEach(() => {
    sent.length = 0;
    cloudflareSends.length = 0;
    resendSends.length = 0;
    env.EMAIL_RESEND_API_KEY = 're_test_key';
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        const url = String(input instanceof Request ? input.url : input);
        if (!url.startsWith('https://api.resend.com/')) throw new Error(`unexpected fetch ${url}`);
        resendSends.push(JSON.parse(String(init?.body)));
        return new Response(JSON.stringify({ id: `re-${resendSends.length}` }), { status: 200 });
    });
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('a bulk send-email job, with Cloudflare Email Service and Resend both configured', () => {
    it('from code: goes out through Resend, from EMAIL_BULK_FROM', async () => {
        expect((await dispatch(env.OBCF_QUEUE, 'send-email', NEWSLETTER)).success).toBe(true);

        const message = await deliverNext();

        expect(message.ack).toHaveBeenCalled();
        expect(cloudflareSends).toEqual([]);
        expect(resendSends).toEqual([expect.objectContaining({ from: BULK_FROM, subject: 'News' })]);
    });

    it('from a queue:send-email scheduled task: the queued job keeps stream "bulk"', async () => {
        const { status, job } = await runScheduled(NEWSLETTER);

        expect(status).toBe('success');
        expect(job?.type).toBe('send-email');
        expect(job?.payload).toMatchObject({ to: 'ana@example.com', subject: 'News', stream: 'bulk' });
    });

    it('from a queue:send-email scheduled task: goes out through Resend, from EMAIL_BULK_FROM, not Cloudflare', async () => {
        await runScheduled(NEWSLETTER);

        const message = await deliverNext();

        expect(message.ack).toHaveBeenCalled();
        expect(cloudflareSends).toEqual([]);
        expect(resendSends).toEqual([expect.objectContaining({ from: BULK_FROM, subject: 'News' })]);
    });
});

describe('the stream of a queue:send-email scheduled task', () => {
    it('is left out when the payload has none, so the mail is transactional', async () => {
        const { status, job } = await runScheduled({ ...NEWSLETTER, stream: '' });

        expect(status).toBe('success');
        expect(job?.payload).not.toHaveProperty('stream');

        await deliverNext();
        expect(resendSends).toEqual([]);
        expect(cloudflareSends).toEqual([expect.objectContaining({ from: TRANSACTIONAL_FROM, subject: 'News' })]);
    });

    it('is kept when it is "transactional"', async () => {
        const { status, job } = await runScheduled({ ...NEWSLETTER, stream: 'transactional' });

        expect(status).toBe('success');
        expect(job?.payload).toMatchObject({ stream: 'transactional' });
    });

    it('fails the run, and queues nothing, when it is neither "bulk" nor "transactional"', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const id = await scheduleTask({ ...NEWSLETTER, stream: 'Bulk' });
        await tick();
        await deliverNext();
        await ScheduledTask.update(id, { isActive: false });

        const task = await ScheduledTask.findForApp(id, appId);
        expect(task!.get('lastStatus')).toBe('failed');
        expect(task!.get('lastError')).toContain('payload.stream must be "bulk" or "transactional"');
        expect(sent).toEqual([]);
        expect(cloudflareSends).toEqual([]);
        expect(resendSends).toEqual([]);
    });
});

describe('a bulk send-email job, with only Cloudflare Email Service configured', () => {
    beforeEach(() => {
        delete (env as Record<string, unknown>).EMAIL_RESEND_API_KEY;
    });

    it('from code: is not sent, and the queue retries it', async () => {
        expect((await dispatch(env.OBCF_QUEUE, 'send-email', NEWSLETTER)).success).toBe(true);

        const message = await deliverNext();

        expect(message.retry).toHaveBeenCalled();
        expect(cloudflareSends).toEqual([]);
        expect(resendSends).toEqual([]);
    });

    it('from a queue:send-email scheduled task: is not sent through Cloudflare either', async () => {
        await runScheduled(NEWSLETTER);

        const message = await deliverNext();

        expect(cloudflareSends).toEqual([]);
        expect(message.retry).toHaveBeenCalled();
    });
});
