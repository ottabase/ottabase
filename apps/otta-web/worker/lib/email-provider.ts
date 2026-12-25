// ============================================================
// The app's one outbound mail resolver
// ============================================================
// Mail leaves on one of two streams (`@ottabase/email/streams`):
//
//   transactional (the default)  sign-in links, resets, invites, receipts, ticket replies, alerts
//   bulk                         campaigns, newsletters, lifecycle sequences, status page posts
//
// Which provider carries a stream is decided in `@ottabase/email` (`/streams`, `/resolve`) from env, the same way for
// every caller. Cloudflare Email Service (the `OBCF_EMAIL` send_email binding) carries
// transactional mail only, so the bulk stream never resolves to it; SES, Resend and SMTP carry
// both. A sender that mails a list asks for the bulk stream:
//
//   const { mailer, from, error } = await resolveAppMailer(env);                     // transactional
//   const bulk = await resolveAppMailer(env, { stream: 'bulk' });                    // a newsletter
//
// This file adds the app's own policy on top: on a public demo, mail to strangers is held.
// ============================================================

import { applyEmailBrand } from './email-brand';
import {
    isDevEmailTrapConfigured,
    type EmailAddress,
    type EmailProvider,
    type Mailer,
    type PickEmailProviderOptions,
    type SendEmailResult,
} from '@ottabase/email';
import { devEmailTrapStore, resolveMailer, type ResolvedMailer } from '@ottabase/email/resolve';
import { createDevEmailTrapMailer, type DevEmailTrapStore } from '@ottabase/email/providers/dev-trap';
import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { registerConnection } from '@ottabase/ottaorm';
import { User } from '@ottabase/ottaorm/models';
import { getOttabaseConfig } from '../../ottabase/config.loader';
import { isDemoMode } from './utils';

export type AppEmailProvider = EmailProvider | 'auto';
export type ResolvedEmailProvider = EmailProvider;
export type ResolvedMailerResult = ResolvedMailer;

export function isDevTrapAvailable(env: CloudflareEnv): boolean {
    return isDevEmailTrapConfigured(env);
}

/** The dev-mail store: the dev trap's inbox, and on a public demo the mail held from strangers. */
export function getDevEmailTrapStore(env: CloudflareEnv): DevEmailTrapStore | null {
    if (!env.OBCF_KV || !(isDevTrapAvailable(env) || isDemoMode(env))) {
        return null;
    }

    return devEmailTrapStore(env);
}

/**
 * The mailer for a stream (default `transactional`), or `{ mailer: null, error }` when the
 * stream has no provider. `options.provider` names one provider for this call only (the admin's
 * test send); a named provider is never swapped for another.
 *
 * On a public demo (`DEMO_MODE`) every real transport, on either stream, is wrapped by
 * {@link holdMailToStrangers}; the dev trap already sends nothing, so it is left as is.
 */
export async function resolveAppMailer(
    env: CloudflareEnv,
    options: PickEmailProviderOptions = {},
): Promise<ResolvedMailerResult> {
    const result = await resolveMailer(withConfiguredSender(env), options);
    if (result.mailer) await applyEmailBrand(env);
    if (!result.mailer || result.provider === 'dev-trap' || !isDemoMode(env)) return result;
    return {
        ...result,
        mailer: holdMailToStrangers(result.mailer, getDevEmailTrapStore(env), (email) => hasAccount(env, email)),
    };
}

/**
 * The sender and SES region from `ottabase.config.ts` (`email.from`, `email.sesRegion`), handed to
 * the resolver as its env. The resolved config already prefers `EMAIL_FROM` and `AWS_REGION` when
 * they are set, so env still wins over the file, and the file wins over the built-in fallbacks.
 */
function withConfiguredSender(env: CloudflareEnv): CloudflareEnv {
    const email = getOttabaseConfig(env).email;
    return {
        ...env,
        ...(email?.from ? { EMAIL_FROM: email.from } : {}),
        ...(email?.sesRegion ? { AWS_REGION: email.sesRegion } : {}),
    };
}

