# @ottabase/postmaster

Handles the mail that you do not send: messages that people write to your app, addresses that bounced, complaints, and
people who no longer want your newsletter. Reach for it when your app should read mail, or before you mail a list.

To write and send mail, use [`@ottabase/email`](../email/README.md).

## Install

```bash
pnpm otta add postmaster my-app
```

[`otta add`](../cli/README.md#add-a-package-to-an-app) writes the composition `ottabase/packages/postmaster.ts` and the
line in the package list. Then [run the migrations](../kernel/README.md#install-packages-in-an-app) to create its table.
otta-web and the `saas` preset already have it.

Set these as secrets for what you use:

| Secret                        | For                                                                                     |
| ----------------------------- | --------------------------------------------------------------------------------------- |
| `EMAIL_UNSUBSCRIBE_SECRET`    | Links to unsubscribe. 16 characters or more. Never change it, or old links stop working |
| `EMAIL_RESEND_WEBHOOK_SECRET` | Bounces from Resend. Resend shows it: `whsec_…`                                         |
| `EMAIL_SES_WEBHOOK_SECRET`    | Bounces from Amazon SES. You make it up. Without it the route answers 503               |

A route whose secret is missing answers 503, so nobody can report an address as dead in your name.

## Quick example

Before you write to a list, let the package take out those who should not get it, and add the link to unsubscribe:

```typescript
import { suppressions, unsubscribeFor } from '../../ottabase/packages/postmaster';
import type { Mailer, SendEmailInput } from '@ottabase/email';

export async function sendNews(env: CloudflareEnv, mailer: Mailer, to: string) {
    const list = suppressions.guard(mailer, 'my-app', 'newsletter');
    const mail: SendEmailInput = { from: 'news@acme.example', to, subject: 'What is new', html: '<p>…</p>' };
    const unsubscribe = unsubscribeFor(env);
    if (!unsubscribe) throw new Error('Set EMAIL_UNSUBSCRIBE_SECRET');
    return list.send(await unsubscribe.withHeaders(mail, { appId: 'my-app', address: to, list: 'newsletter' }));
}
```

Mail apps then show their own button to unsubscribe. For a link in the text, use `await unsubscribe.link(claims)`. Send
one mail to each person, because the link is theirs.

When everybody was taken out, nothing is sent, and the result has the error `SUPPRESSED`.

Do not do this for mail that somebody asked for, such as a new password.

## Keep a list of who not to write to

```typescript
import { suppressions } from '../../ottabase/packages/postmaster';

await suppressions.suppress('my-app', 'ada@example.com', 'manual');
await suppressions.suppress('my-app', 'bob@example.com', 'unsubscribe', { list: 'newsletter' });
const blocked = await suppressions.isSuppressed('my-app', 'bob@example.com', 'newsletter');
console.log(blocked);
```

Without a `list` it means every list. `unsuppress` takes an address off again, and `list` shows them.

A hard bounce or a complaint is put on every list by itself. A soft bounce, such as a full mailbox, is not.

## Hear about bounces

Tell your provider where to report:

| Provider   | What to do                                                                                                        |
| ---------- | ----------------------------------------------------------------------------------------------------------------- |
| Resend     | Add a webhook to `https://app.example.com/api/email/hooks/resend`                                                 |
| Amazon SES | Add an SNS subscription to `https://app.example.com/api/email/hooks/ses/<your secret>`. It is confirmed by itself |
| Cloudflare | Subscribe the app's queue to the events, as below                                                                 |

Each report then goes over the [bus](../events/README.md) as `email.provider`.

### Cloudflare Email Service

Cloudflare has no webhook. It puts the events on a queue. otta-web reads them from the queue that it has for its own
jobs, so one command for each domain you send from, and for each environment, is enough:

```bash
npx wrangler queues subscription create ottabase-queue \
    --source email.sending --zone-id <ZONE_ID> --domain acme.example \
    --events message.bounced,message.complained
```

Take the queue's name from `queues.consumers` in `wrangler.jsonc`. You can also do it in the dashboard, on the queue's
page under Subscriptions. Add `message.delivered` only if something reads it, since it is one event for each mail.

An event that cannot be recorded is tried again, and then lost. Give the queue a `dead_letter_queue` to keep it.

In a Worker of your own, do what `withProviderEvents` does in otta-web's composition:

```typescript
import { createProviderEventRecorder, createSuppressions } from '@ottabase/postmaster';
import { isCloudflareEmailEvent, parseCloudflareEmailEvent } from '@ottabase/postmaster';

const record = createProviderEventRecorder<CloudflareEnv>({
    appId: () => 'my-app',
    suppressions: createSuppressions(),
});

export async function readEvent(env: CloudflareEnv, message: Message) {
    const event = isCloudflareEmailEvent(message.body) ? parseCloudflareEmailEvent(message.body) : null;
    if (!event) return false;
    await record(env, event);
    message.ack();
    return true;
}
```

## Read mail that comes in

In Cloudflare, under Email Routing, send an address to your Worker. Each mail then arrives on the bus. List a subscriber
in the `events` of a [manifest](../events/README.md):

```typescript
import type { Subscription } from '@ottabase/events';
import type { InboundEmail } from '@ottabase/postmaster';

export const readMail: Subscription<CloudflareEnv, InboundEmail> = {
    event: 'email.inbound',
    name: 'support:file-mail',
    handler: async ({ payload }) => {
        console.log(payload.from?.address, payload.subject, payload.text, payload.attachments.length);
    },
};
```

To know what a reply is about, put a code into the address: a mail to `support+t0k3n@acme.example` has the `tag`
`t0k3n`.

Anybody can write any name as the sender. Before you act on who it is from, ask Cloudflare's own check:

```typescript
import { passesDmarc, type InboundEmail } from '@ottabase/postmaster';

export const isGenuine = (mail: InboundEmail) => passesDmarc(mail.edgeHeaders, 'mx.cloudflare.net', mail.from?.address);
```

Always give it `edgeHeaders`. The sender can write anything into `headers`, but not into these.

otta-web takes every address that is routed to it. To refuse some, pass `accept: ['support@acme.example']` to
`createInboundEmailHandler`; the sender then hears that there is no such mailbox.

## Reference

### Entry points

`@ottabase/postmaster` has everything.

### Options of `createPostmasterPackage`

| Option            | Meaning                                                                     | Default            |
| ----------------- | --------------------------------------------------------------------------- | ------------------ |
| `appId`           | Whose list it is                                                            | Required           |
| `suppressions`    | From `createSuppressions()`                                                 | Required           |
| `unsubscribe`     | From `createUnsubscribe({ secret, url, mailto })`, or a function of `env`   | No such route      |
| `resend`          | `webhookSecret`                                                             | No such route      |
| `ses`             | `pathSecret` (required), and `verify` to check the signature of SNS as well | No such route      |
| `onProviderEvent` | A report came in, and the address is already on the list                    | None               |
| `onUnsubscribe`   | Somebody used a link                                                        | None               |
| `onResubscribe`   | They took it back on the page the link opens                                | None               |
| `basePath`        | Where the routes are                                                        | `/api/email/hooks` |

### Tables

`email_suppressions`

### Routes

Under `/api/email/hooks`:

| Route               | Checked by                                             |
| ------------------- | ------------------------------------------------------ |
| `POST /resend`      | The signature, at most five minutes old                |
| `POST /ses/:secret` | The secret in the address. 503 when none is set        |
| `GET /unsubscribe`  | The signature in the link. It asks and changes nothing |
| `POST /unsubscribe` | The signature in the link. `undo=1` takes it back      |

### Events

otta-web sends `email.inbound`, `email.provider`, `email.unsubscribed` and `email.resubscribed`.

## Limits

- A mail over 25 MB is refused. So is one whose `onMessage` throws. In otta-web a subscriber that throws does not refuse
  it.
- Opening the link shows a page with a button, and only the button unsubscribes: mail filters open every link. The
  button that a mail app shows itself works at once.
- The page offers a way back to whoever left by a link. It lifts that entry only: an address that bounced or complained,
  or that somebody else took off, stays off.
- `guard` looks at `to` only, not at `cc` and `bcc`.
