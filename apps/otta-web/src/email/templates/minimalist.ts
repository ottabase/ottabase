import { brandRow, DEFAULT_EMAIL_BUTTON, EMAIL_PREHEADER, type EmailTemplate } from '@ottabase/email';

// A letter: no card and no ground of its own, only the name, the words and what to do. The dark scheme
// is the reader's own background, so nothing has to be repainted.
export const minimalistTemplate: EmailTemplate = {
    name: 'minimalist',
    subject: '{{subject}}',
    layout: `<!doctype html>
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
      .email-body p { margin: 0 0 18px; }
      .email-body > :last-child, .email-footer > :last-child { margin-bottom: 0 !important; }
      .email-footer p { margin: 0 0 8px; }
      .email-body a, .email-footer a { color: inherit; }
      @media (max-width: 480px) {
        .email-shell { padding: 32px 24px !important; }
        .email-button { width: 100% !important; }
      }
      @media (prefers-color-scheme: dark) {
        .email-root, .email-shell { background: #0a100e !important; }
        .email-brand, .email-header, .email-body { color: #eaf1ed !important; }
        .email-footer { color: #97a59f !important; }
      }
      [data-ogsc] .email-brand, [data-ogsc] .email-header, [data-ogsc] .email-body { color: #eaf1ed !important; }
      [data-ogsc] .email-footer { color: #97a59f !important; }
      [data-ogsb] .email-shell { background: #0a100e !important; }
    </style>
  </head>
  <body class="email-root" style="margin:0;padding:0;width:100%;background:#ffffff;-webkit-text-size-adjust:100%;">
    ${EMAIL_PREHEADER}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
      <tr>
        <td class="email-shell" align="center" bgcolor="#ffffff" style="background:#ffffff;padding:56px 32px 64px;">
          <!--[if mso]><table role="presentation" width="520" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;margin:0 auto;">
            <tr>
              <td align="left" style="font-family:Inter,'Segoe UI',-apple-system,BlinkMacSystemFont,Roboto,'Helvetica Neue',Arial,sans-serif;">
                ${brandRow('40px')}
                {{#if header}}<h1 class="email-header" style="margin:0 0 20px;font-size:22px;line-height:28px;font-weight:700;letter-spacing:-0.025em;color:#0c1713;">{{{header}}}</h1>{{/if}}
                <div style="font-size:17px;line-height:28px;color:#0c1713;"><div class="email-body">{{{body}}}</div></div>
                {{#if footer}}<div class="email-footer" style="margin-top:40px;font-size:13px;line-height:20px;color:#54635d;">{{{footer}}}</div>{{/if}}
              </td>
            </tr>
          </table>
          <!--[if mso]></td></tr></table><![endif]-->
        </td>
      </tr>
    </table>
  </body>
</html>`,
    // As the default template: `header` is text (escaped), `body` and `footer` are HTML.
    header: '{{header}}',
    body: '{{{body}}}',
    footer: '{{{footer}}}',
    button: DEFAULT_EMAIL_BUTTON,
};