/**
 * Anything shaped like an email address, wherever it sits in a provider's text: plain, or
 * URL-encoded (`ana%40example.com`) as it appears inside a link or a query string, which also ends
 * it at the next `&`, `?`, `=` or `/`.
 */
const ADDRESS_LIKE = /[^\s@<>()[\]"',;:&?=/%]+(?:@|%40)[^\s@<>()[\]"',;:&?=/%]+/gi;

/**
 * A provider's reason for refusing a mail, fit for a log or a job error: bounded, and with anything
 * that looks like an address taken out, since provider text can quote the recipient. The
 * providers put their code first where they have one (`E_RECIPIENT_PLAN_RESTRICTED: ...`).
 */
export function mailRefusalReason(result: Pick<SendEmailResult, 'error'> | null | undefined): string {
    const text = result?.error?.trim() || 'the mail provider refused the message';
    return text.replace(ADDRESS_LIKE, '[address]').slice(0, 300);
}

/**
 * Logs a refused send as one structured event: which mail, which provider and why, never the
 * address. For senders whose answer must not change with the outcome (resend, reset), this is the
 * only trace a refusal leaves.
 */
export function logMailRefused(mail: string, result: SendEmailResult): void {
    console.warn(
        JSON.stringify({ event: 'mail_refused', mail, provider: result.provider, reason: mailRefusalReason(result) }),
    );
}

function addressesOf(value: EmailAddress | EmailAddress[] | undefined): string[] {
    if (!value) return [];
    return (Array.isArray(value) ? value : [value]).map((address) =>
        (typeof address === 'string' ? address : address.email).trim().toLowerCase(),
    );
}

/**
 * Demo mail policy: deliver only when every recipient (to, cc and bcc) holds an account here,
 * which covers sign-up verification, password resets, an invite to an existing member and a reply
 * to someone's own ticket. Any other message is held in the dev-mail store (Admin → Dev mail) and
 * reported as sent, never delivered, so typed-in addresses (an org invite to a stranger, a status
 * page subscriber) cannot turn a public demo into a mail relay. A lookup failure holds the mail.
 */
export function holdMailToStrangers(
    mailer: Mailer,
    store: Pick<DevEmailTrapStore, 'storeMessage'> | null,
    isAccount: (email: string) => Promise<boolean>,
): Mailer {
    const held = store ? createDevEmailTrapMailer({ store, providerName: 'demo-held' }) : null;
    return {
        provider: mailer.provider,
        async send(input) {
            const recipients = [...addressesOf(input.to), ...addressesOf(input.cc), ...addressesOf(input.bcc)];
            let deliverable = recipients.length > 0;
            for (const email of recipients) {
                if (!deliverable) break;
                deliverable = await isAccount(email).catch(() => false);
            }
            if (deliverable) return mailer.send(input);

            console.warn(JSON.stringify({ event: 'demo_mail_held', recipients: recipients.length }));
            // Reported as sent, whatever the store did: a failure would make queued senders (the
            // send-email job, Beacon, Helpdesk) retry held mail. A store that could not keep the
            // copy is logged instead.
            if (!held) return { provider: 'demo-held', success: true };
            const kept = await held.send(input).catch((error: unknown) => ({
                provider: 'demo-held',
                success: false,
                error: error instanceof Error ? error.message : 'the dev-mail store failed',
            }));
            if (kept.success) return kept;
            console.warn(JSON.stringify({ event: 'demo_mail_store_failed', reason: mailRefusalReason(kept) }));
            return { provider: 'demo-held', success: true };
        },
    };
}

async function hasAccount(env: CloudflareEnv, email: string): Promise<boolean> {
    if (!env.OBCF_D1) return false;
    registerConnection('default', createD1Driver(env.OBCF_D1));
    return Boolean(await User.findByEmail(email));
}
