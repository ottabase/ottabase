// ============================================================
// @ottabase/notifications - Email Channel
// ============================================================

import type { Mailer } from '@ottabase/email';
import { renderEmail } from '@ottabase/email/render';
import { sanitizeUrl } from '@ottabase/utils/sanitize';
import type { Notification, NotificationChannelHandler, SendResult } from '../types';

/**
 * Email channel configuration
 */
export interface EmailChannelConfig {
    /** Email mailer instance */
    mailer: Mailer;
    /** Default from address */
    from: string;
    /** Default reply-to address */
    replyTo?: string;
    /** The name at the top of the mail: your app's. */
    brandName?: string;
}

// Template source, filled from variables: what a notification says is written out escaped, never
// read as template or as HTML.
const MAIL = {
    header: '{{title}}',
    body: '<p>{{message}}</p>{{#if actionUrl}}<p><a href="{{actionUrl}}">{{actionText}}</a></p>{{/if}}',
};

/**
 * Email notification channel handler
 *
 * @example
 * ```typescript
 * import { createResendMailer } from "@ottabase/email/providers/resend";
 * import { EmailChannel } from "@ottabase/notifications/channels";
 *
 * const mailer = createResendMailer({ apiKey: "..." });
 * const emailChannel = new EmailChannel({
 *   mailer,
 *   from: "noreply@example.com"
 * });
 *
 * await emailChannel.send(notification);
 * ```
 */
export class EmailChannel implements NotificationChannelHandler {
    name = 'email' as const;
    private config: EmailChannelConfig;

    constructor(config: EmailChannelConfig) {
        this.config = config;
    }

    async send(notification: Notification): Promise<SendResult> {
        try {
            if (!notification.recipient.email) {
                return {
                    success: false,
                    error: 'No email address provided for recipient',
                };
            }

            const { payload } = notification;
            const from = this.config.from;
            const replyTo = this.config.replyTo;

            // sanitizeUrl blocks javascript: and protocol-relative (//evil.com) links
            const actionUrl = payload.actionUrl && payload.actionText ? sanitizeUrl(payload.actionUrl) : '#';
            const { html, text } = renderEmail({
                template: 'default',
                subject: '{{title}}',
                content: MAIL,
                variables: {
                    title: payload.title,
                    message: payload.message,
                    actionUrl: actionUrl === '#' ? '' : actionUrl,
                    actionText: payload.actionText, // Only a name of its own: undefined would go over the app's
                    ...(this.config.brandName && { brandName: this.config.brandName }),
                },
            });

            const result = await this.config.mailer.send({
                to: notification.recipient.email,
                from,
                replyTo,
                subject: payload.title,
                html,
                text,
            });

            if (result.success) {
                return {
                    success: true,
                    messageId: result.id,
                    metadata: { provider: 'email' },
                };
            } else {
                return {
                    success: false,
                    error: result.error || 'Failed to send email',
                };
            }
        } catch (error) {
            return {
                success: false,
                error: error instanceof Error ? error.message : 'Unknown error',
            };
        }
    }

    async isAvailable(): Promise<boolean> {
        return !!this.config.mailer;
    }
}

/**
 * Create an email notification channel
 */
export function createEmailChannel(config: EmailChannelConfig): EmailChannel {
    return new EmailChannel(config);
}
