# @ottabase/webhooks

Lets your customers have your app call theirs: they register an address, choose events, and get a signed request when
one happens. Use it when another system should know about something without asking for it.

To react to something inside the app, use [`@ottabase/events`](../events/README.md).

## Install

```bash
pnpm otta add webhooks my-app
```

[`otta add`](../cli/README.md#add-a-package-to-an-app) writes the composition `ottabase/packages/webhooks.ts`, the line
in the package list and the admin page. Then [run the migrations](../kernel/README.md#install-packages-in-an-app) to
create its tables. otta-web and the `saas` preset already have it.

An admin of an organization adds addresses under Admin > Growth > Webhooks, sends a test, and sees every delivery.

## Quick example

Nothing is sent until you say so. Do it where the thing happens:

```typescript
import { dispatchWebhookEvent } from '@ottabase/webhooks';

const outcomes = await dispatchWebhookEvent({
    event: 'order.paid',
    payload: { id: '1042', total: 4900 },
    tenant: { organizationId, appId: 'my-app' },
});
```

Then name the event in the composition, so that people can choose it:

```typescript
// apps/my-app/ottabase/packages/webhooks.ts
import { createWebhooksPackage } from '@ottabase/webhooks';
import { getOttabaseConfig } from '../config.loader';
import { resolvePackageCaller } from './caller';

export const webhooksPackage = createWebhooksPackage<CloudflareEnv>({
    resolveCaller: resolvePackageCaller,
    appId: (env) => getOttabaseConfig(env).appId,
    events: ['ping', 'order.paid'],
});
```

The list is only what the form offers. An event that is not on it is still sent to whoever asked for `*`.

## Send without making anybody wait

`dispatchWebhookEvent` calls each address in turn, waits up to eight seconds for each, and tries once. It does not
throw, and gives `[]` when nobody listens. In a request, put it in a [queue job](../queue/README.md):

```typescript
import type { JobHandler } from '@ottabase/queue';
import { dispatchWebhookEvent, type DispatchWebhookInput } from '@ottabase/webhooks';

export const sendWebhooks: JobHandler<DispatchWebhookInput, CloudflareEnv> = async (job) => {
    await dispatchWebhookEvent(job.payload);
};
```

There are no second attempts. To build them, call `deliverToEndpoint(endpoint, event, body, deliveryId)` for each
address in a job of its own, and throw when `ok` is false.

For something that belongs to one person and no organization, pass `organizationId: null` and a `userId`. Without the
`userId` nothing is sent.

## Receive a webhook

This is for your customers' side. Each request is a `POST` with a JSON body, `{ id, event, createdAt, data }`, and these
headers:

| Header                 | Holds                                               |
| ---------------------- | --------------------------------------------------- |
| `X-Ottabase-Event`     | The event's name                                    |
| `X-Ottabase-Delivery`  | The delivery's id, to notice one that arrives twice |
| `X-Ottabase-Signature` | `t=<seconds>,v1=<signature>`                        |

The signature is an HMAC-SHA256 of the time, a dot and the body, in hexadecimal, made with the secret that the page
showed when the address was added. In TypeScript:

```typescript
import { verifySignatureHeader } from '@ottabase/webhooks';

const body = await request.text();
const signature = request.headers.get('X-Ottabase-Signature');
const genuine = await verifySignatureHeader(secret, body, signature);
if (!genuine) return new Response('Bad signature', { status: 401 });
```

It refuses a request that is more than five minutes old. Read the body as text, before parsing it.

## Reference

### Entry points

| Import                      | Holds                                                                    |
| --------------------------- | ------------------------------------------------------------------------ |
| `@ottabase/webhooks`        | `createWebhooksPackage`, `dispatchWebhookEvent`, `verifySignatureHeader` |
| `@ottabase/webhooks/schema` | The tables                                                               |
| `@ottabase/webhooks/react`  | `WebhooksSettings`, the page                                             |

### Options

| Option                  | Meaning                                                              | Default    |
| ----------------------- | -------------------------------------------------------------------- | ---------- |
| `resolveCaller`         | Who is asking, from the session. `canManage` lets them change things | Required   |
| `appId`                 | Whose log the nightly clean-up trims                                 | Required   |
| `events`                | The names the form offers                                            | `['ping']` |
| `maxEndpoints`          | Addresses an organization may have                                   | 10         |
| `deliveryRetentionDays` | How long the log is kept                                             | 30         |

### Tables

`premium_webhook_endpoints` and `premium_webhook_deliveries`. The names are older than the package's license; it is
free.

### Routes

Under `/api/webhooks`, for the caller's own organization:

| Route                         | Does                                          |
| ----------------------------- | --------------------------------------------- |
| `GET /`                       | The addresses                                 |
| `POST /`                      | Adds one. The only answer that has the secret |
| `PATCH /:id`, `DELETE /:id`   | Changes or removes one                        |
| `POST /:id/test`              | Sends `ping`. It is not in the log            |
| `GET /deliveries?endpointId=` | The log, 25 at a time                         |
| `GET /events`                 | The names                                     |

### Scheduled tasks

`webhooks:prune-deliveries`, daily at 04:17, trims the log.

## Limits

- Addresses must be `https`, without a password in them. Private addresses are refused, and a redirect is not followed.
  A public name that leads to a private address is not noticed; send through a proxy of your own if that matters.
- A lost secret cannot be shown again. Remove the address and add it anew.
- The secret is stored as it is, not encrypted, because it is needed to sign.
