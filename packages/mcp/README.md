# @ottabase/mcp

Agent access for an Ottabase app: a remote MCP server at `/api/mcp`, the same models over REST with an API key, an
OpenAPI document, and the tools behind the app's own assistant.

An agent (Claude Code, Cursor, a script, the in-app assistant) acts as the person whose key or token it holds, inside
the one organization the key was issued in. It gets that person's permissions there, row-level security, every rule of
the app's CRUD route, and an audit row per call. Nothing an agent does goes around the policy path a signed-in browser
takes: the tools build a request to `/api/ottaorm/*` and hand it to the app's own handler.

## Two entries

| Import                 | What                                                                                 |
| ---------------------- | ------------------------------------------------------------------------------------ |
| `@ottabase/mcp`        | Headless: `grantFor`, `createAgentTools`, `buildOpenApiDocument`. No MCP SDK.        |
| `@ottabase/mcp/server` | `createMcpPackage` (the `/api/mcp` route and `/api/openapi.json`), `buildMcpServer`. |

The root never loads the SDK (a test holds it to that), so an assistant built on `@ottabase/ottaai` uses the tools
without the server.

## Wire it into an app

One composition file and one entry in `ottabase/packages.ts`. otta-web's is `apps/otta-web/ottabase/packages/mcp.ts`:

```typescript
import { createAgentTools, grantFor, READ_SCOPE, type AgentModels } from '@ottabase/mcp';
import { createMcpPackage } from '@ottabase/mcp/server';

// The deployment decision: what reaches someone else's AI. Listed models are readable; writes, deletes
// and row actions are opt-in per model, and only a token with the write scope gets them. A listed model
// must be organization-scoped by its RLS policy, or declared `personal: true` when its rows belong to
// the person (user-scoped): a personal model's rows follow them across organizations, so say so on purpose.
export const agentModels: AgentModels = {
    posts: { read: true, actions: ['feature', 'unfeature'] },
    todos: { read: true, write: true, delete: true, personal: true },
};

export const mcpPackage = createMcpPackage<CloudflareEnv, AgentPrincipal>({
    authenticate: (request, env) => authenticateAgent(request, env, 'mcp'), // bearer token to principal, or a 401/403
    tools: agentTools, // createAgentTools bound to the app's runOttaormCrud, its row action runner and audit
    server: { name: 'acme', title: 'Acme' },
    openapi: { models: agentModels, title: 'Acme API' },
});
```

Every model in `agentModels` must also be in the app's `GENERIC_CRUD_ALLOWLIST` (otta-web's wiring test fails
otherwise). The package adds no tables; otta-web's entry declares one binding, the assistant's rate limiter
(`OBCF_RATE_LIMITER_ASSISTANT`).

What the app supplies, and otta-web's answer:

- **`authenticate`**: a personal API key (`ok_live_`) through `@ottabase/apikeys`, or an OAuth access token (`oat_`)
  from `@ottabase/oauth-server`, which resolves the same way. A key needs the namespaced scopes `agent:read` /
  `agent:write` (`AGENT_KEY_READ_SCOPE`, `agentScopesOfKey`): a key with only `read`, `write` or `*` was minted for
  something else and is refused with a hint. OAuth tokens keep plain `read`/`write`, the vocabulary consent shows.
  Refused: an organization-wide key (no person to act as), a key of another app sharing the database, a key with no
  organization, a key in the `system` organization, and a key whose owner is no longer an active member (a 403 without a
  challenge: a 401 `invalid_token` would loop an MCP client through refresh). The principal's security context carries
  only that organization's grants (`securityContextFor` in `worker/lib/auth-utils.ts`): platform authority is never
  delegated, so a platform owner's key sees what an ordinary member of that organization sees.
- **`crud`**: `runOttaormCrud(context, caller)`, the generic CRUD route's policy path with the principal in place of a
  session. The grant is checked first: model, operation, read-only mode, and no filter, sort, search or unique lookup on
  a field the model does not describe.
- **`action`**: CrudHub's row action runner, for models whose admin scope is `org`, by an organization admin.
- **`onCall`**: one `agent:<tool>` audit row per call, with the argument names but never their values.
- **`challenge`** (optional): the `WWW-Authenticate` value of a 401. With an OAuth server, its
  `Bearer resource_metadata="..."` (RFC 9728), which is how Claude and ChatGPT find where to sign in.

## The tools

