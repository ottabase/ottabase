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

import {
    isDevEmailTrapConfigured,
    type EmailAddress,
    type EmailProvider,
    type Mailer,
    type PickEmailProviderOptions,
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
            // Reported as sent: a failure would make queued senders (Beacon, Helpdesk) retry forever.
            return held ? held.send(input) : { provider: 'demo-held', success: true };
        },
    };
}

async function hasAccount(env: CloudflareEnv, email: string): Promise<boolean> {
    if (!env.OBCF_D1) return false;
    registerConnection('default', createD1Driver(env.OBCF_D1));
    return Boolean(await User.findByEmail(email));
}
