# @ottabase/cf

Typed clients for Cloudflare's own services: D1, KV, R2, rate limits, Turnstile, Workers AI, AI Search, Vectorize and
more. Use it when you need a binding directly and no other package does the job.

Most of the time one does. [Cloudflare features](../../docs/cloudflare-features.md) says which: models for records,
[`@ottabase/queue`](../queue/README.md) for jobs, [`@ottabase/ottaupload`](../ottaupload/README.md) for files.

## Install

```bash
pnpm --filter ./apps/my-app add "@ottabase/cf@workspace:*"
```

otta-web already has it. The bindings are set up in `wrangler.jsonc`; see
[Set up Cloudflare](../../docs/CLOUDFLARE_CONFIGURATION_GUIDE.md).

## Quick example

Give a client its binding. It returns `{ success: true, data }` or `{ success: false, error }` and does not throw:

```typescript
import { createKVClient } from '@ottabase/cf/kv';

const kv = createKVClient({ namespace: env.OBCF_KV });
await kv.putJSON('greeting', { text: 'Hello' }, { expirationTtl: 3600 });

const found = await kv.getJSON<{ text: string }>('greeting');
if (!found.success) throw found.error;
console.log(found.data?.text);
```

`kv-cache`, `cache-keys`, `turnstile` and `durable-alarms` are helpers, not clients: they return the value itself.

## Cache a value

```typescript
import { userKey } from '@ottabase/cf/cache-keys';
import { invalidateCache, withCache } from '@ottabase/cf/kv-cache';

const key = userKey('cache', userId, 'profile');
const profile = await withCache(env.OBCF_KV, key, 300, () => loadProfile(userId));
await invalidateCache(env.OBCF_KV, key);
```

`withCache` reads the key, or calls your function and keeps its answer for that many seconds.
`invalidateCacheByPrefix(kv, prefix)` removes every key that starts the same.

Always build keys with the helpers, so that one organization's value never answers for another's:

| Helper                                       | Key                           |
| -------------------------------------------- | ----------------------------- |
| `globalKey('system', 'maintenance')`         | `system:maintenance`          |
| `orgKey('brand', orgId, 'kit')`              | `brand:org:<orgId>:kit`       |
| `userKey('cache', userId, 'profile')`        | `cache:usr:<userId>:profile`  |
| `appKey('config', appId, 'settings')`        | `config:app:<appId>:settings` |
| `versionedOrgKey('rbac', orgId, 2, 'perms')` | `rbac:org:<orgId>:v2:perms`   |

`orgAppKey`, `orgUserKey`, `appUserKey` and `orgAppUserKey` combine them. [Cache keys](../../docs/CACHE_KEYS.md)
explains when to use which.

## Store a file

```typescript
import { createR2Client } from '@ottabase/cf/r2';

const files = createR2Client({ bucket: env.OBCF_R2_PRIVATE });
await files.put('reports/may.pdf', pdf, { httpMetadata: { contentType: 'application/pdf' } });

const file = await files.get('reports/may.pdf');
const listed = await files.list({ prefix: 'reports/' });
if (listed.success) console.log(listed.data.objects.length, listed.data.truncated);
```

Files that people upload go through [`@ottabase/ottaupload`](../ottaupload/README.md), which checks what they are and
who may read them.

## Limit how often something runs

```typescript
import { createRateLimitingClient } from '@ottabase/cf/rate-limiting';

const limiter = createRateLimitingClient({ rateLimiter: env.OBCF_RATE_LIMITER });
const asked = await limiter.limit({ key: `invite:${userId}` });
if (asked.success && !asked.data.success) {
    return new Response('Too many requests', { status: 429 });
}
```

There are two answers here: `asked.success` says that Cloudflare replied, `asked.data.success` that the request is
allowed. The limit itself is in `wrangler.jsonc`.

## Check that a person sent the form

The browser part is `useTurnstile(action)` from `@ottabase/ui/turnstile`, which sends a token in the `X-Turnstile-Token`
header. The route checks it before it does any work:

```typescript
import { requireHuman } from '@ottabase/cf/turnstile';

const denied = await requireHuman(request, {
    secret: env.TURNSTILE_SECRET_KEY,
    action: 'register',
    unreachable: 'refuse',
});
if (denied) return denied;
```

- Put your rate limit first. It costs less.
- `action` must be the one the form uses. A token made for another form, for another host, or used before is refused
  with 403 `TURNSTILE_FAILED`.
- `unreachable` is what happens when Cloudflare does not answer: `refuse` gives 503, `allow` lets the request through
  and logs it.
