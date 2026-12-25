// ============================================================
// @ottabase/auth - Magic Link (Email) Sender
// ============================================================
// A sign-in link is transactional mail, so it goes through whichever provider carries the
// transactional stream: `resolveMailer` in `@ottabase/email/resolve` reads the env the same way the
// app's own mailer does (the dev trap locally, then Cloudflare Email Service, SES, Resend, SMTP;
// `EMAIL_PROVIDER` names one). There is no provider list of auth's own to keep in step.
// ============================================================

import { sendTemplatedEmail } from '@ottabase/email/mailer';
import { getEmailBrand } from '@ottabase/email/render';
import { resolveMailer, type ResolvedMailer } from '@ottabase/email/resolve';
import { pickEmailProvider } from '@ottabase/email/streams';
import type { ProviderEnv } from './types';

export { isDevEmailTrapConfigured } from '@ottabase/email/streams';
export type { DevEmailTrapAddress, DevEmailTrapMessage, DevEmailTrapStore } from '@ottabase/email/providers/dev-trap';

export interface MagicLinkSendParams {
    identifier: string;
    url: string;
    expires?: Date;
}

export interface MagicLinkSender {
    id: 'email';
    send: (params: MagicLinkSendParams) => Promise<void>;
}

/** The mailer a sign-in link goes through, and its sender. */
export type MagicLinkMailer = () => Promise<Pick<ResolvedMailer, 'mailer' | 'from' | 'error'>>;

export interface MagicLinkTemplateOptions {
    from?: string;
    subject?: string;
    appName?: string;
    /**
     * Builds the mailer. Default: `resolveMailer(env)`. An app with a mail policy of its own (a
     * public demo that holds mail to strangers) passes its own resolver so sign-in links follow it.
     */
    mailer?: MagicLinkMailer;
}

// Template source, filled from `variables`: a value is never spliced into the template itself.
// The link is the server's own, percent-encoded URL, so it goes in raw.
const MAGIC_LINK_EMAIL = {
    header: 'Sign in to {{appName}}',
    body: '<p>Use this link to sign in. If you did not ask for it, ignore this email.</p><p><a href="{{{url}}}">Sign in</a></p>',
    footer: '{{#if minutes}}<p>The link works once, for the next {{minutes}} minutes.</p>{{/if}}',
};

/**
 * The sender of sign-in links for this env, or `null` when no provider carries transactional
 * mail. The mailer is built on the first send, so asking whether sign-in links are available
 * never loads a provider.
 */
export function resolveMagicLinkSender(
    env: ProviderEnv,
    options: MagicLinkTemplateOptions = {},
): MagicLinkSender | null {
    if (!pickEmailProvider(env).provider) return null;
    return {
        id: 'email',
        async send({ identifier, url, expires }) {
            const resolved = await (options.mailer ? options.mailer() : resolveMailer(env));
            if (!resolved.mailer) throw new Error(resolved.error || 'No mail provider is configured');
            // Read now: the app's mailer is what puts its brand on the mails
            const appName = options.appName || getEmailBrand().brandName || 'Ottabase';
            // Said as time left: a clock time would be in nobody's zone
            const minutes = expires && Math.max(1, Math.round((expires.getTime() - Date.now()) / 60_000));
            const result = await sendTemplatedEmail(resolved.mailer, {
                from: options.from || resolved.from,
                to: identifier,
                template: 'default',
                subject: options.subject || 'Sign in to {{appName}}',
                variables: { url, email: identifier, appName, minutes },
                content: MAGIC_LINK_EMAIL,
            });
            if (!result.success) {
                throw new Error(result.error || 'Failed to send magic link email');
            }
        },
    };
}
