# @ottabase/ottaai

Calls AI models through Cloudflare's AI Gateway, and lets your customers use a provider key of their own. Reach for it
for every AI feature in an app with accounts: a call uses the key of the person, or else of their organization, or else
yours.

Whoever owns the key pays for the call. So you can offer strong models on a free plan, and your customers' words go to a
provider under their own contract.

## Install

```bash
pnpm otta add ottaai my-app
```

[`otta add`](../cli/README.md#add-a-package-to-an-app) writes the composition `ottabase/packages/ottaai.ts`, the line in
the package list and the admin pages. Then [run the migrations](../kernel/README.md#install-packages-in-an-app) to
create its table. otta-web already has it. No preset does.

## Setup

The gateway comes first. Create one under AI Gateway in Cloudflare, switch on its authentication, and make a token for
it. Set `CLOUDFLARE_ACCOUNT_ID`, `CFAI_GATEWAY_NAME` and the secret `CFAI_GATEWAY_TOKEN`.

Then choose who may pay. Both can be on at once, and then your key is what people have before they bring one.

### Let customers bring a key

Set the secret `AI_CREDENTIAL_SECRET`, which encrypts the keys they save. On your own machine `pnpm env:secrets` makes
one. For a deployed app:

```bash
openssl rand -base64 48
wrangler secret put AI_CREDENTIAL_SECRET --env production
```

Also set
[`byok_only`](https://developers.cloudflare.com/ai-gateway/features/unified-billing/#prevent-unified-billing-fallback-for-byok-third-party-providers)
on the gateway, so that a key that does not work cannot turn into a charge to you. The package asks for the same on each
call.

### Pay for it yourself

In `ottabase/ottabase.config.ts`:

```typescript
import { defineOttabaseConfig } from '@ottabase/config';

export default defineOttabaseConfig({
    appId: 'my-app',
    appName: 'My App',
    features: { ottaai: { platformProvider: 'openai', platformModel: 'gpt-4o-mini' } },
});
```

Then add the secrets for one of these:

| You pay      | Set                                                                                                                            |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| The provider | `CFAI_OPENAI_API_KEY`, with the provider's name in it                                                                          |
| Cloudflare   | `CFAI_API_TOKEN` with the permission Workers AI Read, and `platformBilling: 'unified'`. This one needs no `CFAI_GATEWAY_TOKEN` |

> [!WARNING]
>
> With your own key set, everybody who can sign in can spend your money. Read [Limit what you pay](#limit-what-you-pay)
> first.

If only you pay, set `byokEnabled: false`. Then no `AI_CREDENTIAL_SECRET` is needed.

A route that you made in the gateway works as a model too: `platformModel: 'dynamic/<route>'`. It needs a provider's
key, not Cloudflare's billing.

Admin > Infrastructure > AI gateway shows what the app really runs with.

## Quick example

From a page:

```typescript
import { api } from '@/lib/api';

const answer = await api<{ text: string }>('/api/ai/complete', {
    method: 'POST',
    body: { task: 'summarize', prompt: 'Summarise this in two sentences: …' },
});
console.log(answer.text);
```

The page names a task, never a model or a provider. Those are up to the server.

## Add a task

Tasks are in `worker/lib/ai.ts`. Each says what it needs:

```typescript
import type { AiTaskPolicy } from '@ottabase/ottaai';

export const replies: AiTaskPolicy = {
    key: 'reply',
    label: 'Draft a reply',
    maxTokens: 1024,
};
```

Always set `maxTokens`. Without it, some models write until they run out of room, and you or your customer pays for it.

With `mode: 'byok'` and `gate: 'required'` a task works only on a customer's own key. Anybody else gets a 402.

## Call a model from your own route

```typescript
import { AI_ERROR_HTTP_STATUS, AI_ERROR_MESSAGES } from '@ottabase/ottaai';
import { errorResponse } from '@ottabase/utils/http-errors';
import { getAiProvisioning } from '../lib/ai';

export async function handleReply(request: Request, env: CloudflareEnv, ctx: ExecutionContext): Promise<Response> {
    const found = await getAiProvisioning({ request, env, waitUntil: (work) => ctx.waitUntil(work) });
    if (!found) return errorResponse(AI_ERROR_MESSAGES.NOT_CONFIGURED, 501, { code: 'NOT_CONFIGURED' });
    if (!found.security.userId) return errorResponse('Sign in first', 401);

    const { gate, resolution } = await found.ai.resolveWithGate(found.ai.contextFrom({ authenticated: true }), 'reply');
    if (!gate.allowed) return errorResponse(AI_ERROR_MESSAGES.BYOK_REQUIRED, 402, { code: gate.code });
    if (!resolution.client) return errorResponse(AI_ERROR_MESSAGES.NOT_CONFIGURED, 501, { code: resolution.reason });

    const reply = await resolution.client.complete({ messages: [{ role: 'user', content: 'Hello' }] });
    if (!reply.ok) return errorResponse(reply.message, AI_ERROR_HTTP_STATUS[reply.code], { code: reply.code });
    return Response.json({ text: reply.result.text });
}
```

- Check the session yourself, as here. The package does not do it in your routes.
- Nothing throws when there is no key. `client` is then `null`.
- `client.stream(...)` gives the text piece by piece.
- `extra` hands the provider fields of its own. The model, the messages, the format, the tools and the number of tokens
  have their own options, and cannot be set there.
- Ask with `resolveWithGate`, not with `requireByok` and then `resolve`. That does the work twice.

## Read a picture, and get JSON

A task has to say that it does this. A call that sends a picture to another task is refused.

```typescript
const scan = { key: 'scan', requiredCapabilities: ['vision', 'json'], maxTokens: 4096 };

const reply = await client.complete({
    messages: [
        {
            role: 'user',
            content: [
                { type: 'text', text: 'Find the shop, the date and the total.' },
                { type: 'image', mimeType: 'image/jpeg', data: base64 },
            ],
        },
    ],
    responseFormat: { type: 'json', schema: receiptSchema },
});
if (reply.ok) console.log(reply.result.json);
```

- `data` is the picture in base64, without `data:` in front. JPEG, PNG, GIF and WebP work.
- `json` is always an object. If the model did not write one, the call fails with `INVALID_RESPONSE`. Mostly the reply
  was cut off, so give it more `maxTokens`.
- Check the fields yourself. The package does not compare them with your schema.
- `strict: true` lets the provider enforce the schema, where it can. Then every property must be `required`, and every
  object needs `additionalProperties: false`.

From a page, send pictures to `POST /api/ai/vision`.

## Let the model use tools

```typescript
import { runWithTools } from '@ottabase/ottaai';

const run = await runWithTools({
    complete: (options) => client.complete(options),
    messages: [{ role: 'user', content: 'Do I need an umbrella in Paris?' }],
    tools: [
        {
            name: 'get_weather',
            description: 'The weather in a city now.',
            inputSchema: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'] },
        },
    ],
    execute: async (call) => ({ content: await weatherIn(String(call.arguments.city)) }),
});
if (run.ok) console.log(run.result.text, run.usage);
```

The task needs `requiredCapabilities: ['tools']`. The tools of [`@ottabase/mcp`](../mcp/README.md) have the same shape,
and otta-web's assistant at `POST /api/ai/assistant` uses them.

- When `execute` throws, the model reads the error and can try again. So write errors for it.
- `run.messages` is the whole conversation, and `run.steps` the tools that ran. When `maxSteps` runs out, the last calls
  in `run.messages` have no answer: answer them or drop that turn before you go on with it.
- Look at `run.result.finishReason`. `length` means cut off, and is not an answer. Give the task 4096 tokens or more,
  because thinking counts too.
- Prefer `toolChoice: 'auto'`. Several models refuse to be forced.
- To write the loop yourself, add `assistantTurn(result)` to the messages, then one message with `role: 'tool'` for each
  call. Never take a turn's `replay` from a browser.
- Tools do not go together with `stream` or `responseFormat`.

## Compare texts by meaning

```typescript
const embedded = await client.embed({ input: ['first document', 'second document'] });
if (embedded.ok) console.log(embedded.result.vectors.length);
```

The task needs `requiredCapabilities: ['embedding']` and a `defaultModel` such as `openai/text-embedding-3-small`. Only
OpenAI works here. From a page, use `POST /api/ai/embed`.

## Show people where to put their key

Admins of an organization find it under Admin > Growth > AI providers. Other members have no page for it, so if
everybody may bring a key, put it on one of yours:

```tsx
import { api } from '@/lib/api';
import { AiProviderSettings, AiProvisioningProvider, type AiRequest } from '@ottabase/ottaai/react';

const request: AiRequest = async <T,>(path: string, init?: { method?: string; body?: unknown }) =>
    (await api<{ data: T }>(path, { method: init?.method ?? 'GET', body: init?.body })).data;

export const Keys = () => (
    <AiProvisioningProvider basePath="/api/ai" request={request}>
        <AiProviderSettings allowOrgScope />
    </AiProvisioningProvider>
);
```

It shows what answers now, lists the saved keys, and tests a key before it saves it. Nobody can read a saved key again,
not even you, so the field is empty when somebody changes an entry. Left empty, it keeps the key.

`allowOrgScope` offers a key for the whole organization, if the server allows it: `allowOrgCredentials` in the settings,
and the permission `ai:manage` for the person. `title` and `description` change its heading, and `title={null}` leaves
it out. `proxyName` is the name in the note on how a key is kept: Cloudflare AI Gateway, or `null` if you call providers
directly.

`useAiStatus`, `useAiProviders`, `useAiCredentials` and `useAiGate(task)` give you the data for a design of your own.
When it shows its errors itself, pass `useAiCredentials({ meta: { errorPresentation: 'local' } })`, or the app shows
them a second time. `explainReason`, `explainVerdict` and `explainFailure` turn codes into sentences.
`buildCustodyDisclosure()` has a paragraph for your privacy notice: Cloudflare sees the prompts, so name it there.

## Limit what you pay

- **How often.** `features.ottaai.rateLimit` counts the calls in a minute, whoever's key they use: 20 for a person, 120
  for an organization and 600 for the whole app. Set the last one to 0, and your key is not used at all. When the
  counting itself fails, calls on your key are refused and those on a customer's key pass.
- **How much.** This is for your key only. Set `features.ottaai.credits` to the name of a [meter](../meter/README.md),
  such as `ai.tokens`. Each token then costs a credit, and without credits a call is refused. Give everybody some when
  their plan starts.

In an app of your own, pass both as `quota` and `eventSink`. `createCreditMetering`, `allQuotas` and `fanOutEvents`
help, and `quota` learns from `source` whose money it is.

## Decide whose key counts

| Setting    | Value           | Means                                           |
| ---------- | --------------- | ----------------------------------------------- |
| `mode`     | `auto`          | A customer's key if there is one, or else yours |
|            | `byok`          | Only customers' keys                            |
|            | `platform`      | Only yours                                      |
| `strategy` | `user-then-org` | The person's key before the organization's      |
|            | `org-then-user` | The other way round. Good for companies         |
|            | `user`, `org`   | Only that one                                   |

A task can narrow `mode` and never widen it. Choose `strategy` before you have data, because it also decides who may see
which key.

A key that fails is not replaced by yours. The call fails, so that the person who must fix it hears of it. To allow one
second try on your key when a provider refuses theirs, set `degradation: 'platform-on-auth-error'` on the task.

## Find out why a key is not used

`GET /api/ai/explain?task=reply` lists every key that was considered, and why it was or was not taken. Every result also
has a `reason` and a `tenantReason`:

| `tenantReason`          | Means                                                         |
| ----------------------- | ------------------------------------------------------------- |
| `NO_CREDENTIAL`         | Nothing is saved                                              |
| `MODE_PLATFORM_ONLY`    | The task or the app does not use customers' keys              |
| `NO_TENANT_CONTEXT`     | Neither a person nor an organization is known                 |
| `CREDENTIAL_UNREADABLE` | The key cannot be decrypted. Was the secret changed?          |
| `NO_TENANT_SECRET`      | The task needs a customer's key, and the saved row holds none |
| `MERGE_INCOMPLETE`      | Something is missing to reach the provider                    |
| `CAPABILITY_UNMET`      | The provider or the model cannot do what the task needs       |

## Change the secret

Keep both secrets for a while. Set `AI_CREDENTIAL_KEYRING` to `{"k1":"<old>","k2":"<new>"}` and `AI_CREDENTIAL_KEY_ID`
to `k2`, then encrypt everything again:

```typescript
import { canRetireKey, rewrapCredentials } from '@ottabase/ottaai/ottaorm';

await rewrapCredentials({ keyring, decryptors: ai.decryptors, store: ai.store, fromKeyId: 'k1' });
const { safe, remaining } = await canRetireKey(ai.store, 'k1');
console.log(safe, remaining);
```

Take `k1` out only when `safe` is true, and keep it somewhere for as long as you keep backups.

## Test without a provider

```typescript
import { createMemoryStore, createMockTransport, createTestKeyring } from '@ottabase/ottaai/testing';

const transport = createMockTransport();
transport.script({ replies: [{ text: 'Bring one.' }] });
const store = createMemoryStore();
const keyring = createTestKeyring();
```

Give the three to `createAiProvisioning` from `@ottabase/ottaai/resolver`. With `strictModeSink` as `eventSink`, a test
fails when a call falls back to your key without your knowing.

## Wire it into an app of your own

otta-web's `worker/lib/ai.ts` is the example to copy. It calls `createAiProvisioningWithStorage` for each request with
these:

| Option                               | Meaning                                                               | Default                       |
| ------------------------------------ | --------------------------------------------------------------------- | ----------------------------- |
| `transport`                          | `createGatewayTransport()`                                            | Required                      |
| `platform`                           | Your account, gateway, provider, key and model                        | Required                      |
| `tasks`                              | The tasks                                                             | Required                      |
| `contextFrom`                        | Person, organization and app of the request, from the session         | Required                      |
| `verifyMembership`                   | Whether the person belongs to the organization. Asked every time      | Required with an organization |
| `authorize`                          | Who may change an organization's key. `createRbacAuthorize(security)` | Required with an organization |
| `keyring`                            | `createKeyring({ keys, currentKeyId })`                               | Required for customers' keys  |
| `mode`, `strategy`                   | As above                                                              | `auto`, `user-then-org`       |
| `byokEnabled`, `allowOrgCredentials` | Whether people, and organizations, may save keys                      | `true`                        |
| `quota`, `eventSink`                 | Limits, and what to do with events                                    | None                          |
| `defer`                              | `ctx.waitUntil`. Without it, records of a call are lost               | None                          |
| `handlers`                           | `contextFromRequest`, and `verifyLimiter` to limit tests of keys      | None                          |

Take the app's id from the settings, never from a header: the package reads keys without asking who may see them, so
what `contextFrom` says must be true. `ai.handlers` has the routes for the keys.

## Add a provider

The addresses, headers and formats of each are in `src/transports/providers.ts`, and `src/registry.ts` has what the form
shows. Write the test in `src/__tests__/gateway-wire.test.ts` first: it compares each address, header and body word for
word. Do not guess an address. Some have a `/v1` and some must not.

Before a release, try a real one:

```bash
OTTAAI_SMOKE_ACCOUNT_ID=… OTTAAI_SMOKE_GATEWAY=… OTTAAI_SMOKE_PROVIDER=openai \
    OTTAAI_SMOKE_MODEL=gpt-4o-mini OTTAAI_SMOKE_KEY=sk-… \
    pnpm --filter @ottabase/ottaai exec vitest run gateway-smoke
```

## Reference

### Entry points

| Import                                | Holds                                                         |
| ------------------------------------- | ------------------------------------------------------------- |
| `@ottabase/ottaai`                    | Types, errors, `runWithTools`, `createKeyring`, encryption    |
| `@ottabase/ottaai/resolver`           | `createAiProvisioning`, credits, limits, checking a key       |
| `@ottabase/ottaai/ottaorm`            | The same with the database: `createAiProvisioningWithStorage` |
| `@ottabase/ottaai/transports/gateway` | `createGatewayTransport`                                      |
| `@ottabase/ottaai/manifest`           | `createOttaaiPackage`                                         |
| `@ottabase/ottaai/schema`             | The table                                                     |
| `@ottabase/ottaai/react`              | The settings and the hooks                                    |
| `@ottabase/ottaai/testing`            | For tests                                                     |

### Settings

Under `features.ottaai` in `ottabase/ottabase.config.ts`. [`@ottabase/config`](../config/README.md#settings) lists the
variables that win over them.

| Setting                                                | Default                                                                                            |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| `mode`, `strategy`                                     | `auto`, `user-then-org`                                                                            |
| `byokEnabled`, `allowOrgCredentials`                   | `true`                                                                                             |
| `appScope`                                             | `strict`: a key works in the app it was saved in. `wildcard` lets a key without an app work in all |
| `platformProvider`, `platformModel`, `platformBilling` | None                                                                                               |
| `gateway`                                              | `CFAI_GATEWAY_NAME`                                                                                |
| `rateLimit`                                            | `perUser` 20, `perOrganization` 120, `perApp` 600                                                  |
| `images`                                               | `maxCount` 4, `maxBytes` 4 MB, `maxTotalBytes` 8 MB, `perUserPerMinute` 10                         |
| `credits`                                              | None                                                                                               |

### Environment

| Name                                                                               | For                                          |
| ---------------------------------------------------------------------------------- | -------------------------------------------- |
| `CLOUDFLARE_ACCOUNT_ID`, `CFAI_GATEWAY_NAME`                                       | The gateway                                  |
| `CFAI_GATEWAY_TOKEN`                                                               | Every call, except with Cloudflare's billing |
| `CFAI_<PROVIDER>_API_KEY`                                                          | Your key, such as `CFAI_ANTHROPIC_API_KEY`   |
| `CFAI_API_TOKEN`                                                                   | Cloudflare's own billing                     |
| `CFAI_AZURE_RESOURCE_NAME`, `CFAI_AZURE_DEPLOYMENT_NAME`, `CFAI_AZURE_API_VERSION` | Azure. All three, or it is not offered       |
| `AI_CREDENTIAL_SECRET`                                                             | Encrypts saved keys. 32 bytes or more        |
| `AI_CREDENTIAL_KEYRING`, `AI_CREDENTIAL_KEY_ID`                                    | The same with several secrets                |

### Fields of a task

| Field                  | Meaning                                                                    | Default            |
| ---------------------- | -------------------------------------------------------------------------- | ------------------ |
| `key`, `label`         | Its name in code, and for people                                           | `key` is required  |
| `maxTokens`            | How much it may write                                                      | None               |
| `requiredCapabilities` | `vision`, `json`, `tools`, `embedding` and others                          | None               |
| `mode`                 | Narrows the app's mode                                                     | The app's          |
| `gate`                 | `required` refuses without a customer's key. `soft` does not               | `soft`             |
| `defaultModel`         | The model on your key, such as `openai/gpt-4o-mini`                        | `platformModel`    |
| `modelPolicy`          | `tenant-preferred`, or `task-pinned` with `pinnedModels` for each provider | `tenant-preferred` |
| `unknownModelPolicy`   | `deny` refuses a model that is not known to do what is needed              | `deny`             |
| `degradation`          | See [whose key counts](#decide-whose-key-counts)                           | `strict`           |

### What each provider can do

| Provider                             | Pictures in a call | JSON      | JSON with `strict` | Tools |
| ------------------------------------ | ------------------ | --------- | ------------------ | ----- |
| `openai`                             | 20                 | Enforced  | Enforced           | Yes   |
| `anthropic`                          | 20                 | Asked for | Enforced           | Yes   |
| `google-ai-studio`                   | 20                 | Enforced  | Enforced           | Yes   |
| `mistral`                            | 8                  | Enforced  | Enforced           | Yes   |
| `groq`                               | 3                  | Enforced  | Asked for          | Yes   |
| `azure`                              | 10                 | Enforced  | Asked for          | Yes   |
| `deepseek`                           | 20                 | Enforced  | Asked for          | No    |
| `perplexity`                         | 20                 | Asked for | Enforced           | No    |
| Dynamic routes, Cloudflare's billing | None               | Asked for | Asked for          | No    |

"Asked for" means that the instruction says so and the package checks the reply. `workers-ai` works with Cloudflare's
billing only. `cohere` and `hugging-face` are known but cannot be called.

If you know that your own route can do more, say so:
`createGatewayTransport({ routeSupport: { azure: { jsonSchema: true } } })`.

### Routes

Under `/api/ai`, for people who are signed in:

| Route                                                      | Does                                                     |
| ---------------------------------------------------------- | -------------------------------------------------------- |
| `POST /complete`                                           | Runs a task on text: `{ task, prompt, system }`          |
| `POST /vision`                                             | The same with `images: [{ mimeType, data }]`             |
| `POST /assistant`                                          | Answers a question about the records the person may read |
| `POST /embed`                                              | `{ input, dimensions }`                                  |
| `GET /status`, `GET /providers`                            | What answers now, and which providers can be chosen      |
| `GET /explain?task=`                                       | Why                                                      |
| `GET /credentials`, `POST /credentials`                    | The saved keys, without the keys themselves. Saves one   |
| `PATCH /credentials/:id`, `DELETE /credentials/:id`        | Changes or removes one                                   |
| `POST /credentials/test`, `POST /credentials/:id/activate` | Tests one, or makes it the one in use                    |

`GET /api/admin/ai/config` is what the admin page shows.

### Errors

| Code                                  | Status | Means                                                      |
| ------------------------------------- | ------ | ---------------------------------------------------------- |
| `BYOK_REQUIRED`                       | 402    | The task needs a customer's key                            |
| `NOT_CONFIGURED`                      | 501    | There is no key at all                                     |
| `INVALID_KEY`, `MODEL_NOT_FOUND`      | 400    | The provider refused the key, or does not know the model   |
| `RATE_LIMITED`, `VERIFY_RATE_LIMITED` | 429    | Too many calls, or too many tests of keys                  |
| `CREDENTIAL_UNREADABLE`               | 409    | A saved key cannot be decrypted                            |
| `VALIDATION`                          | 422    | The call is not right, such as a picture that is too large |
| `INVALID_RESPONSE`                    | 502    | The reply is not what was asked for                        |
| `UNSUPPORTED_OPERATION`               | 501    | This provider cannot do it                                 |
| `TIMEOUT`                             | 504    | It took too long                                           |

`AI_ERROR_HTTP_STATUS` and `AI_ERROR_MESSAGES` have the status and a sentence for each.

### Tables

`ai_provider_credentials`. Keys are encrypted, and bound to their row: copied into another, they cannot be read.

## Limits

- It sends text and pictures and gets text, JSON or vectors. It makes no pictures and handles no sound.
- A picture may have 5 MB, all together 14 MB, and a call at most 20. otta-web allows less.
- A run with tools makes 6 calls to the model, or up to 20 with `maxSteps`. It runs 8 tools for each reply
  (`maxCallsPerStep`), and cuts one result at 24,000 characters (`maxResultCharacters`) and all of them at 96,000
  (`maxRunCharacters`).
- The gateway is told not to keep prompts and replies. It keeps the numbers, and the task, app, organization and user.
- The limits are not exact. Many calls at the same moment can go a little over.
