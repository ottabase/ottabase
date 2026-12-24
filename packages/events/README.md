# @ottabase/events

One part of an app says that something happened, and others react without the two knowing each other. Use it when a
package or a feature should respond to a sign-up, a payment or an incoming mail that it did not cause.

## Install

Apps made from the `web` and `worker` templates have it, with its bus in `ottabase/events.ts`. To declare subscribers in
a package you need only [`@ottabase/kernel`](../kernel/README.md).

## Quick example

Subscribe in a [manifest](../kernel/README.md):

```typescript
import { definePackage } from '@ottabase/kernel';

export const welcomePackage = definePackage<CloudflareEnv>({
    key: 'welcome',
    name: 'Welcome mail',
    version: '1.0.0',
    events: [
        {
            event: 'user.created',
            via: 'queue',
            handler: async (event, { env }) => {
                console.log(event.name, event.payload);
            },
        },
    ],
});
```

Send an event of your own from a route:

```typescript
import { events } from '../../ottabase/events';

await events.emit(
    env,
    'order.paid',
    { orderId: '1042' },
    { actor: { userId, organizationId }, defer: (work) => ctx.waitUntil(work) },
);
```

## Choose when a subscriber runs

| `via`                  | Runs                                 | Use it for                                  |
| ---------------------- | ------------------------------------ | ------------------------------------------- |
| `inline` (the default) | During `emit`, before it returns     | A counter, one row in the database          |
| `queue`                | In a [queue](../queue/README.md) job | Mail, other services, anything that is slow |

- An `inline` subscriber can still hand work on with `defer(promise)`. It continues after the response if `emit` was
  given `defer`; otherwise `emit` waits for it.
- All `queue` subscribers of an event share one job. When one of them throws, the job runs again and all of them with
  it, so they must be able to repeat without harm.
- Without a queue, or when the queue refuses the job, `queue` subscribers run at once. The event is not lost.

## What happens when a subscriber fails

The others still run, and `emit` does not throw. The error goes to the bus's `onError`, by default one line in the log
without private data. `emit` returns `{ id, delivered, queued, failed }` if you want to know.

## Events the app sends

| Event                                                   | When                                                 |
| ------------------------------------------------------- | ---------------------------------------------------- |
| `user.created`                                          | Once for each account                                |
| `user.verified`                                         | Once, when the address is confirmed                  |
| `user.signed-in`                                        | At every sign-in                                     |
| `user.seen`                                             | When someone uses the app, about once an hour        |
| `user.factor.changed`                                   | Two-factor sign-in or a passkey was added or removed |
| `lead.created`                                          | A form on the landing site was sent                  |
| `email.inbound`, `email.provider`, `email.unsubscribed` | Mail arrived, bounced, or somebody left a list       |

`ottabase/events.ts` in otta-web lists what each one carries. The mail events come with
[`@ottabase/postmaster`](../postmaster/README.md).

## Make a bus

```typescript
import { createEventBus } from '@ottabase/events';

type ShopEvents = { 'order.paid': { orderId: string } };

export const bus = createEventBus<CloudflareEnv, ShopEvents>({
    queue: (env) => env.OBCF_QUEUE ?? null,
});

bus.on('order.paid', async (event) => console.log(event.payload.orderId));
```

The second type makes the names and payloads checked. For `queue` subscribers, register `bus.jobHandler()` in your queue
registry under `EVENT_JOB_TYPE`. The core package of otta-web does this.

## Reference

### The bus

| Method                                           | What it does                                                          |
| ------------------------------------------------ | --------------------------------------------------------------------- |
| `emit(env, name, payload, { actor, defer, id })` | Sends an event                                                        |
| `on(name, handler, { via, name })`               | Subscribes, and returns a function that ends it. `'*'` is every event |
| `subscribe(list)`                                | Subscribes a manifest's list                                          |
| `subscribers(name)`                              | Who listens                                                           |
| `jobHandler()`                                   | The queue handler for `EVENT_JOB_TYPE`                                |

Options of `createEventBus`: `queue(env)`, `onError(error, { event, subscriber, via })` and `now`.

### The event

| Field     | Meaning                                                                       |
| --------- | ----------------------------------------------------------------------------- |
| `id`      | The same for every subscriber                                                 |
| `name`    | The event's name                                                              |
| `payload` | What you sent                                                                 |
| `at`      | When, in milliseconds                                                         |
| `actor`   | `{ userId, organizationId, appId }`, if you gave it. Take it from the session |

## Limits

- An event stays inside one app. To tell another system, use [`@ottabase/webhooks`](../webhooks/README.md).
- Nothing keeps past events. A subscriber added today does not hear yesterday's.
- The payload must survive as JSON, because it travels through the queue.
- A name is words joined by dots, such as `order.paid`. `on` throws on anything else.
