// Templates are interpolated here, not compiled: Workers refuse code generated from strings, so an
// engine that compiles templates never runs where the mail is sent. The syntax is deliberately
// small: {{name}}, {{{name}}} and {{#if name}}…{{else}}…{{/if}}.
import { DEFAULT_EMAIL_BUTTON, DEFAULT_EMAIL_LAYOUT, getEmailTemplate } from './templates';
import type {
    EmailBrand,
    EmailTemplate,
    RenderEmailOptions,
    RenderedEmail,
    TemplateContent,
    TemplateVariables,
} from './types';

const TAG = /\{\{\{\s*([\s\S]*?)\s*\}\}\}|\{\{\s*([\s\S]*?)\s*\}\}/g;
const PATH = /^[\w-]+(\.[\w-]+)*$/;
const IF = /^#if\s+([\w-]+(?:\.[\w-]+)*)$/;

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) => ESCAPES[character]);
/** For the subject and the plain-text part, which are not HTML. */
const asIs = (value: string) => value;

/** `user.name` read from own properties only, so `{{constructor}}` is empty and not a function. */
function lookup(variables: TemplateVariables, path: string): unknown {
    return path
        .split('.')
        .reduce<unknown>(
            (value, key) =>
                value && typeof value === 'object' && Object.prototype.hasOwnProperty.call(value, key)
                    ? (value as Record<string, unknown>)[key]
                    : undefined,
            variables,
        );
}

/**
 * One pass over `source`: values are written out, never read as template again. Anything outside
 * the supported syntax throws, so a template cannot mail its own source.
 */
function render(source: string, variables: TemplateVariables, escape: (value: string) => string): string {
    // One entry per open {{#if}}.
    const open: Array<{ outer: boolean; held: boolean; inElse: boolean }> = [];
    let writing = true;
    let output = '';
    let from = 0;

    for (const match of source.matchAll(TAG)) {
        const [tag, raw, plain] = match;
        const name = raw ?? plain;
        const isRaw = raw !== undefined;
        const block = open[open.length - 1];
        const condition = isRaw ? null : IF.exec(name);

        if (writing) output += source.slice(from, match.index);
        from = match.index + tag.length;

        if (condition) {
            // Besides the missing and the false: '', 0 and an empty list.
            const value = lookup(variables, condition[1]);
            const held = Array.isArray(value) ? value.length > 0 : Boolean(value);
            open.push({ outer: writing, held, inElse: false });
            writing = writing && held;
        } else if (!isRaw && name === 'else' && block && !block.inElse) {
            block.inElse = true;
            writing = block.outer && !block.held;
        } else if (!isRaw && name === '/if' && block) {
            writing = block.outer;
            open.pop();
        } else if (name !== 'else' && PATH.test(name)) {
            const value = writing ? lookup(variables, name) : undefined;
            if (value !== null && value !== undefined) output += isRaw ? String(value) : escape(String(value));
        } else {
            throw new Error(
                `Unsupported email template tag ${tag}. Use {{name}}, {{{name}}} or {{#if name}}…{{else}}…{{/if}}.`,
            );
        }
    }

    if (open.length) throw new Error('Email template has an {{#if}} without its {{/if}}.');
    return output + source.slice(from);
}

const NAMED_ENTITIES: Record<string, string> = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' ',
    ndash: '–',
    mdash: '—',
    hellip: '…',
    lsquo: '‘',
    rsquo: '’',
    ldquo: '“',
    rdquo: '”',
    euro: '€',
    pound: '£',
    copy: '©',
};

/** Plain text has no entities: undo escaping, one pass, so `&amp;lt;` reads `&lt;`. */
function decodeEntities(input: string) {
    return input.replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (entity, decimal, hex, name) => {
        if (name) return NAMED_ENTITIES[name.toLowerCase()] ?? entity;
        const code = decimal ? Number(decimal) : parseInt(hex, 16);
        return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    });
}

const stripTags = (html: string) => html.replace(/<[^>]*>/g, '');

/**
 * The plain-text part. For whoever reads it, it is the whole mail, so what the HTML says with layout
 * is said with lines: paragraphs stay apart, a list keeps its dashes, and a link keeps its address.
 *
 * `typed` marks a template's own `text`: its line breaks were written on purpose and stay.
 */
