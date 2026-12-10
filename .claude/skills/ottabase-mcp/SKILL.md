---
name: ottabase-mcp
description:
    The Ottabase way to give AI agents access to an app's data: the MCP server at /api/mcp, keyed REST, OpenAPI and
    the in-app assistant (@ottabase/mcp). Use for "let an agent/Claude/Cursor read X", "expose this model to MCP",
    "add an agent tool", "agent can't see/write Y", "API for agents", "assistant that answers from our data". Stops
    agents from building a second, weaker policy path for AI callers.
---

# Agent access the Ottabase way

An agent is **a person in one organization**, calling the app's own CRUD policy path. There is no agent-specific
permission system, no separate endpoint per model, no service account.

## Expose a model to agents

1. The model is already on `/api/ottaorm/*`: it is in `GENERIC_CRUD_ALLOWLIST` (`worker/routes/ottaorm-crud.ts`) with an
   RLS policy in its manifest. If not, do that first (skill `ottabase-crud`).
2. Add it to `agentModels` in `ottabase/packages/mcp.ts`: `{ read: true }`, plus `write`, `delete`, `actions: [...]`
   only when someone else's AI should be able to change it. Writes reach only keys with the `agent:write` scope. A
   user-scoped model (rows belong to the person, no organization column) must be declared `personal: true`; the wiring
   test refuses it otherwise, because a personal model's rows follow the person across organizations.
3. Wrap the entry in `// otta:only <package>` if the model belongs to a strippable package.
4. Run `pnpm --filter @ottabase/otta-web test ottabase/__tests__/mcp-wiring.test.ts`: the isolation loop and the OpenAPI
   row check cover the new model on their own.

Fields come from the model (`fieldsToJsonSchema`): give fields a `label`/`description`, mark secrets `hidden`. A hidden
field can be neither read nor filtered, sorted or searched by an agent.

## Rules that bite

- **Never give an agent a session's security context.** `authenticateAgent` builds it with `securityContextFor`
  (`worker/lib/auth-utils.ts`): one organization's grants, `platformAdmin: false`, never `system`. A platform owner's
  key sees what a member sees, on purpose.
- **A new rule goes in the CRUD route, not in the tools.** Tools call `runOttaormCrud(context, caller)`; the grant
  (`worker/lib/crud-grant.ts`) is checked before anything else. A rule written in a tool is a rule the REST key path and
  the assistant miss.
- **A new non-CRUD capability for agents** is a row action (`static adminActions` with `permission` and `when`) listed
  in `agentModels.<model>.actions`, not a new tool. `run_action` re-checks both on the server.
- **The assistant (`POST /api/ai/assistant`) takes one question**, never a transcript or tool results from the browser,
  and runs with the read grant only.
- **Organization-wide keys are refused** (no person to act as). Do not "fix" that by mapping them to an admin.
- **An OAuth token (`oat_`, from `@ottabase/oauth-server`) is a key by another name**: `authenticateAgent` runs it
  through the same `principalFor`, grant and limiter. Never give it a path of its own.
- **Every MCP call is a POST.** Read-only mode lets `/api/mcp` through at the edge and refuses writes per call; keep
  that exemption if you touch `worker/lib/killswitch.ts`.

## Gotchas

- `OBCF_RATE_LIMITER_API_KEYS` and `OBCF_RATE_LIMITER_ASSISTANT` must be bound in every env block; production refuses
  the requests without them.
- Agent keys carry `agent:read` / `agent:write`, never plain `read`/`write` or `*`: agent access is minted on purpose,
  not inherited by a key made for something else. OAuth tokens keep plain `read`/`write` (consent's vocabulary).
- A removed member's key dies at once only where the member routes call `invalidateMembershipCache`; otherwise within
  300 seconds.
- Rows with no organization (platform-owned) are unreachable to agents. That is the design, not a bug.

## Authoritative sources

`packages/mcp/README.md`, `AGENTS.MD` → "@ottabase/mcp (agent access)", `ottabase/packages/mcp.ts`,
`ottabase/__tests__/mcp-wiring.test.ts`. Full docs: `/llms-full.txt`.
