/**
 * Leads: what visitors send through the contact and signup sections.
 *
 * The public site posts to `LEAD_ENDPOINT` (served by the landing app), the entry is stored as a
 * `landing_leads` row, and otta-web shows it in the admin inbox and emails a digest.
 */

import { z } from 'zod';
import { EMAIL } from './fields';
import { PAGE_PATH } from './site';

export const LEAD_KINDS = ['contact', 'signup'] as const;
export type LeadKind = (typeof LEAD_KINDS)[number];

/** Where the public site's forms post (a route of the landing app). */
export const LEAD_ENDPOINT = '/api/leads';

/**
 * The Turnstile action the lead form's widget renders with and `/api/leads` checks, so a token
 * minted on another form is refused here.
 */
export const LEAD_TURNSTILE_ACTION = 'lead';

/** Per network (hashed IP): at most this many entries in the window, then 429. */
export const LEAD_RATE_LIMIT = { max: 5, windowMs: 10 * 60 * 1000 } as const;

/** Faster than a person can fill in a form: almost certainly a bot. */
export const LEAD_MIN_FILL_MS = 2500;

export const LeadInputSchema = z
    .object({
        kind: z.enum(LEAD_KINDS),
        email: z.string().trim().toLowerCase().max(254).regex(EMAIL, 'Enter an email address like name@example.com'),
        name: z.string().trim().max(120).optional().default(''),
        message: z.string().trim().max(4000).optional().default(''),
        pagePath: z.string().max(200).regex(PAGE_PATH).optional().default('/'),
    })
    .superRefine((lead, ctx) => {
        if (lead.kind !== 'contact') return;
        if (!lead.name) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['name'], message: 'Please add your name' });
        if (!lead.message) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['message'], message: 'Please write a message' });
        }
    });

export type LeadInput = z.input<typeof LeadInputSchema>;

/** A lead as the admin sees it. */
export type LeadData = {
    id: string;
    kind: LeadKind;
    email: string;
    name: string;
    message: string;
    pagePath: string;
    read: boolean;
    createdAt: string;
};

/** The `lead.created` bus payload, one per stored entry (`LandingLead.announceNew`). `at` is when it was stored. */
export type LeadCreatedEvent = {
    leadId: string;
    kind: LeadKind;
    email: string;
    name: string;
    message: string;
    pagePath: string;
    at: number;
};

/**
 * Leads as CSV for a spreadsheet. Cells are quoted, and a cell that a spreadsheet would run as
 * a formula (starting with = + - @, tab or CR) is prefixed with `'` so it stays plain text.
 */
export function leadsToCsv(leads: LeadData[]): string {
    const cell = (value: string) => {
        const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
        return `"${text.replace(/"/g, '""')}"`;
    };
    const rows = leads.map((l) => [l.createdAt, l.kind, l.name, l.email, l.message, l.pagePath].map(cell).join(','));
    return ['"Date","Type","Name","Email","Message","Page"', ...rows].join('\r\n') + '\r\n';
}

/** Text safe inside HTML, and inert as email-template syntax (braces escaped too). */
const escapeHtml = (text: string) => text.replace(/[&<>"'{}]/g, (c) => `&#${c.charCodeAt(0)};`);

/** `11 October 2026 at 09:00 UTC`: the mail is read somewhere, but nobody knows where. */
function sentAt(iso: string): string {
    const when = new Date(iso);
    const part = (options: Intl.DateTimeFormatOptions) => when.toLocaleString('en-GB', { ...options, timeZone: 'UTC' });
    return `${part({ day: 'numeric', month: 'long', year: 'numeric' })} at ${part({ hour: '2-digit', minute: '2-digit' })} UTC`;
}

/**
 * The notification email for a batch of new entries: a subject, plus an HTML header and body
 * for the mailer's default layout. Everything a visitor typed is escaped; the subject is one line.
 */
export function leadDigest(
    siteName: string,
    leads: LeadData[],
    inboxUrl?: string,
): { subject: string; header: string; body: string } {
    const first = leads[0];
    const what =
        leads.length > 1
            ? `${leads.length} new form entries`
            : first?.kind === 'signup'
              ? `new signup: ${first.email}`
              : `new message from ${first?.name || first?.email}`;
    const subject = `${siteName}: ${what}`.replace(/[\r\n{}]+/g, ' ').slice(0, 200);
    const items = leads.map((l, at) => {
        const email = escapeHtml(l.email);
        const who = l.kind === 'signup' ? 'New signup' : escapeHtml(l.name);
        // Outlook ignores `white-space`, so the visitor's own line breaks are written as breaks.
        const message = l.message ? `<p>${escapeHtml(l.message).replace(/\r?\n/g, '<br>')}</p>` : '';
        const rule = at ? 'margin:24px 0 0;padding:24px 0 0;border-top:1px solid #c9d3ce;' : '';
        // Quiet by opacity rather than a grey, which a dark mail client would leave unreadable.
        return (
            `<div style="${rule}"><p><strong>${who}</strong><br><a href="mailto:${email}">${email}</a></p>${message}` +
            `<p style="font-size:13px;line-height:20px;opacity:0.72">Sent from ${escapeHtml(l.pagePath)} on ${escapeHtml(sentAt(l.createdAt))}</p></div>`
        );
    });
    // A paragraph that is only a link: the mail template draws it as its button.
    const footer = inboxUrl ? `<p><a href="${escapeHtml(inboxUrl)}">Open the inbox</a></p>` : '';
    const header =
        leads.length > 1
            ? `${leads.length} new entries`
            : first?.kind === 'signup'
              ? 'Someone signed up'
              : `${escapeHtml(first?.name || first?.email || 'Someone')} wrote to you`;
    return { subject, header, body: items.join('') + footer };
}
