// @vitest-environment node
/// <reference path="../../__tests__/node-sqlite.d.ts" />
// What the `send-email` job does with the mailer's answer, through the real Worker: `dispatch`
// fills a queue that keeps what was sent, and the Worker's own `queue()` entrypoint (the
// postmaster wrapper, the app registry, the real `send-email` handler, the stats hooks) consumes
// it over a SQLite D1 and a Map KV. The one stand-in that matters is the `OBCF_EMAIL` binding,
// which refuses the way Cloudflare documents for Workers Free: it throws an error whose `code`
// is E_RECIPIENT_PLAN_RESTRICTED ("Recipient not allowed by plan").
//
// A refused or unsendable mail must fail the job (retried, then dead-lettered), and no log line
// may carry the recipient's address.

import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { autoInit } from '@ottabase/ottaorm';
import { dispatch, type QueuedJob } from '@ottabase/queue';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import workerHandler from '../../../cloudflare-worker';
import { getAllSchemas } from '../../db/schemas-helper';
import { buildAppMigrations } from '../../migrations';
import { packages } from '../../packages';
import { memoryKv, sqliteD1 } from '../../__tests__/sqlite-d1';

const RECIPIENT = 'ana@example.com';

const sent: QueuedJob[] = [];
const queue = {
    send: async (body: QueuedJob) => void sent.push(body),
    sendBatch: async (messages: Array<{ body: QueuedJob }>) => void sent.push(...messages.map((m) => m.body)),
};

/** The send_email binding refusing an unverified recipient, as Cloudflare documents it. */
function refusingBinding() {
    return {
        send: vi.fn(async () => {
            throw Object.assign(new Error('Recipient not allowed by plan'), { code: 'E_RECIPIENT_PLAN_RESTRICTED' });
        }),
    };
}
function acceptingBinding() {
    return { send: vi.fn(async () => ({ messageId: 'cf-1' })) };
}

let d1: D1Database;
let kv: ReturnType<typeof memoryKv>;
let logs: string[];

function envWith(extra: Record<string, unknown>): CloudflareEnv {
    return {
        OBCF_D1: d1,
        OBCF_KV: kv,
        OBCF_QUEUE: queue,
        ENVIRONMENT: 'test',
        AUTH_SECRET: 'an-auth-secret-long-enough-to-seal-with',
        AUTH_URL: 'https://acme.test',
        EMAIL_FROM: 'noreply@acme.test',
        ...extra,
    } as unknown as CloudflareEnv;
}

/** Dispatch one send-email job and deliver it to the Worker's queue consumer, one message per batch. */
async function runJob(
    env: CloudflareEnv,
    attempts = 1,
    payload: Record<string, unknown> = { to: RECIPIENT, subject: 'Hi', body: '<p>Hello</p>' },
) {
    const result = await dispatch(env.OBCF_QUEUE, 'send-email', payload);
    expect(result.success).toBe(true);
    const body = sent.shift()!;
    const message = { id: String(body.meta?.id), timestamp: new Date(), body, attempts, ack: vi.fn(), retry: vi.fn() };
    const batch = { queue: 'ottabase-queue', metadata: {}, messages: [message], ackAll: vi.fn(), retryAll: vi.fn() };
    await workerHandler.queue!(batch as unknown as MessageBatch<QueuedJob<unknown>>, env);
    return { message, jobId: String(body.meta?.id) };
}

const linesWithAddress = () => logs.filter((line) => line.toLowerCase().includes(RECIPIENT));

beforeAll(async () => {
    d1 = sqliteD1();
    const result = await autoInit({
        driver: createD1Driver(d1),
        schema: getAllSchemas(),
        customMigrations: buildAppMigrations(),
        suppressIndexes: packages.suppressIndexes(),
        verbose: false,
    });
    expect(result.details.errors).toEqual([]);
});

