# Cloudflare features

How to use D1, KV, R2, queues and the rest of Cloudflare from the code of an Ottabase app. For most of them a package
does the careful part, so start with the first table.

To create a resource or add a binding, see [Set up Cloudflare](./CLOUDFLARE_CONFIGURATION_GUIDE.md).

## Which package to use

| You want to                       | Use                                                                                                            | Cloudflare calls it |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------- |
| Store records                     | [`@ottabase/ottaorm`](../packages/ottaorm/README.md)                                                           | D1                  |
| Store a file someone uploads      | [`@ottabase/ottaupload`](../packages/ottaupload/README.md)                                                     | R2, Images          |
| Cache a value                     | `withCache` from `@ottabase/cf/kv-cache`                                                                       | KV                  |
| Do work after the response        | [`@ottabase/queue`](../packages/queue/README.md)                                                               | Queues              |
| Run something every hour or night | [`@ottabase/cron`](../packages/cron/README.md)                                                                 | Cron Triggers       |
| Call a language model             | [`@ottabase/ottaai`](../packages/ottaai/README.md)                                                             | AI Gateway          |
| Push messages to open pages       | [`@ottabase/cf-realtime`](../packages/cf-realtime/README.md)                                                   | Durable Objects     |
| Count events                      | [`@ottabase/analytics`](../packages/analytics/README.md)                                                       | Analytics Engine    |
| Make a PDF or a screenshot        | [`@ottabase/cf-pdf`](../packages/cf-pdf/README.md), [`@ottabase/screenshot`](../packages/screenshot/README.md) | Browser Run         |
| Send mail                         | [`@ottabase/email`](../packages/email/README.md)                                                               | Email Service       |

For anything else, [`@ottabase/cf`](../packages/cf/README.md) wraps the binding itself.

## How the helpers answer

You reach a binding through `env`, which every route receives. A helper from `@ottabase/cf` takes the binding and
returns a result instead of throwing:

```typescript
import { createKVClient } from '@ottabase/cf/kv';
import { globalKey } from '@ottabase/cf/cache-keys';

const kv = createKVClient({ namespace: env.OBCF_KV });
const saved = await kv.getJSON<{ rate: number }>(globalKey('app', 'rate'));

if (saved.success) {
    console.log(saved.data?.rate);
} else {
    console.error(saved.error.message);
}
```

`kv-cache`, `turnstile` and the cache keys do not follow this. They return the value itself.

## D1: records

Use models. They know about organizations, dates and migrations, and SQL you write yourself does not:

```typescript
import { Todo } from '../../ottabase/models/Todo';

const open = await Todo.where({ userId, completed: false });
```

`count`, `sums`, `search` and `paginate` cover most screens. For a query of your own, add a method to the model and use
Drizzle inside it:

```typescript
// apps/otta-web/ottabase/models/Todo.ts
import { BaseModel } from '@ottabase/ottaorm';
import { count, eq } from 'drizzle-orm';
import { todosTable } from './Todo.schema';

export class Todo extends BaseModel {
    static async totals(userId: string) {
        const db = this.getDriver().getDb();
        return db
            .select({ completed: todosTable.completed, total: count() })
            .from(todosTable)
            .where(eq(todosTable.userId, userId))
            .groupBy(todosTable.completed);
    }
}
```

A query like this gets no filter from row-level security, so put the person or the organization in its `where` yourself.

Lint refuses `env.OBCF_D1` in the app's own code, because SQL sent straight to it skips all of this. `createD1Client`
from `@ottabase/cf/d1` is for a Worker that has no models.

## KV: values you can lose

KV is quick to read and slow to agree: another location can see the old value for a minute or more after a write. Use it
for caches and flags, not for counters or money.

```typescript
import { withCache } from '@ottabase/cf/kv-cache';
import { orgKey } from '@ottabase/cf/cache-keys';

const key = orgKey('app', organizationId, 'dashboard');
const stats = await withCache(env.OBCF_KV, key, 300, () => loadStats());
```

Always build the key with a helper, so that two organizations can never share one. [Cache keys](./CACHE_KEYS.md) has the
rules.

## R2: files

Do not write what people upload to a bucket yourself. The files service checks the real type, removes metadata such as a
photo's location, applies the size limit and puts the file in the right bucket:

```typescript
import { files } from '../../ottabase/files';

const view = await files.put(env, {
    purpose: 'attachment',
    owner,
    file,
});
```

