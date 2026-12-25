export type EmailAddress =
    | string
    | {
          email: string;
          name?: string;
      };

export type TemplateVariables = Record<string, unknown>;

export interface TemplateContent {
    header?: string;
    /** Overrides the template body; omit to use the template's own. */
    body?: string;
    footer?: string;
    /** Overrides the template's preheader; see `EmailTemplate.preheader`. */
    preheader?: string;
}

/** Whose mail it is. Each is also a variable of the same name, and a mail's own variable wins. */
export interface EmailBrand {
    brandName?: string;
    logoUrl?: string;
    /** `#rgb` or `#rrggbb`. */
    primaryColorHex?: string;
}

export interface EmailTemplate {
    name: string;
    subject?: string;
    layout?: string;
    header?: string;
    body?: string;
    footer?: string;
    /**
     * The line an inbox shows after the subject, hidden in the open mail. Text, not HTML. Without one the
     * start of the body is used, so the inbox never repeats the heading.
     */
    preheader?: string;
    /**
     * How the layout draws its one action. The first paragraph of the body that holds nothing but a link
     * is rendered through this, with `{{{href}}}` and `{{{label}}}`. A template with a layout of its own
     * and no `button` keeps the link as it is.
     */
    button?: string;
    text?: string;
}

export interface RenderedEmail {
    subject: string;
    html: string;
    text?: string;
}

export interface SendEmailInput {
    from: EmailAddress;
    to: EmailAddress | EmailAddress[];
    subject: string;
    html: string;
    text?: string;
    cc?: EmailAddress | EmailAddress[];
    bcc?: EmailAddress | EmailAddress[];
    replyTo?: EmailAddress;
    headers?: Record<string, string>;
    tags?: string[];
}

export interface SendEmailResult {
    provider: string;
    success: boolean;
    id?: string;
    error?: string;
    raw?: unknown;
}

export interface Mailer {
    provider: string;
    send: (input: SendEmailInput) => Promise<SendEmailResult>;
}

export interface RenderEmailOptions {
    template: string | EmailTemplate;
    variables?: TemplateVariables;
    content?: TemplateContent;
    subject?: string;
}

export interface TemplatedEmailInput extends Omit<SendEmailInput, 'subject' | 'html' | 'text'>, RenderEmailOptions {}