beforeEach(() => {
    sent.length = 0;
    kv = memoryKv();
    logs = [];
    const record =
        (level: string) =>
        (...args: unknown[]) =>
            void logs.push(
                `${level} ${args.map((a) => (a instanceof Error ? `${a.name}: ${a.message}` : typeof a === 'string' ? a : JSON.stringify(a))).join(' ')}`,
            );
    vi.spyOn(console, 'log').mockImplementation(record('log'));
    vi.spyOn(console, 'info').mockImplementation(record('info'));
    vi.spyOn(console, 'warn').mockImplementation(record('warn'));
    vi.spyOn(console, 'error').mockImplementation(record('error'));
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('the send-email job, through the Worker queue consumer', () => {
    it('a mail the provider refuses fails the job: retried, not acknowledged, not logged as sent', async () => {
        const binding = refusingBinding();
        const { message } = await runJob(envWith({ OBCF_EMAIL: binding }));

        expect(binding.send).toHaveBeenCalledOnce(); // the provider really was asked
        expect({
            acked: message.ack.mock.calls.length,
            retried: message.retry.mock.calls.length,
            loggedAsSent: logs.some((line) => /Email sent/.test(line)),
        }).toEqual({ acked: 0, retried: 1, loggedAsSent: false });
        // The provider's reason reaches the log.
        expect(logs.some((line) => line.includes('E_RECIPIENT_PLAN_RESTRICTED'))).toBe(true);
    });

    it('a templated mail the provider refuses fails the job too (the sendTemplatedEmail branch)', async () => {
        const binding = refusingBinding();
        const { message } = await runJob(envWith({ OBCF_EMAIL: binding }), 1, {
            to: RECIPIENT,
            subject: 'Hi',
            template: 'default',
            data: { body: '<p>Hello</p>' },
        });

        expect(binding.send).toHaveBeenCalledOnce();
        expect({
            acked: message.ack.mock.calls.length,
            retried: message.retry.mock.calls.length,
        }).toEqual({ acked: 0, retried: 1 });
    });

    it('a refusal on the last attempt is dead-lettered and counted as failed', async () => {
        const { message, jobId } = await runJob(envWith({ OBCF_EMAIL: refusingBinding() }), 3);

        expect(message.ack).toHaveBeenCalled(); // the processor removes it after onFailure
        const stats = JSON.parse(kv.store.get('queue:stats')?.value ?? '{}');
        expect({
            dlq: kv.store.has(`queue:dlq:${jobId}`),
            failed: stats.byJobType?.['send-email']?.failed ?? 0,
            processed: stats.byJobType?.['send-email']?.processed ?? 0,
        }).toEqual({ dlq: true, failed: 1, processed: 0 });
    });

    it('with no mail provider configured the job fails too, instead of completing', async () => {
        const { message } = await runJob(envWith({}));

        expect({
            acked: message.ack.mock.calls.length,
            retried: message.retry.mock.calls.length,
        }).toEqual({ acked: 0, retried: 1 });
    });

    it('no log line carries the recipient address: refused, unconfigured, or delivered', async () => {
        await runJob(envWith({ OBCF_EMAIL: refusingBinding() }));
        await runJob(envWith({}));
        const delivered = await runJob(envWith({ OBCF_EMAIL: acceptingBinding() }));
        expect(delivered.message.ack).toHaveBeenCalled();

        expect(linesWithAddress()).toEqual([]);
    });
});

// Control (green today): the harness can see a failing send-email job. A job with nothing to send
// throws inside the real handler (assertEmailJobHasContent), so the queue retries it, then
// dead-letters it through onFailure (packages.report included) on the last attempt.
describe('control: a send-email job that throws, through the same consumer', () => {
    const empty = { to: RECIPIENT, subject: 'Hi', template: 'default' };

    it('is retried while attempts remain', async () => {
        const { message } = await runJob(envWith({ OBCF_EMAIL: acceptingBinding() }), 1, empty);
        expect({ acked: message.ack.mock.calls.length, retried: message.retry.mock.calls.length }).toEqual({
            acked: 0,
            retried: 1,
        });
    });

    it('is dead-lettered and counted as failed on the last attempt', async () => {
        const { message, jobId } = await runJob(envWith({ OBCF_EMAIL: acceptingBinding() }), 3, empty);
        expect(message.ack).toHaveBeenCalled();
        const stats = JSON.parse(kv.store.get('queue:stats')?.value ?? '{}');
        expect({
            dlq: kv.store.has(`queue:dlq:${jobId}`),
            failed: stats.byJobType?.['send-email']?.failed ?? 0,
            processed: stats.byJobType?.['send-email']?.processed ?? 0,
        }).toEqual({ dlq: true, failed: 1, processed: 0 });
    });
});
