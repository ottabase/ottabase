/**
 * Queue Handlers
 *
 * Define your app-specific job handlers here.
 * Each handler processes a specific job type from the queue.
 *
 * @example
 * ```ts
 * // In your worker, dispatch a job:
 * await dispatch(env.OBCF_QUEUE, "send-email", {
 *   to: "user@example.com",
 *   subject: "Welcome!",
 *   template: "default",
 *   body: "<p>Thanks for joining.</p>",
 * });
 * ```
 */

import { globalKey } from '@ottabase/cf/cache-keys';
import { getEmailTemplate, sendTemplatedEmail, type EmailStream } from '@ottabase/email';
import type { JobHandler } from '@ottabase/queue';
import { registerAppEmailTemplates } from '../../src/email/templates';
import { mailRefusalReason, resolveAppMailer } from '../../worker/lib/email-provider';

/**
 * Email job payload
 */
export interface SendEmailPayload {
    to: string;
    subject: string;
    body?: string;
    template?: string;
    data?: Record<string, unknown>;
    /** `bulk` for a newsletter or any mail sent to win attention (never Cloudflare Email Service). Default `transactional`. */
    stream?: EmailStream;
}

/** The template a job names, `default` when it names none; undefined when nobody registered it. */
function jobTemplate(template?: string) {
    registerAppEmailTemplates();
    return getEmailTemplate(template || 'default');
}

/**
 * Throws when the job would mail nothing: no `body`, no `data.body`, and a template whose body is
 * only the slot. The cron bridge asks before queueing, so a bad scheduled task fails where the
 * admin sees it instead of retrying into the dead-letter queue.
 */
export function assertEmailJobHasContent({
    body,
    template,
    data,
}: Pick<SendEmailPayload, 'body' | 'template' | 'data'>) {
    if (body || data?.body) return;
    const chosen = jobTemplate(template) ?? getEmailTemplate('default')!;
    if (chosen.body === '{{{body}}}') throw new Error('send-email: nothing to send. Set payload.body or data.body.');
}

/**
 * Send email handler
 * Sends through the provider the payload's stream may use.
 *
 * A `body` with no `template` is sent as the HTML it is. Everything else goes through a template,
 * `default` when the job names none or one nobody registered. `body` takes the place of the
 * template's own; without it the template writes its own (`default` writes `data.body`).
 * `subject` and `body` are values, never template source. A mail is never sent empty.
 */
export const sendEmailHandler: JobHandler<SendEmailPayload, CloudflareEnv> = async (job, ctx) => {
    const { to, subject, body, template, data, stream } = job.payload;
    const { mailer, from, error } = await resolveAppMailer(ctx.env, {
        stream: stream === 'bulk' ? 'bulk' : 'transactional',
    });

    // A throw fails the job: the queue retries it, then dead-letters it, so a mail is never lost
    // silently. No address in these messages or the logs (the job id identifies the mail).
    if (!mailer) throw new Error(`send-email: no mail provider configured (${error ?? 'none'})`);

    let sent;
    if (body && !template) {
        sent = await mailer.send({ from, to, subject, html: body });
    } else {
        const named = jobTemplate(template);
        if (!named) console.warn(`[Queue:send-email] Unknown template "${template}", using "default"`);
        const chosen = named ?? getEmailTemplate('default')!;
        assertEmailJobHasContent(job.payload);
        sent = await sendTemplatedEmail(mailer, {
            from,
            to,
            template: body ? { ...chosen, body: '{{{body}}}' } : chosen,
            subject: '{{subject}}',
            variables: { ...data, subject, ...(body ? { body } : {}) },
        });
    }

    // The providers report a refusal as { success: false }, not a throw.
    if (!sent.success) {
        throw new Error(`send-email: the mail provider (${sent.provider}) refused it: ${mailRefusalReason(sent)}`);
    }

    console.log(`[Queue:send-email] Email sent (job ${job.meta?.id ?? 'unknown'})`);
};