function toText(input: string, typed = false) {
    let html = input.replace(/<!--[\s\S]*?-->/g, '').replace(/<(style|script)\b[\s\S]*?<\/\1\s*>/gi, '');
    if (!typed) html = html.replace(/\s+/g, ' ');
    html = html
        .replace(/<a\s[^>]*?href\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>([\s\S]*?)<\/a>/gi, (_, double, single, inner) =>
            linkText(double ?? single ?? '', inner),
        )
        .replace(/<img\s[^>]*?alt\s*=\s*"([^"]*)"[^>]*>/gi, '$1')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<li\b[^>]*>/gi, '\n- ')
        .replace(/<\/t[dh]>/gi, ' ')
        .replace(/<\/?(p|div|h[1-6]|ul|ol|table|tr|blockquote|pre|section|article)\b[^>]*>|<hr\b[^>]*>/gi, '\n\n');
    return decodeEntities(stripTags(html))
        .replace(/[ \t]*\n[ \t]*/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

/** `Verify email: https://…`. Only an address a reader could open is written out. */
function linkText(href: string, inner: string): string {
    const label = stripTags(inner).trim();
    const address = href.trim().replace(/^mailto:/i, '');
    if (!/^(https?:|mailto:)/i.test(href.trim())) return label;
    return !label || label === address || label === href.trim() ? address : `${label}: ${address}`;
}

let brand: EmailBrand = {};

/**
 * The brand every mail of this app starts from, so no sender has to repeat it. Set once where the app
 * registers its templates; it holds nothing of a tenant or a request.
 */
export function setEmailBrand(next: EmailBrand): void {
    brand = { ...next };
}

/** The brand `setEmailBrand` set, for a sender that writes the app's name into its own words. */
export const getEmailBrand = (): Readonly<EmailBrand> => brand;
const PRIMARY = '#0c7951';
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** The brand color a mail is drawn in, and the ink that can be read on it. Anything but a hex is ignored. */
function brandColors(variables: TemplateVariables) {
    const given = typeof variables.primaryColorHex === 'string' ? variables.primaryColorHex.trim() : '';
    const primaryColorHex = HEX.test(given) ? given : PRIMARY;
    const full = primaryColorHex.length === 4 ? primaryColorHex.replace(/[0-9a-f]/gi, '$&$&') : primaryColorHex;
    const [r, g, b] = [1, 3, 5].map((at) => {
        const channel = parseInt(full.slice(at, at + 2), 16) / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    // Where white and the dark ink are equally far from the color.
    return { primaryColorHex, onPrimaryColorHex: luminance > 0.2 ? '#0c1713' : '#ffffff' };
}

/** A paragraph that is nothing but a link: the sender's way of saying "this is what to do". */
const ACTION = /<p>\s*<a\s[^>]*?href="([^"<>]*)"[^>]*>([^<]+)<\/a>\s*<\/p>/i;

/** The body with its first such paragraph drawn as the layout's button. */
function withButton(body: string, button: string | undefined, variables: TemplateVariables): string {
    if (!button) return body;
    // Both parts are cut from HTML that is already escaped, so the button writes them as they are.
    return body.replace(ACTION, (_, href: string, label: string) =>
        render(button, { ...variables, href, label: label.trim() }, escapeHtml),
    );
}

/** Enough of the body to fill an inbox line. The action's address says nothing there, so links are words. */
function opening(body: string): string {
    const words = toText(body.replace(ACTION, '').replace(/<\/?a\b[^>]*>/gi, '')).replace(/\s+/g, ' ');
    if (words.length <= 140) return words;
    return `${words.slice(0, 139).replace(/\s+\S*$/, '')}…`;
}

function resolveTemplate(template: string | EmailTemplate) {
    if (typeof template === 'string') {
        const resolved = getEmailTemplate(template);
        if (!resolved) {
            throw new Error(`Email template not found: ${template}`);
        }
        return resolved;
    }

    return template;
}

export function renderEmail(options: RenderEmailOptions): RenderedEmail {
    const template = resolveTemplate(options.template);
    // An `appName` the sender passes is a name of its own, so the app's does not go over it.
    const { brandName, ...look } = brand;
    const variables: TemplateVariables = {
        ...look,
        ...(options.variables?.appName ? {} : { brandName }),
        ...options.variables,
    };
    // No `content` means "use the template's own sections"; never an empty body override.
    const content: TemplateContent = options.content ?? {};

    const headerSource = content.header ?? template.header ?? '';
    const bodySource = content.body ?? template.body;
    const footerSource = content.footer ?? template.footer ?? '';

    if (!bodySource) {
        throw new Error('Email template requires body content.');
    }

    const header = render(headerSource, variables, escapeHtml);
    const body = render(bodySource, variables, escapeHtml);
    const footer = render(footerSource, variables, escapeHtml);
    const sections = { ...variables, header, body, footer };

    const preheaderSource = content.preheader ?? template.preheader;
    const dressed = {
        ...sections,
        ...brandColors(variables),
        preheader: preheaderSource === undefined ? opening(body) : render(preheaderSource, variables, asIs),
    };
    const button = template.button ?? (template.layout ? undefined : DEFAULT_EMAIL_BUTTON);
    const html = render(
        template.layout ?? DEFAULT_EMAIL_LAYOUT,
        { ...dressed, body: withButton(body, button, dressed) },
        escapeHtml,
    );
    const subject = render(options.subject ?? template.subject ?? 'Notification', sections, asIs);
    // Escaped like the HTML, so toText reads a value's `<` and `&` back as typed.
    const text = template.text
        ? toText(render(template.text, sections, escapeHtml), true)
        : [header, body, footer]
              .map((part) => toText(part))
              .filter(Boolean)
              .join('\n\n');

    return { subject, html, text };
}
