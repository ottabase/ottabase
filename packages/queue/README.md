# @ottabase/queue

Runs work after the response, on Cloudflare Queues: send the mail, build the report, call the slow service. A job that
fails is tried again.

For work at a fixed time, use [`@ottabase/cron`](../cron/README.md). To tell several packages that something happened,
use [`@ottabase/events`](../events/README.md).

## Install

Apps made from the `web` and `worker` templates have it. In otta-web the queue is bound as `OBCF_QUEUE`, and the Worker
already runs its jobs.

To use it in a package of your own, add `"@ottabase/queue": "workspace:*"` to its dependencies.

## Quick example

Name the job and its handler in a [manifest](../kernel/README.md), your app's own (`ottabase/packages/app.ts`) or a
package's:

```typescript
import { definePackage } from '@ottabase/kernel';
import type { JobHandler } from '@ottabase/queue';

const sendReceipt: JobHandler<{ orderId: string }, CloudflareEnv> = async (job, { env }) => {
    console.log('receipt for', job.payload.orderId);
};

export const shopPackage = definePackage<CloudflareEnv>({
    key: 'shop',
    name: 'Shop',
    version: '1.0.0',
    queue: { 'shop:send-receipt': { description: 'Sends the receipt of one order', handler: sendReceipt } },
});
```

The description is what **Admin → Queues** says about the job. Pass the handler alone and the job is listed by its type.

Then send it from a route or a model:

```typescript
import { dispatch } from '@ottabase/queue';

const sent = await dispatch(env.OBCF_QUEUE, 'shop:send-receipt', { orderId: '1042' });
if (!sent.success) throw sent.error;
```

Look at the result. When Cloudflare refuses the job, `dispatch` says so there and does not throw.

## Write a handler

A handler gets the job (`type`, `payload`, `meta`) and `{ env, attempt, message, ack, retry }`.

- **Return** and the job is done. **Throw** and it runs again, up to three times in all.
- A job can arrive more than once, so write handlers that can repeat without harm.
- `ctx.retry()` asks for another run without an error. `ctx.ack()` ends the job, also when the code after it throws.

To allow more attempts, pass `{ maxAttempts: 5 }` to `dispatch`. Raise `max_retries` of the consumer in `wrangler.jsonc`
as well. Cloudflare stops after three retries by itself, and `onFailure` then never runs.

## See what failed

In otta-web, a job that ran out of attempts is kept in KV for seven days. Admin > Infrastructure > Queues lists it, and
can send it again or delete it. [An alert](../alerts/README.md) goes out if that package is installed.

In an app of your own, `onFailure` is the place for this; `apps/otta-web/ottabase/queue/index.ts` shows a complete one.

## Send a job later, or several at once

```typescript
import { dispatch, dispatchBatch } from '@ottabase/queue';

await dispatch(env.OBCF_QUEUE, 'shop:remind', { orderId: '1042' }, { delay: 3600 });

await dispatchBatch(env.OBCF_QUEUE, [
    { type: 'shop:remind', payload: { orderId: '1043' } },
    { type: 'shop:remind', payload: { orderId: '1044' }, options: { delay: 60 } },
]);
```

`delay` is in seconds, twelve hours at most.

## Do not send the same job twice

Give a dispatcher a KV namespace, and it remembers each `uniqueKey` for five minutes, or for `uniqueFor` seconds:

```typescript
import { createDispatcher } from '@ottabase/queue';

const jobs = createDispatcher({ queue: env.OBCF_QUEUE, dedupeStore: env.OBCF_KV });
const result = await jobs.dispatch('user:sync', { userId }, { uniqueKey: userId });
if (result.success && !result.data.dispatched) console.log('already on its way');
```

Add `organizationId` to keep one organization's keys apart from another's. Two requests in the same moment can both get
through, so this saves work but is not a lock.

## Start a job after another

```typescript
import { dispatch } from '@ottabase/queue';

await dispatch(
    env.OBCF_QUEUE,
    'shop:charge',
    { orderId: '1042' },
    {
        then: [
            { type: 'shop:send-receipt', payload: { orderId: '1042' } },
            { type: 'shop:ask-review', payload: { orderId: '1042' }, delay: 43_200 },
        ],
    },
);
```

