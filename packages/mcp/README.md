# @ottabase/mcp

Lets AI agents such as Claude Code, Cursor and ChatGPT read and change the records of your app, as the person who
connected them. It serves a remote MCP server at `/api/mcp`, an OpenAPI document, and the same tools for an assistant of
your own.

[Agent access](../../docs/AGENT_ACCESS.md) is the guide: what to allow, how people connect, what to check before you
deploy. This manual covers the tools and the wiring.

## Install

```bash
pnpm otta add mcp my-app
```

[`otta add`](../cli/README.md#add-a-package-to-an-app) writes the composition `ottabase/packages/mcp.ts` and the line in
the package list. Agents sign in with [API keys](../apikeys/README.md), so add `apikeys` too. For a **Connect** button
instead of a pasted key, add [`oauth-server`](../oauth-server/README.md). otta-web and the `saas` preset already have
all three. The package has no tables of its own.

## Quick example

Choose what an agent may touch. This list, in the composition, is the only one:

```typescript
import type { AgentModels } from '@ottabase/mcp';

export const agentModels: AgentModels = {
    posts: { read: true, actions: ['feature', 'unfeature'] },
    todos: { read: true, write: true, delete: true, personal: true },
};
```

Then connect with a key from the profile page:

```bash
claude mcp add --transport http myapp https://app.example.com/api/mcp \
  --header "Authorization: Bearer ok_live_…"
```

For Cursor and others that read a file:

```json
{
    "mcpServers": {
        "myapp": {
            "url": "https://app.example.com/api/mcp",
            "headers": { "Authorization": "Bearer ok_live_…" }
        }
    }
}
```

## The tools

| Tool             | Offered when                                   | Does                                                     |
| ---------------- | ---------------------------------------------- | -------------------------------------------------------- |
| `list_models`    | Always                                         | The models, and what this key may do with each           |
| `describe_model` | Always                                         | The fields as JSON Schema, and the row actions           |
| `query_records`  | Always                                         | Filters, searches, sorts and pages, 50 records at a time |
| `get_record`     | Always                                         | One record, whole. A missing one is `{ found: false }`   |
| `create_record`  | The key can write, and a model allows `write`  | Creates one                                              |
| `update_record`  | The same                                       | Changes the fields it is given                           |
| `delete_record`  | The key can write, and a model allows `delete` | Deletes one                                              |
| `run_action`     | The key can write, and a model lists `actions` | Runs one of the model's `adminActions`                   |

An agent sees only the tools and the models it may use. Hidden fields and passwords are never described, and a filter,
sort or search on a field that is not described is refused.

Each call goes through the same code as `/api/ottaorm/*` in the browser, so your policies, roles and rules hold without
extra work.

## Use the tools in your own assistant

The main entry point has no server in it. Give the tools to a model through [`@ottabase/ottaai`](../ottaai/README.md):

```typescript
import { agentModels, agentTools } from '../../ottabase/packages/mcp';
import { grantFor, READ_SCOPE } from '@ottabase/mcp';

const tools = agentTools(env, request);
const caller = { userId, securityContext, via: 'assistant' as const, grant: grantFor(agentModels, [READ_SCOPE]) };

const offered = tools.list(caller);
const result = await tools.call(caller, 'query_records', { model: 'posts' });
console.log(offered.length, result.isError, result.text);
```

`POST /api/ai/assistant` in otta-web is a complete one: one question, read only, three a minute.

## Wire it into another app

`createMcpPackage` needs two functions. otta-web's composition is the example to copy.

| Option         | What you give it                                                       |
| -------------- | ---------------------------------------------------------------------- |
| `authenticate` | From a request to the person who asks, or a finished 401 or 403        |
| `tools`        | `createAgentTools({ crud, action, onCall })`, tied to your app         |
| `challenge`    | The `WWW-Authenticate` header of a 401. An OAuth server gives you this |
| `server`       | `name`, `title`, `version` and `instructions` that agents see          |
| `openapi`      | `{ models, title }`, to serve `/api/openapi.json`                      |
| `basePath`     | `/api/mcp`. Keep it under `/api/`                                      |

In `createAgentTools`, `crud(request, caller)` runs a request through your model API as that caller, `action` runs a row
action, and `onCall` is told about every call, for the audit log.

Answer 403, not 401, to a good key whose owner may no longer act. A client takes a 401 as a sign to connect again, and
tries for ever.

## Reference

### Entry points

| Import                 | Holds                                                               |
| ---------------------- | ------------------------------------------------------------------- |
| `@ottabase/mcp`        | `createAgentTools`, `grantFor`, `buildOpenApiDocument`. No MCP code |
| `@ottabase/mcp/server` | `createMcpPackage`, `createMcpFetch`, `buildMcpServer`              |

### Environment

| Name                          | Meaning                                                      |
| ----------------------------- | ------------------------------------------------------------ |
| `OBCF_RATE_LIMITER_API_KEYS`  | 120 calls a minute for each key. Required in production      |
| `OBCF_RATE_LIMITER_ASSISTANT` | 3 questions a minute for each person. Required in production |

### Routes

| Route                   | Does                                                                           |
| ----------------------- | ------------------------------------------------------------------------------ |
| `POST /api/mcp`         | The server. It has no sessions: each request is checked and answered by itself |
| `GET /api/openapi.json` | What a key may call on `/api/ottaorm/*`. Public                                |

## Limits

- One call in each request. A batch is a 400, a body over 1 MB a 413.
- `subscriptions/listen` is refused, so an agent asks and is not told.
- Organization-wide keys do not work. An agent is always a person.
- Rows that belong to no organization are out of reach.
- The server adds about 320 KB to the Worker, 86 KB compressed.
