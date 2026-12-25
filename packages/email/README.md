# @ottabase/email

Writes mail from templates that hold in Outlook, Gmail and Apple Mail, from 320 pixels up, in light and dark, and sends
it through Cloudflare, Amazon SES, Resend or SMTP. Reach for it for every mail your app sends.

Two neighbours: [`@ottabase/postmaster`](../postmaster/README.md) handles bounces, unsubscribing and mail that comes in,
and [`@ottabase/notifications`](../notifications/README.md) sends one message by mail and on the open page.

## Install

Every app made from the `web` template has it. For another app:

```bash
pnpm --filter ./apps/my-app add "@ottabase/email@workspace:*"
```

On your machine, an app from the template keeps the mails instead of sending them, under Admin > Infrastructure > Dev
mail. In production it needs a provider: see [choose a provider](#choose-a-provider).

## Quick example

```typescript
import { sendTemplatedEmail } from '@ottabase/email/mailer';
import { resolveAppMailer } from '../lib/email-provider';

export async function sendWelcome(env: CloudflareEnv, to: string, name: string) {
    const { mailer, from, error } = await resolveAppMailer(env);
    if (!mailer) throw new Error(error ?? 'No mail provider');

    const sent = await sendTemplatedEmail(mailer, {
        from,
        to,
        template: 'default',
        subject: 'Welcome, {{name}}',
        variables: { name, url: 'https://app.example.com/start' },
        content: {
            header: 'Welcome',
            body: '<p>Hi {{name}}, your account is ready.</p><p><a href="{{url}}">Start here</a></p>',
        },
    });
    if (!sent.success) throw new Error(sent.error);
}
```

- A paragraph with nothing but a link in it becomes the button of the mail. Only the first one does.
- Whatever a person typed goes into `variables`, never into the text itself.
- A refusal does not throw. Look at `success`.

`resolveAppMailer` is otta-web's own, and puts the app's [brand](#show-your-brand) on the mail. In another app, use
`resolveMailer` from `@ottabase/email/resolve`.

To answer the request first and send afterwards, dispatch the job `send-email` with `to`, `subject` and `body` to the
[queue](../queue/README.md).

## Choose a provider

| Provider   | Set                                                                         | Carries                |
| ---------- | --------------------------------------------------------------------------- | ---------------------- |
| Cloudflare | The binding `OBCF_EMAIL`                                                    | Single mails only      |
| Amazon SES | `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, and `AWS_REGION`              | Single mails and lists |
| Resend     | `EMAIL_RESEND_API_KEY`                                                      | Single mails and lists |
| SMTP       | `EMAIL_SERVER`, such as `smtp://localhost:2525`. In Node only, not a Worker | Single mails and lists |

Set `EMAIL_FROM` as well, to an address on a domain that the provider has verified.

- For Cloudflare, follow [the guide](../../docs/CLOUDFLARE_CONFIGURATION_GUIDE.md#send-mail-through-cloudflare).
- For SES, the user in AWS needs the permission `ses:SendEmail`.

Admin > Infrastructure > Email shows which one is in use, and sends a test.

With several, the first in the table that is set and may carry the mail is taken. Name one with `EMAIL_PROVIDER`, or for
a single call with `{ provider: 'ses' }`. A named one is never swapped for another: if it is not set up, sending fails
and says why.

## Mail many people

Mail to a list, or on a schedule, is another stream. Say so:

```typescript
import { resolveMailer } from '@ottabase/email/resolve';

const { mailer, from, error } = await resolveMailer(env, { stream: 'bulk' });
if (!mailer) throw new Error(error);
```

It never goes through Cloudflare, which does not allow it: your sign-in links depend on that account. What counts is
what the mail is, not what set it off. A series that begins when somebody signs up is `bulk` too.

`EMAIL_BULK_PROVIDER` names the provider for it, and `EMAIL_BULK_FROM` the sender. Use a subdomain there, so that
complaints about a newsletter do not harm your other mail. Before you send,
[take out those who do not want it](../postmaster/README.md#quick-example).

## Write a template

```typescript
import { registerEmailTemplate } from '@ottabase/email/templates';

registerEmailTemplate({
    name: 'receipt',
    subject: 'Your receipt for {{plan}}',
    header: 'Thank you',
    body: '<p>You paid {{amount}} for {{plan}}.</p>{{#if url}}<p><a href="{{url}}">See the invoice</a></p>{{/if}}',
    footer: '<p>Questions? Answer this mail.</p>',
});
```

Send it with `template: 'receipt'` and the `variables`. A `content` of the mail replaces single parts of it.

In otta-web, put it in `src/email/templates` and list it in `index.ts` there. `minimalist` is there already: a letter,
without a card around it. Call `registerAppEmailTemplates()` before you send.

| Write                           | Get                                                                          |
| ------------------------------- | ---------------------------------------------------------------------------- |
| `{{name}}`, `{{user.name}}`     | The value, safe in HTML                                                      |
| `{{{name}}}`                    | The value as it is. Only for HTML that your own code made                    |
| `{{#if name}}…{{else}}…{{/if}}` | One or the other. Empty, `0`, `false`, missing and an empty list count as no |

Anything else throws, so a mail can never show its own code.

| Part             | Meaning                                                                                                                                                                   |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `subject`        | The subject                                                                                                                                                               |
| `header`         | The heading                                                                                                                                                               |
| `body`, `footer` | HTML                                                                                                                                                                      |
| `preheader`      | The line that an inbox shows after the subject. Without it, the beginning of the body                                                                                     |
| `text`           | The mail without HTML. Without it, it is made from the HTML, with the addresses of the links                                                                              |
| `layout`         | All the HTML around, with `{{{header}}}`, `{{{body}}}` and `{{{footer}}}` in it. Replaces the design. `{{onPrimaryColorHex}}` is the colour of text on the brand's colour |
| `button`         | How the button looks in your own `layout`, with `{{{href}}}` and `{{{label}}}`, or `DEFAULT_EMAIL_BUTTON`. Without it, a link there stays a link                          |

## Show your brand

In otta-web the name, the email logo and the colour come from the
[brand kit](../brand-engine/README.md#what-a-kit-fills-in). There is nothing to do.

In another app, set them once, where you register your templates:

```typescript
import { setEmailBrand } from '@ottabase/email';

setEmailBrand({ brandName: 'Acme', logoUrl: 'https://acme.example/logo.png', primaryColorHex: '#0c7951' });
```

A mail can have its own: put the same names into its `variables`. The logo stands in place of the name. The colour must
be written with a `#`, and the text on the button turns light or dark by itself.

## Catch mail while you work

`DEV_EMAIL_TRAP_ENABLED` keeps every mail in KV and sends none, even when a real provider is set. So a copy of your
production settings cannot write to your customers. The last 50 are kept, or as many as `DEV_EMAIL_TRAP_MAX_EMAILS`
says.

## Reference

### Entry points

| Import                        | Holds                                                                                                        |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `@ottabase/email`             | All but `resolveMailer` and SMTP. Safe in a browser                                                          |
| `@ottabase/email/mailer`      | `sendTemplatedEmail`                                                                                         |
| `@ottabase/email/resolve`     | `resolveMailer`                                                                                              |
| `@ottabase/email/templates`   | `registerEmailTemplate`, `getEmailTemplate`, `listEmailTemplates`                                            |
| `@ottabase/email/render`      | `renderEmail`, which gives `subject`, `html` and `text` without sending, `setEmailBrand` and `getEmailBrand` |
| `@ottabase/email/streams`     | `pickEmailProvider`, `EMAIL_PROVIDERS`                                                                       |
| `@ottabase/email/providers/…` | `cloudflare`, `ses`, `resend`, `nodemailer` and `dev-trap`                                                   |

### Make a mailer by hand

| Function                                                    | Takes                                      |
| ----------------------------------------------------------- | ------------------------------------------ |
| `createCloudflareMailer({ binding })`                       | `env.OBCF_EMAIL`                           |
| `createSESMailer({ accessKeyId, secretAccessKey, region })` | `region` is `us-east-1` if you say nothing |
| `createResendMailer({ apiKey })`                            |                                            |
| `createNodemailerMailer({ server })`                        | The address of an SMTP server              |
| `createDevEmailTrapMailer({ store })`                       | `createKvEmailTrapStore(env.OBCF_KV)`      |

A mailer has `send({ from, to, subject, html, text, cc, bcc, replyTo, headers, tags })`, and gives
`{ success, id, error }`. An address is a text, or `{ email, name }`. Use the second for names that people typed: a
comma or a bracket in one cannot add a recipient.

### Environment

| Name                                                  | For                                                             |
| ----------------------------------------------------- | --------------------------------------------------------------- |
| `EMAIL_FROM`, `EMAIL_BULK_FROM`                       | The senders. Bulk mail takes the first when the second is empty |
| `EMAIL_PROVIDER`, `EMAIL_BULK_PROVIDER`               | `cloudflare`, `ses`, `resend`, `nodemailer` or `dev-trap`       |
| `DEV_EMAIL_TRAP_ENABLED`, `DEV_EMAIL_TRAP_MAX_EMAILS` | The trap                                                        |

## Limits

- Cloudflare refuses a mail with a header that it does not know. On your machine it only writes a line to the log. A
  refusal begins with its code, such as `E_RECIPIENT_SUPPRESSED`.
- `tags` reach Resend only. There `kind:id` becomes a name and a value, and characters that Resend does not allow become
  `-`.
- There are no loops in templates. Make the HTML of a list in your code, and pass it with three braces.