/**
 * Process order job payload
 */
export interface ProcessOrderPayload {
    orderId: string | number;
    userId?: string;
    items?: Array<{ id: string; quantity: number }>;
}

/**
 * Process order handler
 * Handles order processing tasks
 */
export const processOrderHandler: JobHandler<ProcessOrderPayload, CloudflareEnv> = async (job, ctx) => {
    const { orderId, userId, items } = job.payload;
    console.log(`[Queue:process-order] Processing order ${orderId} (${items?.length || 0} items)`);

    const status = {
        status: 'processed',
        userId,
        itemCount: items?.length || 0,
        processedAt: Date.now(),
    };

    if (ctx.env.OBCF_KV) {
        await ctx.env.OBCF_KV.put(globalKey('order', String(orderId), 'status'), JSON.stringify(status), {
            expirationTtl: 86400 * 30,
        });
    }

    console.log(`[Queue:process-order] Order ${orderId} processed`);
};

/**
 * Generate report job payload
 */
export interface GenerateReportPayload {
    reportType: string;
    userId?: string;
    params?: Record<string, unknown>;
}

/**
 * Generate report handler
 * Creates reports asynchronously
 */
export const generateReportHandler: JobHandler<GenerateReportPayload, CloudflareEnv> = async (job, ctx) => {
    const { reportType, userId, params } = job.payload;
    console.log(`[Queue:generate-report] Generating ${reportType} report`);

    const report = JSON.stringify(
        { reportType, generatedBy: userId || 'system', generatedAt: Date.now(), params },
        null,
        2,
    );

    // A system artifact: the private bucket, never served by key (the public one is for user files).
    if (ctx.env.OBCF_R2_PRIVATE) {
        const key = `reports/${reportType}-${Date.now()}.json`;
        await ctx.env.OBCF_R2_PRIVATE.put(key, report);
        console.log(`[Queue:generate-report] Stored at ${key}`);
    }

    console.log(`[Queue:generate-report] Report ${reportType} generated`);
};

/**
 * Sync data job payload
 */
export interface SyncDataPayload {
    source: string;
    target: string;
    entityType?: string;
    entityIds?: string[];
}

/**
 * Sync data handler
 * Synchronizes data between systems
 */
export const syncDataHandler: JobHandler<SyncDataPayload, CloudflareEnv> = async (job, ctx) => {
    const { source, target, entityType, entityIds } = job.payload;
    console.log(`[Queue:sync-data] Syncing ${entityType || 'all'} from ${source} to ${target}`);

    const status = {
        status: 'completed',
        entityType,
        count: entityIds?.length || 0,
        syncedAt: Date.now(),
    };

    if (ctx.env.OBCF_KV) {
        await ctx.env.OBCF_KV.put(globalKey('sync', source, target, 'status'), JSON.stringify(status), {
            expirationTtl: 86400 * 7,
        });
    }

    console.log(`[Queue:sync-data] Sync completed`);
};

/**
 * Batch task job payload (for demo)
 */
export interface BatchTaskPayload {
    userId?: string;
    taskNumber?: number;
    action?: string;
    data?: unknown;
}

/**
 * Batch task handler
 * Handles batch tasks from the demo
 */
export const batchTaskHandler: JobHandler<BatchTaskPayload, CloudflareEnv> = async (job, ctx) => {
    const { userId, taskNumber, action, data } = job.payload;

    console.log(`[Queue:batch-task] Processing batch task`);
    console.log(`  User: ${userId || 'unknown'}`);
    console.log(`  Task #: ${taskNumber || 'N/A'}`);
    console.log(`  Action: ${action || 'batch-task'}`);
    console.log(`  Data: ${JSON.stringify(data || {})}`);
    console.log(`  Attempt: ${ctx.attempt}`);

    // Simulate some processing time
    await new Promise((resolve) => setTimeout(resolve, 100));

    console.log(`[Queue:batch-task] Task completed`);
};