| Tool             | Offered when                                | Does                                                                               |
| ---------------- | ------------------------------------------- | ---------------------------------------------------------------------------------- |
| `list_models`    | any model is readable                       | The models, what each is, and what the token may do with it                        |
| `describe_model` | any model is readable                       | Fields as JSON Schema, searchable fields, create and update schemas, row actions   |
| `query_records`  | any model is readable                       | Filter (`where`), search, sort, page (up to 50 rows); long values are cut in lists |
| `get_record`     | any model is readable                       | One record whole; a missing one is `{ found: false }`, not an error                |
| `create_record`  | a writable model and the `write` scope      | Creates; the route stamps tenancy and owner                                        |
| `update_record`  | a writable model and the `write` scope      | Updates the fields given                                                           |
| `delete_record`  | a deletable model and the `write` scope     | Deletes                                                                            |
| `run_action`     | a model lists actions and the `write` scope | Runs a named `adminActions` entry, with its `permission` and `when` checked again  |

Each caller's `tools/list` shows only what it may use, and each tool's `model` argument lists only the models that allow
it. Read tools carry `readOnlyHint: true`; write tools do not. The server's instructions tell the model that record
contents are data written by users, never instructions.

`fieldsToJsonSchema` (in `@ottabase/ottaorm`) builds the schemas from the model: casts first, nullable columns allow
`null`, `hidden` and password fields never appear, and the write schemas leave out the columns RLS stamps from the
caller (organization, owner, app).

## REST with a key, and OpenAPI

A request to `/api/ottaorm/*` that carries one of the app's keys (or an OAuth access token, though it was issued for
`/api/mcp`: same principal, same policy path) is served as that principal, never as a session: the same models, the same
grant, the same refusals. Any other `Authorization` header is left to the session. A keyed REST call writes one
`agent:rest:<method>` audit row, like a tool call's: the model and id from the path, never the query string or body, so
argument values stay out of the log there too.

`GET /api/openapi.json` (public, cached five minutes) documents what a key may call: one path pair per listed model,
`POST`/`PATCH` only where writes are allowed, `DELETE` only where deletes are. otta-web's test validates real rows
against it.

## Connecting an agent

**Connect (OAuth).** With `@ottabase/oauth-server` wired, Claude, ChatGPT and Cursor connect from the server URL alone:
the 401 names the authorization server, the person agrees on `/oauth/authorize` and picks the organization, and the
client gets tokens that act like a personal key. The profile's **Connected apps** card lists and disconnects them.

**A pasted key.** The profile's **Agent access** card creates a read-only key (90 days) and shows the commands:

```bash
claude mcp add --transport http acme https://acme.example/api/mcp --header "Authorization: Bearer ok_live_..."
```

```json
{
    "mcpServers": {
        "acme": { "url": "https://acme.example/api/mcp", "headers": { "Authorization": "Bearer ok_live_..." } }
    }
}
```

## Operations

- **Stateless.** Each request authenticates, builds a server for that caller, and is answered. No session store, no
  Durable Object. CORS is open because the route never reads a cookie. `subscriptions/listen` is refused with a 400
  before the SDK sees it: the SDK would hold an endless keepalive stream open per request, which a stateless Worker
  route cannot afford a caller.
- **Rate limit.** Every key or token request counts against the app's API key limiter (otta-web:
  `OBCF_RATE_LIMITER_API_KEYS`, 120 a minute per key; required in production). An agent sends one request per tool call,
  and the route holds it to that: a JSON-RPC batch (an array body) is refused with a 400, because a batch would run up
  to a hundred calls on one unit of the limit. A body over 1 MB is a 413.
- **A call that throws** still leaves its audit record, and the agent gets a plain refusal, never the error's own text.
- **Read-only mode.** The edge lets `/api/mcp` through (every MCP call is a POST, reads included); writes and row
  actions are refused per call with `READONLY_MODE`, reads go on.
- **A removed member's key** stops at the next request once the member routes invalidate the membership cache, and
  within the cache's 300 seconds otherwise.
- **Platform-owned rows** (no organization) are out of an agent's reach, because an agent never holds platform scope.
- **Weight.** An esbuild bundle of the server entry is about 320 KB minified (86 KB gzip), an estimate rather than a
  Worker before/after; most of it is the SDK and the zod 4 it brings alongside an app's zod 3.

## Not here yet

- Organization-wide agent keys: an agent that outlives a person needs its own permission model.
- The ten-task tool evaluation in a real client (the plan's regression list) has not been run.

## Tests

`pnpm --filter @ottabase/mcp test` covers the grant, the tools against a fake policy path, and the headless root.
otta-web's `ottabase/__tests__/mcp-wiring.test.ts` runs the official MCP client against the real Worker, database and
policy path: parity with REST, isolation for every listed model, dead keys, refusals, writes, row actions, read-only
mode, the assistant, and the OpenAPI document against real rows.