- Without a secret every request passes, so tests and local runs need nothing.
- A form on another host than the route needs `hostname`.

In otta-web, call `guardPublicForm` from `worker/lib/turnstile.ts`: it is the rate limit and this check in one.
`verifyTurnstile` returns the reason instead of a response, and `TURNSTILE_TEST_KEYS` holds Cloudflare's test keys.

## AI Search

Upload documents, and Cloudflare splits and indexes them. You then search them by meaning and by word, or get an answer
written from them. Bind a namespace; the binding for a single instance cannot upload.

```jsonc
{ "ai_search_namespaces": [{ "binding": "DOCS_SEARCH", "namespace": "my-app-docs" }] }
```

```typescript
import { createAiSearchClient, openAiSearchInstance } from '@ottabase/cf/ai-search';

const opened = await openAiSearchInstance(env.DOCS_SEARCH, {
    id: 'docs',
    index_method: { vector: true, keyword: true },
    custom_metadata: [
        { field_name: 'kind', data_type: 'text' },
        { field_name: 'hash', data_type: 'text' },
    ],
});
if (!opened.success) throw opened.error;

const docs = createAiSearchClient({ instance: opened.data });
await docs.sync([{ name: 'guides/queues.md', content: markdown, metadata: { kind: 'guide' } }]);

const hits = await docs.search('how do retries work', { limit: 5, filters: { kind: 'guide' } });
const answer = await docs.ask('How do I retry a failed message?');
```

- `openAiSearchInstance` makes the instance the first time. After that, `env.DOCS_SEARCH.get('docs')` is enough.
- `sync` makes the index hold exactly these documents. It uploads what changed and deletes what is gone. Declare the
  `hash` field, because that is how it knows. Cloudflare charges for what you upload, so do not send everything again
  with `upsert`.
- An empty list is refused unless you pass `{ allowEmpty: true }`. After a failed upload it stops, and the next run goes
  on from there.
- `docs.scoped('articles/')` sees only names that start with that. Give each customer one.
- `ask` uses `DEFAULT_ANSWER_MODEL` on your Workers AI account. To have a customer's own key pay, `search` first and
  send the result through [`@ottabase/ottaai`](../ottaai/README.md).

Run a search when someone submits it, not on every key. Keep another way to search for an environment without the
binding: nothing of this runs on your machine.

## Workers AI

```typescript
import { createAiClient } from '@ottabase/cf/ai';

const ai = createAiClient({ ai: env.OBCF_AI });
const vectors = await ai.embed(['first text', 'second text']);
const summary = await ai.generateText('Summarise this ticket', { system: 'Be brief.' });
const speech = await ai.run('@cf/openai/whisper', { audio });
```

For several providers, customers' own keys and a record of what was spent, use
[`@ottabase/ottaai`](../ottaai/README.md).

### Ask a yes or no question

`decide` puts up to 64 questions about one text to a model that answers with probabilities and never writes text. Use it
to moderate, sort and score.

```typescript
import { createAiClient } from '@ottabase/cf/ai';

const ai = createAiClient({ ai: env.OBCF_AI });
const decided = await ai.decide(
    { ticket: 'Checkout fails for every customer.' },
    {
        urgent: { type: 'noul', instructions: 'Does this need a person within the hour?' },
        team: {
            type: 'choice',
            instructions: 'Which team should take it?',
            criteria: { billing: 'Charges and invoices', technical: 'Bugs and outages' },
        },
        severity: { type: 'score', instructions: 'How bad is it?', criteria: ['None', 'Minor', 'Major'] },
    },
);

if (decided.success) {
    const { urgent, team } = decided.data.answers;
    if (urgent.type === 'noul' && urgent.noul > 0.8) console.log('Call someone');
    if (team.type === 'choice') console.log(team.choice);
}
```

- What a stranger wrote goes in the first argument, never in `instructions`.
- You decide where "yes" begins. Try it on your own data first.
- `{ images }` adds up to 32 pictures.

## Vectorize

Search by meaning over vectors you make yourself. One index serves every organization, and the namespace keeps them
apart:

```typescript
import { createVectorizeClient } from '@ottabase/cf/vectorize';

const vectors = createVectorizeClient({ index: env.OBCF_VECTORIZE, namespace: organizationId });
await vectors.upsert([{ id: 'doc_1', values: embedding, metadata: { title: 'Pricing' } }]);
const hits = await vectors.query(question, { topK: 5, returnMetadata: 'all' });
```

