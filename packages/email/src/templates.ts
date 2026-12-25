import type { EmailTemplate } from './types';

/**
 * Who the mail is from: the logo where the sender has one, else one stroke in the brand color with the
 * name after it. Drawn with table cells, so it shows before any image is allowed to load.
 */
export const brandRow = (
    space: string,
): string => `{{#if logoUrl}}<img src="{{logoUrl}}" alt="{{#if brandName}}{{brandName}}{{else}}{{appName}}{{/if}}" height="32" style="display:block;height:32px;width:auto;max-width:200px;margin:0 0 ${space};border:0;" />{{else}}<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 ${space};">
                  <tr>
                    <td style="vertical-align:middle;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="36" height="6" bgcolor="{{primaryColorHex}}" style="width:36px;height:6px;border-radius:6px;background:{{primaryColorHex}};font-size:0;line-height:0;">&nbsp;</td></tr></table></td>
                    <td class="email-brand" style="vertical-align:middle;padding-left:12px;font-size:16px;line-height:20px;font-weight:700;letter-spacing:-0.02em;color:#0c1713;">{{#if brandName}}{{brandName}}{{else}}{{appName}}{{/if}}</td>
                  </tr>
                </table>{{/if}}`;

/**
 * The one action of a mail, drawn so that every client shows it: a table cell carries the color (Outlook
 * on Windows ignores padding and radius on a link, and gets its padding from `mso-padding-alt`), and the
 * whole of it is an ordinary link.
 */
export const DEFAULT_EMAIL_BUTTON = `<table role="presentation" class="email-button" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0;border-collapse:separate;">
              <tr>
                <td bgcolor="{{primaryColorHex}}" align="center" style="background:{{primaryColorHex}};border-radius:10px;mso-padding-alt:15px 26px;">
                  <a href="{{{href}}}" style="display:block;padding:15px 26px;border-radius:10px;color:{{onPrimaryColorHex}};font-size:16px;line-height:20px;font-weight:600;text-decoration:none;">{{{label}}}</a>
                </td>
              </tr>
            </table>`;

/** The hidden preheader. The invisible filler after it keeps the inbox from reading on into the mail. */
export const EMAIL_PREHEADER = `{{#if preheader}}<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:transparent;mso-hide:all;">{{preheader}}${'&#847;&zwnj;&nbsp;'.repeat(60)}</div>{{/if}}`;

/**
 * Tables and inline styles for what must hold everywhere; the `<style>` block only adds what a client
 * may drop: the dark scheme, the narrow screen, and the spacing of the sender's own paragraphs.
 *
 * Brand values arrive as variables, all optional: `brandName` (or `appName`), `logoUrl` and
 * `primaryColorHex`. `onPrimaryColorHex` is worked out from the color.
 */
export const DEFAULT_EMAIL_LAYOUT = `<!doctype html>
<html lang="{{#if lang}}{{lang}}{{else}}en{{/if}}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="x-apple-disable-message-reformatting" />
    <meta name="format-detection" content="telephone=no, date=no, address=no, email=no" />
    <meta name="color-scheme" content="light dark" />
    <meta name="supported-color-schemes" content="light dark" />
    <title>{{subject}}</title>
    <style>
      :root { color-scheme: light dark; supported-color-schemes: light dark; }
      .email-body p { margin: 0 0 16px; }
      .email-body > :last-child, .email-footer > :last-child { margin-bottom: 0 !important; }
      .email-footer p { margin: 0 0 8px; }
      .email-body a { color: inherit; }
      .email-footer a { color: inherit; }
      @media (max-width: 480px) {
        .email-page { padding: 0 !important; }
        .email-page, .email-root { background: #ffffff !important; }
        .email-card { padding: 32px 24px !important; border: 0 !important; border-radius: 0 !important; }
        .email-header { font-size: 26px !important; line-height: 30px !important; }
        .email-button { width: 100% !important; }
      }
      @media (prefers-color-scheme: dark) {
        .email-page, .email-root { background: #0a100e !important; }
        .email-card { background: #121916 !important; border-color: #242e29 !important; }
        .email-brand, .email-header, .email-body { color: #eaf1ed !important; }
        .email-footer { color: #97a59f !important; border-color: #242e29 !important; }
      }
      [data-ogsc] .email-brand, [data-ogsc] .email-header, [data-ogsc] .email-body { color: #eaf1ed !important; }
      [data-ogsc] .email-footer { color: #97a59f !important; }
      [data-ogsb] .email-page { background: #0a100e !important; }
      [data-ogsb] .email-card { background: #121916 !important; }
    </style>
  </head>
  <body class="email-root" style="margin:0;padding:0;width:100%;background:#f2f5f4;-webkit-text-size-adjust:100%;">
    ${EMAIL_PREHEADER}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
      <tr>
        <td class="email-page" align="center" bgcolor="#f2f5f4" style="background:#f2f5f4;padding:40px 16px;">
          <!--[if mso]><table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;margin:0 auto;border-collapse:separate;">
            <tr>
              <td class="email-card" align="left" bgcolor="#ffffff" style="background:#ffffff;border:1px solid #dae2de;border-radius:14px;padding:40px;font-family:Inter,'Segoe UI',-apple-system,BlinkMacSystemFont,Roboto,'Helvetica Neue',Arial,sans-serif;">
                ${brandRow('28px')}
                {{#if header}}<h1 class="email-header" style="margin:0 0 20px;font-size:30px;line-height:34px;font-weight:700;letter-spacing:-0.03em;color:#0c1713;">{{{header}}}</h1>{{/if}}
                <div style="font-size:16px;line-height:26px;color:#0c1713;"><div class="email-body">{{{body}}}</div></div>
                {{#if footer}}<div class="email-footer" style="margin-top:32px;padding-top:20px;border-top:1px solid #dae2de;font-size:13px;line-height:20px;color:#54635d;">{{{footer}}}</div>{{/if}}
              </td>
            </tr>
          </table>
          <!--[if mso]></td></tr></table><![endif]-->
        </td>
      </tr>
    </table>
  </body>
</html>`;

const templateRegistry = new Map<string, EmailTemplate>();

export function registerEmailTemplate(template: EmailTemplate) {
    templateRegistry.set(template.name, template);
    return template;
}

export function getEmailTemplate(name: string) {
    return templateRegistry.get(name);
}

export function listEmailTemplates() {
    return Array.from(templateRegistry.keys());
}

// The variables `header` is text (escaped); `body` and `footer` are HTML the sender built.
export const defaultTemplate = registerEmailTemplate({
    name: 'default',
    subject: '{{subject}}',
    layout: DEFAULT_EMAIL_LAYOUT,
    button: DEFAULT_EMAIL_BUTTON,
    header: '{{header}}',
    body: '{{{body}}}',
    footer: '{{{footer}}}',
});