`owner` comes from the verified caller, never from the request. `view.url` is the address to show. The
[package's README](../packages/ottaupload/README.md) explains purposes and who can read a file.

For something your app makes, such as a report, `createR2Client` from `@ottabase/cf/r2` writes to `OBCF_R2_PRIVATE`.

## Images

Uploaded pictures get smaller WebP versions, 160, 640 and 1600 pixels wide, when their purpose asks for them and the
original is wider. They are made once, at upload. Without the `OBCF_IMAGES` binding, the app keeps the original only and
refuses `.avif` files.

## Queues: work for later

```typescript
import { dispatch } from '@ottabase/queue';

await dispatch(env.OBCF_QUEUE, 'send-email', {
    to: 'ada@example.com',
    subject: 'Your report is ready',
    body: '<p>Open the app to read it.</p>',
});
```

Name the handler for your own job type in a package manifest, under `queue`. A job can run twice, so write handlers that
do no harm when they do. **Admin**, **Infrastructure**, **Queues** shows what failed for good, and can send it again.

## Rate limiting

In a route of the app:

```typescript
import { enforceRateLimit } from '../lib/rate-limiting';

const limited = await enforceRateLimit(request, env, `export:${userId}`);
if (limited) return limited;
```

That allows 10 requests a minute for each key. For another limit, add a rate limiter binding of its own. Cloudflare
counts in each of its locations separately, so treat the number as a brake and not as a quota. For a quota people pay
for, use [`@ottabase/meter`](../packages/meter/README.md).

## Turnstile: is it a person

A form a stranger can send needs a check on both sides. The page shows the widget with `useTurnstile` from
`@ottabase/ui/turnstile`. The route asks once, and gets the rate limit with it:

```typescript
import { guardPublicForm } from '../lib/turnstile';

const refused = await guardPublicForm(request, env, {
    action: 'contact',
    key: `contact:${ip}`,
    unreachable: 'refuse',
});
if (refused) return refused;
```

The page and the route have to use the same `action`. The check runs once
[both keys are set](./CLOUDFLARE_DEPLOY.md#turn-on-the-bot-check).

## Analytics Engine: count things

```typescript
import { trackCoreEvent } from '@ottabase/analytics';

trackCoreEvent({
    dataset: env.OBCF_ANALYTICS_CORE,
    event: 'report_exported',
    appId,
    userId,
});
```

It returns at once and never fails the request. An event has no column for the organization, so do not build a
customer's statistics on it.

## Workers AI

For a feature people use, call [`@ottabase/ottaai`](../packages/ottaai/README.md): it handles providers, customers' own
keys and spending. For a model that runs at Cloudflare, without any of that:

```typescript
import { createAiClient } from '@ottabase/cf/ai';

const ai = createAiClient({ ai: env.OBCF_AI });
const vectors = await ai.embed(['first text', 'second text']);
const answer = await ai.generateText('Summarise this ticket: …', {
    system: 'Be brief.',
});
```

There is no local version. `pnpm dev` keeps every binding on your machine, so a call fails there. Try it on a deployed
app, such as `staging`.

## Browser Run: pages, PDFs, text

```typescript
import { createBrowserClient } from '@ottabase/cf/browser';

const browser = createBrowserClient({ browser: env.OBCF_BROWSER });
const pdf = await browser.pdf({ html: invoiceHtml }, { pdfOptions: { format: 'a4', printBackground: true } });
const text = await browser.markdown({ url: 'https://example.com/docs' });
```

Never open an address a stranger gave you without checking it first.

## Bindings the app does not have yet

The helpers for these are ready. Add the binding first, as described under
[Add a binding](./CLOUDFLARE_CONFIGURATION_GUIDE.md#add-a-binding).

### Vectorize

Search by meaning. One index serves every organization, and the namespace keeps them apart:

```typescript
import { createVectorizeClient } from '@ottabase/cf/vectorize';

const vectors = createVectorizeClient({
    index: env.OBCF_VECTORIZE,
    namespace: organizationId,
});
await vectors.upsert([{ id: 'doc_1', values: embedding }]);
const hits = await vectors.query(question, { topK: 5 });
```

`createAiSearchClient`, from `@ottabase/cf/ai-search`, goes further: it splits, indexes and answers from documents you
upload. See [`@ottabase/cf`](../packages/cf/README.md#ai-search).

### Workflows

Steps that can take days and survive a restart. The id makes a second start harmless:

```typescript
import { createWorkflowsClient } from '@ottabase/cf/workflows';

const onboarding = createWorkflowsClient<{ userId: string }>({
    workflow: env.OBCF_ONBOARDING,
});
await onboarding.start({ userId }, { id: `onboarding-${userId}` });
```

### Alarms in a Durable Object

A Durable Object has one alarm. `AlarmQueue` turns it into as many as you need:

```typescript
import { DurableObject } from 'cloudflare:workers';
import { AlarmQueue } from '@ottabase/cf/durable-alarms';

export class Ticket extends DurableObject {
    private alarms = new AlarmQueue<{ kind: string }>(this.ctx.storage);

    async open() {
        const inFourHours = Date.now() + 4 * 3_600_000;
        await this.alarms.schedule('sla', inFourHours, { kind: 'sla' });
    }

    async alarm() {
        for (const due of await this.alarms.due()) {
            console.log('due', due.id);
        }
    }
}
```

### Hyperdrive

For a PostgreSQL or MySQL database you already have. Hyperdrive keeps connections open near it:

```bash
pnpm wrangler hyperdrive create my-postgres --connection-string="postgres://…"
```

```typescript
import { Client } from 'pg';
import { createHyperdriveClient } from '@ottabase/cf/hyperdrive';

const hyperdrive = createHyperdriveClient({ hyperdrive: env.OBCF_HYPERDRIVE });
const client = new Client({
    connectionString: hyperdrive.getConnectionString(),
});
await client.connect();
```

Models do not use it: OttaORM stores its tables in D1. `pg` is not part of the app, so add it. To run it on your
machine, give Wrangler a
[local connection string](https://developers.cloudflare.com/hyperdrive/configuration/local-development/).

## In a Next.js app

`apps/otta-landing` runs on Next.js through OpenNext. There is no `env` argument there. Ask for it instead:

```typescript
import { getCloudflareContext } from '@opennextjs/cloudflare';

const { env } = await getCloudflareContext({ async: true });
```

Everything above then works the same way. `apps/otta-landing/lib/content.ts` shows it with models.

## On your machine

`pnpm dev` runs D1, KV, R2, queues and Durable Objects locally and keeps their data in `.wrangler/state/v3`. No account
is needed. Workers AI does not answer there, and analytics events are dropped.

## See them work

`/demo/cloudflare` has a page for each of these, with the code in `apps/otta-web/src/pages/demo/cloudflare`. Limits and
prices are Cloudflare's: see [its documentation](https://developers.cloudflare.com/workers/platform/limits/).
