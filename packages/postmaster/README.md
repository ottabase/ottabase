# @ottabase/postmaster

The half of email that is not sending: inbound mail for Cloudflare Email Routing, a suppression list, signed one-click
unsubscribe, and bounces and complaints from Resend, SES and Cloudflare Email Service, as one Ottabase package.
`@ottabase/email` stays what it is: templates and senders.

A support inbox needs mail to arrive. A newsletter needs an unsubscribe link that mail clients honour and a list of
addresses that must never be mailed again. Both need to hear about bounces. This is that plumbing.

## Install

```bash
pnpm add @ottabase/postmaster
```

```typescript
// apps/otta-web/ottabase/packages/postmaster.ts
import {
    createPostmasterPackage,
    createSuppressions,
    createUnsubscribe,
    createInboundEmailHandler,
} from '@ottabase/postmaster';

export const suppressions = createSuppressions(); // reads the email_suppressions table
// Secret and public URL live in env, so links are minted per env (memoise in real code).
const unsubscribeFor = (env: CloudflareEnv) =>
    env.EMAIL_UNSUBSCRIBE_SECRET
        ? createUnsubscribe({
              secret: env.EMAIL_UNSUBSCRIBE_SECRET,
              url: `${env.AUTH_URL}/api/email/hooks/unsubscribe`,
          })
        : null;

export const postmasterPackage = createPostmasterPackage<CloudflareEnv>({
    appId: (env) => getOttabaseConfig(env).appId,
    suppressions,
    unsubscribe: unsubscribeFor,
    resend: { webhookSecret: (env) => env.EMAIL_RESEND_WEBHOOK_SECRET },
    ses: { pathSecret: (env) => env.EMAIL_SES_WEBHOOK_SECRET },
    onProviderEvent: (event, env) => events.emit(env, 'email.provider', event),
    onUnsubscribe: (entry, env) => events.emit(env, 'email.unsubscribed', entry),
});

// The Worker's email() export: parsed mail onto the bus, for whichever package wants it.
export const handleInboundEmail = createInboundEmailHandler<CloudflareEnv>({
    accept: ['support@acme.test'],
    onMessage: (mail, env) => events.emit(env, 'email.inbound', mail),
});
```

List `postmasterPackage` in `ottabase/packages.ts`; add `email: handleInboundEmail` to the Worker's default export;
point Email Routing at the Worker. The `email_suppressions` table, its model and policy, and the routes under
`/api/email/hooks` are installed.

## Inbound

`parseInboundEmail(message)` turns what Email Routing streams into plain data: envelope from/to, parsed from/to/cc,
subject, text and HTML bodies, message ids, headers, attachments (as `ArrayBuffer`s) and the `+tag` of a plus address
(`support+t0k3n@…` → `t0k3n`, the natural way to thread replies back to a ticket). `createInboundEmailHandler` wraps it
for the Worker: unknown mailboxes are rejected at SMTP time, oversize or unparseable mail is rejected with a reason, and
your `onMessage` receives the parsed message. Parsing is `postal-mime`.

Every attachment arrives with its bytes and its `size`, calendar invitations included. The parser decodes a calendar
part (`text/calendar`, `application/ics`) as text, so its bytes are UTF-8 with LF line endings and may differ in length
from the part as it was sent.

`headers` keeps the first occurrence of each header (lowercased): every server prepends, so the topmost copy is the
receiving server's and a copy the sender wrote lower down never replaces it. `edgeHeaders` holds only the headers above
the topmost `Received` line, which only the receiving server can have written (empty when there is no `Received` line).
Read an authentication verdict from there, never from `headers`:

```typescript
import { passesDmarc } from '@ottabase/postmaster';

// true only when the receiving server's own verdict (ARC-Authentication-Results, else Authentication-Results)
// says dmarc=pass with header.from = the From address's domain.
const trusted = passesDmarc(mail.edgeHeaders, 'mx.cloudflare.net', mail.from?.address);
```

`mx.cloudflare.net` is Cloudflare Email Routing's authserv-id; behind another inbound server, pass the id its verdict
header starts with. No verdict, another server's verdict, `dmarc=none`, a softfail or another domain all return `false`.

## Suppression

```typescript
await suppressions.suppress(appId, 'bounced@example.org', 'bounce', { source: 'resend' }); // list '*': never again
await suppressions.suppress(appId, 'tired@example.org', 'unsubscribe', { list: 'newsletter' });
await suppressions.isSuppressed(appId, 'tired@example.org', 'newsletter'); // true; '*' entries apply to every list

const mailer = suppressions.guard(resendMailer, appId, 'newsletter'); // drops suppressed recipients before sending
```