The jobs under `then` are sent when the first one succeeds. In a consumer of your own, say where with
`chainQueue: (env) => env.OBCF_QUEUE`. Without it, the jobs under `then` are dropped with a line in the log. They are
dropped too when the first handler calls `ack()` or `retry()` itself.

## Use a queue for each priority

```typescript
import { createDispatcher } from '@ottabase/queue';

const jobs = createDispatcher({
    priorityQueues: { high: env.QUEUE_HIGH, normal: env.OBCF_QUEUE, low: env.QUEUE_LOW },
});
await jobs.dispatch('user:notify', { userId }, { priority: 'high' });
```

Each is a queue of its own in `wrangler.jsonc`, with its own consumer. A priority without a queue uses `normal`. For
jobs under `then`, set `chainPriorityQueues` on the handler side.

## Put the consumer together yourself

An app that is not made from a template needs a registry, the handler and the consumer in `wrangler.jsonc`:

```typescript
import { createQueueHandler, createRegistry } from '@ottabase/queue';

const registry = createRegistry<CloudflareEnv>().register('hello', async (job) => console.log(job.payload));

export default {
    queue: createQueueHandler(registry, {
        onFailure: async (job, error) => console.error(job.type, error.message),
    }),
};
```

```jsonc
{
    "queues": {
        "producers": [{ "binding": "OBCF_QUEUE", "queue": "my-app-queue" }],
        "consumers": [{ "queue": "my-app-queue", "max_batch_size": 1, "max_batch_timeout": 2 }],
    },
}
```

- Without `consumers`, jobs are accepted, nothing runs them, and nothing reports an error.
- A batch is one invocation. With `max_batch_size: 1` each job has the database queries, the CPU and the time of an
  invocation to itself. The scheduler and the event bus count on that.
- Each `env` block needs both lists. They are not inherited.

## Reference

### Entry points

| Import                      | Holds                                                                    |
| --------------------------- | ------------------------------------------------------------------------ |
| `@ottabase/queue`           | Everything below                                                         |
| `@ottabase/queue/job`       | `dispatch`, `dispatchBatch`, `createDispatcher`, `createJob`             |
| `@ottabase/queue/processor` | `createRegistry`, `createQueueHandler`, `createProcessor`                |
| `@ottabase/queue/adapters`  | `createCloudflareAdapter`, and the `QueueAdapter` type for another queue |

### Options of a dispatch

| Option                                     | Meaning                                                             | Default     |
| ------------------------------------------ | ------------------------------------------------------------------- | ----------- |
| `delay`                                    | Seconds before the first run                                        | 0           |
| `maxAttempts`                              | Runs in all, the first one included                                 | 3           |
| `uniqueKey`, `uniqueFor`, `organizationId` | [Do not send the same job twice](#do-not-send-the-same-job-twice)   | 300 seconds |
| `then`                                     | Jobs to send after this one: `type`, `payload`, `delay`, `priority` | None        |
| `priority`                                 | `high`, `normal` or `low`                                           | `normal`    |
| `tags`                                     | Words kept in `job.meta.tags`                                       | None        |

### Options of the handler

`createQueueHandler(registry, options)` takes `onBeforeProcess(job, env)`, `onAfterProcess(job, env)`,
`onFailure(job, error, env)`, `chainQueue` and `chainPriorityQueues`. An error in one of the first two counts as an
error of the job.

`registry.register(type, handler, { maxAttempts })` sets the attempts for one type, whatever the job says.
`registry.setDefault(handler)` runs jobs of an unknown type. Without it they are removed, with a line in the log.

## Limits

- A payload is JSON, 128 KB at most for the whole message, and a batch holds at most 100 messages. Send an id, not a
  document.
- `uniqueFor` cannot be less than 60 seconds, the shortest time KV keeps a value.
- Without a queue binding, `dispatch` throws. It does not run the job in place.
