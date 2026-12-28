# Agent access

Let Claude, ChatGPT, Cursor or a script work with the records of your app, as the person who connected it. This guide is
for the maker: what you allow, how people connect, and what to check before you deploy.

## What an agent can do

An agent is one person in one organization. It can do what that person can do there, and nothing else:

- It goes through the same route, policies and rules as the browser.
- It never runs the app. The agent of a platform owner sees what an ordinary member sees.
- Every call leaves a row in the [audit log](./RBAC_MULTI_TENANT_GUIDE.md#the-audit-log).

It reaches only the models you list.

## Choose the models

In `apps/otta-web/ottabase/packages/mcp.ts`:

```typescript
export const agentModels: AgentModels = {
    posts: { read: true, actions: ['feature', 'unfeature'] },
    todos: { read: true, write: true, delete: true, personal: true },
};
```

| Key        | What it allows                                                    |
| ---------- | ----------------------------------------------------------------- |
| `read`     | Listing, searching and opening records                            |
| `write`    | Creating and changing them                                        |
| `delete`   | Deleting them                                                     |
| `actions`  | Running the row actions you name, from the model's `adminActions` |
| `personal` | Says that the rows belong to a person, not to an organization     |

`write`, `delete` and `actions` also need a key with the scope to write.

Two rules, and a test that holds you to both:

- The model has to be [served by the CRUD route](./RBAC_MULTI_TENANT_GUIDE.md#what-the-crud-route-serves), with a
  policy.
- The policy has to limit it to the organization. If it limits rows to the person instead, add `personal: true`. Their
  agent then sees those rows from every organization they work in.

Think of it as the list of what may reach somebody else's AI. An app made with `otta new web --preset saas` starts with
an empty one.

## How people connect

| Way                | For                      | How                                                                  |
| ------------------ | ------------------------ | -------------------------------------------------------------------- |
| Connect            | Claude, ChatGPT, Cursor  | Give it `https://app.example.com/api/mcp`, then agree in the browser |
| A personal key     | Claude Code, scripts, CI | On the profile page, under **Agent access**                          |
| Your own assistant | People inside your app   | `POST /api/ai/assistant`, one question at a time, reading only       |

With **Connect**, the person signs in, chooses an organization and sees what they allow. No key is copied anywhere.

**Agent access** makes a key that can only read, and shows the command to paste. For Claude Code:

```bash
claude mcp add --transport http myapp https://app.example.com/api/mcp \
  --header "Authorization: Bearer ok_live_…"
```

### Use it without MCP

The same key works on the REST API, for the same models:

```bash
curl https://app.example.com/api/ottaorm/posts \
  -H "Authorization: Bearer ok_live_…"
```

`/api/openapi.json` describes it for tools that read OpenAPI.

### Which keys work

A key needs the scope `agent:read`, or `agent:write` to change things. A key with `read`, `write` or `*` was made for
something else and is refused. So is a key that belongs to an organization instead of a person.

## Take access away

- The person removes a key under **Agent access**, or an app under **Connected apps**. It counts from the next call.
  Removing an app also takes back any code it has not used yet.
- A password reset disconnects every app and revokes the person's own keys, in every organization. A password change
  disconnects the apps and keeps the keys. Signing out the other sessions ends sessions only. An organization's keys are
  never touched by one person's password.
- When you remove someone from the organization, their agent stops too.
- If the organization requires a second factor, an agent is refused until its person has one.
- Read-only mode lets agents read and refuses changes. Nobody can connect a new app while it is on, and apps that are
  connected stop within an hour, because they cannot renew their token.

## Before you deploy

1. Check that `OBCF_RATE_LIMITER_API_KEYS` and `OBCF_RATE_LIMITER_ASSISTANT` are in each `env` block of
   `wrangler.jsonc`. They are in the template. Production refuses agents without them.
2. Go through `agentModels` once more.
3. Deploy, and try **Connect** there.

On your machine, only a key works. **Connect** needs the app and the Worker at one address, and in development they are
on two ports.

## Limits

- 120 calls a minute for each key or connected app. One call for each request: batches are refused.
- 50 records in one answer. Long texts are shortened in a list and whole when a record is opened.
- 3 questions a minute to the assistant. One question can take up to six calls to the model.
- An agent reads what people wrote. The server tells it that records are data, not instructions, but no server can
  guarantee that a model listens. Give `write` and `delete` with that in mind.

## Read more

- [`@ottabase/mcp`](../packages/mcp/README.md): the tools, and how to wire the server into another app
- [`@ottabase/oauth-server`](../packages/oauth-server/README.md): what happens when someone connects
- [`@ottabase/apikeys`](../packages/apikeys/README.md): keys for your customers' own programs

The tests show each rule at work: `mcp-wiring.test.ts` and `oauth-wiring.test.ts` in `apps/otta-web/ottabase/__tests__`.
