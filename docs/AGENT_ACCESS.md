# Agent access: AI agents on your app's data

How an Ottabase app lets Claude, ChatGPT, Cursor, a script, or its own assistant work with its records, and what you
decide as the maker. The packages: `@ottabase/mcp` (the MCP server, keyed REST, OpenAPI, the tools) and
`@ottabase/oauth-server` ("Connect" without a pasted key). otta-web has both; `--preset saas` keeps them.

## The one rule

An agent is **a person in one organization**, calling the app's own CRUD policy path. It has that person's permissions
there, RLS, every rule of the CRUD route, and an audit row per call. It never holds platform authority (a platform
owner's agent sees what an ordinary member sees) and never acts in the `system` organization.

## What you decide

`agentModels` in `ottabase/packages/mcp.ts`: the models someone else's AI may touch.

```typescript
export const agentModels: AgentModels = {
    posts: { read: true, actions: ['feature', 'unfeature'] },
    todos: { read: true, write: true, delete: true, personal: true },
};
```

Listing a model makes it readable. Writes, deletes and row actions (`static adminActions`) are opt-in per model, and
only a token with the write scope gets them. Every listed model must already be on the generic CRUD route
(`GENERIC_CRUD_ALLOWLIST`, with an RLS policy). A new app from `--preset saas` starts with an empty list: no tools until
you add your models.

A listed model must be scoped to the caller, and the wiring test holds you to it: organization-scoped by its RLS policy,
or declared `personal: true` when its rows belong to the person (user-scoped, like todos). A personal model's rows
follow the person: a token issued in one organization reads what they made in another, so declare it only when that is
intended.

**Token scopes.** API keys carry the namespaced scopes `agent:read` and `agent:write`; the Agent access card mints
`agent:read`. A key with only `read`/`write` or `*` is refused: agent access is minted deliberately, never inherited by
a key made for something else. OAuth tokens keep the plain `read`/`write` scope names (that is the vocabulary consent
shows), and every OAuth grant carries at least `read`.

## How people connect

| Way             | Who                      | How                                                                                  |
| --------------- | ------------------------ | ------------------------------------------------------------------------------------ |
| Connect (OAuth) | Claude, ChatGPT, Cursor  | Paste `https://your-app/api/mcp`; agree on `/oauth/authorize`; pick the organization |
| A personal key  | Claude Code, scripts, CI | Profile, **Agent access**: a read-only key and the copyable setup commands           |
| The assistant   | Your own UI              | `POST /api/ai/assistant`: one question, read only, as the signed-in person           |
| REST            | Any HTTP client          | The same key or token on `/api/ottaorm/<model>`, described by `/api/openapi.json`    |

The profile's **Connected apps** card lists OAuth clients and disconnects them (every token of that app and any code it
has not used yet, at once). A key is revoked from **Agent access**.

A password reset disconnects every app and revokes the person's own keys, in every organization. A password change
disconnects the apps and keeps the keys. "Sign out all other sessions" ends sessions only. An organization's keys belong
to the organization and are never touched by one person's password.

## Before you deploy

- Bind `OBCF_RATE_LIMITER_API_KEYS` (120 requests a minute per key or token) and `OBCF_RATE_LIMITER_ASSISTANT` (3
  questions a minute per person) in every env block of `wrangler.jsonc`. Production refuses the requests without them.
  See `docs/CLOUDFLARE_DEPLOY.md`.
- Nothing else: no new tables to create by hand (migrations run), no secrets, no Durable Object.
- Try Connect on a deployed preview. In local development the Vite proxy forwards `/api` and `/.well-known`, but the
  Worker names its own origin as the issuer and consent page, which is the Worker's port, not Vite's. A pasted key works
  locally.

## Operations

- **Read-only mode** lets `/api/mcp` through (every MCP call is a POST) and refuses writes per call. It blocks every
  OAuth POST: no consent, no new or refreshed tokens, no disconnect or revoke. Issued access tokens read until they
  expire (an hour).
- **A removed member's** key or token stops at the next request once the member routes invalidate the membership cache,
  and within 300 seconds otherwise.
- **An organization's two-factor policy** binds keys and tokens: once its date has come, a person without a second
  factor is refused on `/api/mcp` and keyed REST (a 403, never a 401: the token is valid, so an `invalid_token`
  challenge would only loop the client) until they turn one on. A token has no sign-in method, so the check is a union:
  it holds if the policy's strictest answer (asked with no method) requires a factor, unless a linked account names a
  method the policy exempts, an SSO connection the organization's own identity provider owns. That is looser than one
  session's check, which knows how the person actually signed in: a person with an exempt SSO account linked keeps their
  keys even when they also hold a password.
- **One call per request.** `/api/mcp` refuses a JSON-RPC batch, so the per-key limit counts every tool call.
- **The assistant** takes 3 questions a minute per person (each is up to six model calls, and every model call counts
  against `ai.rateLimit.perUser`), runs at most 8 tool calls of one reply, and sends at most 96,000 characters of tool
  output back to the model per question.
- **Audit**: one row per call through every door. `agent:<tool>` rows for MCP and assistant calls (argument names, never
  values), `agent:rest:<method>` rows for keyed REST calls (model and id from the path, never the query string or body),
  `oauth:*` rows for grant events (connected, refreshed, revoked, a reused code or refresh token).

## Where to read more

`packages/mcp/README.md`, `packages/oauth-server/README.md`, the `ottabase-mcp` skill, `AGENTS.MD` → "@ottabase/mcp
(agent access)". The end-to-end tests are the executable spec: `apps/otta-web/ottabase/__tests__/mcp-wiring.test.ts` and
`oauth-wiring.test.ts`.