Hard bounces and complaints from the webhooks are recorded as `*` suppressions automatically.

`email_suppressions` is indexed for both lookups a sender makes: `(app_id, list, address)` (unique) for the send-time
check of an address against `*` and one list, and `(app_id, address)` for one address across every list (a person's
timeline).

## Unsubscribe

```typescript
const message = await unsubscribe.withHeaders({ from, to, subject, html }, { appId, address: to, list: 'newsletter' });
// List-Unsubscribe: <mailto:…>, <https://…/unsubscribe?token=…>
// List-Unsubscribe-Post: List-Unsubscribe=One-Click
```

Tokens are HMAC-signed and stateless: no table to look up, and a link in a year-old mail still works while the secret
does. `unsubscribe` on the package can be a function of env, since the secret and the public URL live there. The route
accepts `GET` (a person clicking) and `POST` (a mail client's one-click button).

## Webhooks

| Route               | Provider | Verification                                                                                                                                                                          |
| ------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /resend`      | Resend   | Svix signature (`svix-id`, `svix-timestamp`, `svix-signature`) with the `whsec_` secret, five-minute window                                                                           |
| `POST /ses/:secret` | SES/SNS  | A path secret you choose; without one it answers 503. A `verify` hook can check the SNS signature as well. Subscription confirmations are visited for you, on Amazon's SNS hosts only |

Every event reaches `onProviderEvent` after suppression is recorded, so a lifecycle-email package can react to a
delivery and a dashboard can count bounces.

## Cloudflare Email Service events

Cloudflare has no bounce webhook. It publishes what became of each message it sent (`delivered`, `deferred`, `bounced`,
`failed`, `rejected`, `complained`) to a Queue through an **event subscription**, and whichever Worker consumes that
queue receives them as messages. Two functions turn that into the same thing a webhook does:

```ts
import { createProviderEventRecorder, isCloudflareEmailEvent, parseCloudflareEmailEvent } from '@ottabase/postmaster';

const record = createProviderEventRecorder<Env>({ appId, suppressions, onProviderEvent });

// In the Worker's queue() handler, before the messages are treated as jobs:
if (isCloudflareEmailEvent(message.body)) {
    await record(env, parseCloudflareEmailEvent(message.body)!); // hard bounce or complaint: a '*' suppression
    message.ack();
}
```

otta-web does this already: `withProviderEvents` in `ottabase/packages/postmaster.ts` wraps its `queue()` handler, so
events and the app's own jobs can share the one queue. What is left to you is the subscription, one per sending domain
and per environment, to the queue that environment's Worker consumes (`ottabase-queue` in production,
`ottabase-queue-staging` and so on: see `queues.consumers` in `wrangler.jsonc`):

```bash
npx wrangler queues subscription create ottabase-queue \
    --source email.sending --zone-id <ZONE_ID> --domain yourdomain.com \
    --events message.bounced,message.complained
```

or Queues → your queue → Subscriptions → Subscribe to events in the dashboard. `--zone-id` and `--domain` are what
wrangler requires for the `email.sending` source (Cloudflare's guide shows them only as source-specific options; check
`wrangler queues subscription create --help` on your version). Add `message.delivered` only if something reads
deliveries: it is one message per mail sent.

An event that fails to record is retried up to the consumer's `max_retries` (3 by default) and then dropped with the
error logged. Give the consumer a `dead_letter_queue` to keep those.

Only a `bounced` event that says `bounce.type: 'hard'` suppresses. Cloudflare also reports `bounced` when retries of a
temporary failure run out, and a full mailbox is not a dead address. Cloudflare keeps a suppression list of its own for
the mail it sends; recording the event here is what stops your **other** provider (the one that sends campaigns) from
mailing the same dead address.

## Design notes

- **One table, three meanings.** `list = '*'` is "never, for anything"; a list name is one unsubscribe. A lookup for a
  list checks both.
- **Soft bounces are reported, not suppressed.** A full mailbox is not a dead address.
- **Verification is where it can be done.** Resend's signature is checked here; SNS needs its certificate fetched, which
  is the host's call, so that route needs a path secret and takes a `verify` hook. A Cloudflare event needs none: it
  comes off your own queue, which only your account can write to.
