// ============================================================
// Postmaster (@ottabase/postmaster): the half of email that is not sending
// ============================================================
// Inbound mail from Cloudflare Email Routing lands on the bus as `email.inbound`; bounces and
// complaints are recorded as suppressions and emitted as `email.provider`, whichever provider
// reports them: Resend and SES call a webhook, Cloudflare Email Service puts events on the app
// queue (`withProviderEvents` below; the event subscription is yours to create, see
// packages/postmaster/README.md). Unsubscribe links are signed with EMAIL_UNSUBSCRIBE_SECRET and
// resolve against AUTH_URL. Transactional mail (magic links) is NOT guarded: a password reset
// must go out. List senders wrap their mailer: `suppressions.guard(mailer, appId, 'newsletter')`.
// ============================================================

import {
    createInboundEmailHandler,
    createPostmasterPackage,
    createProviderEventRecorder,
    createSuppressions,
    createUnsubscribe,
    isCloudflareEmailEvent,
    parseCloudflareEmailEvent,
    type ProviderEvent,
    type Unsubscribe,
} from '@ottabase/postmaster';
import { redactErrorForLog } from '@ottabase/utils/http-errors';
import { getOttabaseConfig } from '../config.loader';
import { events } from '../events';
import { ensureDbConnection } from '../../worker/lib/db-utils';

/** The app's suppression list, backed by `email_suppressions`. */
export const suppressions = createSuppressions();

const unsubscribers = new Map<string, Unsubscribe>();

/** Signed unsubscribe links for this env, or null until EMAIL_UNSUBSCRIBE_SECRET is set. */
export function unsubscribeFor(env: CloudflareEnv): Unsubscribe | null {
    const secret = env.EMAIL_UNSUBSCRIBE_SECRET;
    if (!secret) return null;
    const url = new URL('/api/email/hooks/unsubscribe', env.AUTH_URL || 'http://localhost:3003').toString();
    const key = `${secret}|${url}`;
    let minter = unsubscribers.get(key);
    if (!minter) {
        minter = createUnsubscribe({ secret, url });
        unsubscribers.set(key, minter);
    }
    return minter;
}

const appIdOf = (env: CloudflareEnv) => getOttabaseConfig(env).appId;
/** A bounce, complaint or delivery, after its suppression was recorded: on the bus for whoever reads it. */
const onProviderEvent = async (event: ProviderEvent, env: CloudflareEnv) => {
    await events.emit(env, 'email.provider', event);
};

export const postmasterPackage = createPostmasterPackage<CloudflareEnv>({
    appId: appIdOf,
    suppressions,
    unsubscribe: unsubscribeFor,
    resend: { webhookSecret: (env) => env.EMAIL_RESEND_WEBHOOK_SECRET },
    ses: { pathSecret: (env) => env.EMAIL_SES_WEBHOOK_SECRET },
    onProviderEvent,
    onUnsubscribe: async (entry, env) => {
        await events.emit(env, 'email.unsubscribed', entry);
    },
    onResubscribe: async (entry, env) => {
        await events.emit(env, 'email.resubscribed', entry);
    },
});

/**
 * The Worker's `email()` export. Email Routing is the gate (only addresses routed to this
 * Worker arrive), so every message is accepted and put on the bus for whichever package
 * wants it: a support desk threading by `mail.tag`, a lifecycle package reading replies.
 */
export const handleInboundEmail = createInboundEmailHandler<CloudflareEnv>({
    onMessage: async (mail, env, ctx) => {
        ensureDbConnection(env);
        await events.emit(env, 'email.inbound', mail, { defer: (work) => ctx.waitUntil(work) });
    },
    onError: (error) => console.error('[postmaster] inbound email rejected', redactErrorForLog(error)),
});

// ── Cloudflare Email Service events ──────────────────────────
// Cloudflare has no bounce webhook. It publishes what became of each message it sent (delivered,
// bounced, complained, ...) to a Queue through an event subscription, and this Worker is that
// queue's consumer, so the events arrive in the same `queue()` batches as the app's own jobs.

const recordProviderEvent = createProviderEventRecorder<CloudflareEnv>({
    appId: appIdOf,
    suppressions,
    onProviderEvent,
});

type QueueHandler<Body> = (batch: MessageBatch<Body>, env: CloudflareEnv) => Promise<void>;

/**
 * Wraps the Worker's `queue()` handler: a message that is a Cloudflare Email Service event is
 * recorded here exactly as a Resend or SES webhook is (a hard bounce or a complaint becomes a
 * `*` suppression, then `email.provider` on the bus) and acknowledged; every other message goes
 * on to the job handler untouched. An event that cannot be recorded is retried, up to the
 * consumer's `max_retries` (3 by default), then dropped with the error logged: give the consumer a
 * `dead_letter_queue` in wrangler.jsonc to keep those.
 */
export function withProviderEvents<Body>(handler: QueueHandler<Body>): QueueHandler<Body> {
    return async (batch, env) => {
        const jobs: (typeof batch.messages)[number][] = [];
        for (const message of batch.messages) {
            if (!isCloudflareEmailEvent(message.body)) {
                jobs.push(message);
                continue;
            }
            try {
                // A queue batch can run in an isolate that never served a request: connect the ORM first.
                ensureDbConnection(env);
                await recordProviderEvent(env, parseCloudflareEmailEvent(message.body)!);
                message.ack();
            } catch (error) {
                console.error('[postmaster] Cloudflare email event not recorded', redactErrorForLog(error));
                message.retry();
            }
        }
        if (jobs.length === batch.messages.length) return handler(batch, env);
        if (jobs.length === 0) return;
        // Only `messages` differs; the rest of the batch is passed through as it came.
        return handler(
            {
                queue: batch.queue,
                metadata: batch.metadata,
                messages: jobs,
                ackAll: () => batch.ackAll(),
                retryAll: (options) => batch.retryAll(options),
            },
            env,
        );
    };
}