## Read a page or make a PDF

```typescript
import { createBrowserClient } from '@ottabase/cf/browser';

const browser = createBrowserClient({ browser: env.OBCF_BROWSER });
const text = await browser.markdown({ url: 'https://example.com' });
const pdf = await browser.pdf({ html: '<h1>Invoice</h1>' }, { pdfOptions: { format: 'a4' } });
```

`screenshot`, `content`, `links`, `scrape` and `json` work the same way. For pictures of your own pages use
[`@ottabase/screenshot`](../screenshot/README.md), and for documents [`@ottabase/cf-pdf`](../cf-pdf/README.md).

When strangers can choose the address, check it first with `assertPublicHttpsUrl(address)` from
`@ottabase/utils/outbound-url`. It throws for anything but a public `https` address.

## Start a workflow

```typescript
import { createWorkflowsClient } from '@ottabase/cf/workflows';

const onboarding = createWorkflowsClient<{ userId: string }>({ workflow: env.OBCF_ONBOARDING });
const id = `onboarding-${userId}`;
await onboarding.start({ userId }, { id });
await onboarding.sendEvent(id, 'email.verified');
const status = await onboarding.status(id);
```

With an `id`, starting twice starts it once. `pause`, `resume`, `restart` and `terminate` take the same id.

## Set several alarms in a Durable Object

A Durable Object has one alarm. `AlarmQueue` keeps as many as you like in it:

```typescript
import { DurableObject } from 'cloudflare:workers';
import { AlarmQueue } from '@ottabase/cf/durable-alarms';

export class Ticket extends DurableObject {
    private alarms = new AlarmQueue<{ kind: string }>(this.ctx.storage);

    async open() {
        await this.alarms.schedule('reply', Date.now() + 4 * 3_600_000, { kind: 'reply' });
    }

    async alarm() {
        for (const due of await this.alarms.due()) console.log(due.id, due.payload);
    }
}
```

`due()` removes what it returns and sets the alarm for the rest.

## Reference

### Entry points

| Import                        | Holds                                                               |
| ----------------------------- | ------------------------------------------------------------------- |
| `@ottabase/cf`                | All of the clients and helpers, except the Turnstile check          |
| `@ottabase/cf/d1`             | `createD1Client`: `query`, `queryFirst`, `execute`, `batch`         |
| `@ottabase/cf/kv`             | `createKVClient`: `getJSON`, `putJSON`, `getText`, `list`, `delete` |
| `@ottabase/cf/kv-cache`       | `withCache`, `invalidateCache`, `invalidateCacheByPrefix`           |
| `@ottabase/cf/cache-keys`     | The key helpers, `CacheKeyBuilder`, `parseKey`                      |
| `@ottabase/cf/r2`             | `createR2Client`: `put`, `get`, `head`, `list`, `delete`, multipart |
| `@ottabase/cf/hyperdrive`     | `createHyperdriveClient`, for a PostgreSQL or MySQL database        |
| `@ottabase/cf/queues`         | `createQueuesClient`, `processQueueBatch`                           |
| `@ottabase/cf/secrets`        | `createSecretsClient`: `get`, `getRequired`, `getWithDefault`       |
| `@ottabase/cf/rate-limiting`  | `createRateLimitingClient`: `limit`, `check`                        |
| `@ottabase/cf/turnstile`      | `requireHuman`, `verifyTurnstile`, `TURNSTILE_HEADER`               |
| `@ottabase/cf/vectorize`      | `createVectorizeClient`                                             |
| `@ottabase/cf/ai-search`      | `createAiSearchClient`, `openAiSearchInstance`                      |
| `@ottabase/cf/ai`             | `createAiClient`: `run`, `embed`, `generateText`, `decide`          |
| `@ottabase/cf/browser`        | `createBrowserClient`                                               |
| `@ottabase/cf/workflows`      | `createWorkflowsClient`                                             |
| `@ottabase/cf/durable-alarms` | `AlarmQueue`                                                        |

Most clients have `getRaw()`, which gives you the binding.

## Limits

- `createD1Client` runs SQL as you write it. It knows nothing about organizations, so use a
  [model](../ottaorm/README.md) in an app.
- A KV value can be seen elsewhere up to a minute after it changed. A key is at most 512 bytes, and the key helpers
  throw above that.
- An AI Search name is at most 128 characters, a scope at most 60 bytes, and a document has at most five fields of its
  own.
- `ask` refuses an answer when a passage from outside the scope reached the model (`AI_SEARCH_SCOPE_LEAK`).
