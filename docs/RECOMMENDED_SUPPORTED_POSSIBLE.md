# The recommended way

Ottabase often allows more than one way to do a job, but it recommends one. Look a job up here before you start it, so
that your codebase does the same thing the same way everywhere.

In each table, **Use** is the default. **If that does not fit** is a good second choice. **Avoid** works, but you lose
what the default does for you. Where it says that lint refuses it, the check fails: do not switch the rule off, take the
other way.

## Data

| Job                | Use                                               | If that does not fit                   | Avoid                               |
| ------------------ | ------------------------------------------------- | -------------------------------------- | ----------------------------------- |
| Store records      | A model, its logic in methods                     | Drizzle inside a method                | The raw D1 binding. Lint refuses it |
| An API for them    | The CRUD route                                    | A route in `packages/app.ts`           | Repeating what CRUD does            |
| Use them in a page | `createModelHooks`                                | `useApiQuery`                          | `fetch()`. Lint refuses it          |
| Cache a value      | `withCache`, with a [key helper](./CACHE_KEYS.md) | `createKVClient`                       | A key made by hand                  |
| Store a file       | `POST /api/files`                                 | `files.put` in a route                 | Writing uploads to R2               |
| Back up            | [`@ottabase/vault`](../packages/vault/README.md)  | `vault.backup()` before a risky change | Only D1 Time Travel                 |

The CRUD route answers at `/api/ottaorm/:entity`. A cache key made by hand is how two organizations end up reading each
other's values. D1 Time Travel is Cloudflare's safety net, not a copy you hold.

## Screens

| Job                   | Use                                                           | If that does not fit                                 | Avoid                                    |
| --------------------- | ------------------------------------------------------------- | ---------------------------------------------------- | ---------------------------------------- |
| List and edit records | `createModelConfig` with `ModelCrud`                          | `DataTable` from `@ottabase/ui-datatable`            | A table built by hand                    |
| A form                | `ModelForm` from the same config                              | `Form` and `FormField` from `@ottabase/ui`           | A plain `<form>` with its own validation |
| A component           | [`@ottabase/ui`](../packages/ui/README.md)                    | `@ottabase/ui-mantine`, where Mantine has it already | One-off CSS                              |
| Colours and type      | Tokens from a [brand kit](../packages/brand-engine/README.md) | An override for one route, or one component          | Colours written into a component         |
| Shared state          | [`@ottabase/state`](../packages/state/README.md)              | `useState`, when one component needs it              | A second state library                   |

## Access

| Job                        | Use                                                  | If that does not fit                      | Avoid                                |
| -------------------------- | ---------------------------------------------------- | ----------------------------------------- | ------------------------------------ |
| Know who is calling        | `getSession`, or `useSession` in the browser         | `getRequestContext`, for roles as well    | Another auth library                 |
| Decide what they may do    | A permission, checked on the server                  | `ProtectedRoute`, to hide what would fail | Asking for a role's name             |
| Limit by plan              | [`@ottabase/flags`](../packages/flags/README.md)     | A check of the plan in one place          | Plan names in your routes            |
| Count usage                | [`@ottabase/meter`](../packages/meter/README.md)     | A `count` on the model                    | Reading a number and writing it back |
| Let customers use your API | [`@ottabase/apikeys`](../packages/apikeys/README.md) | The session, for your own pages           | One secret that everybody shares     |

[Roles and tenants](./RBAC_MULTI_TENANT_GUIDE.md) explains the first two.

## Work in the background

| Job                 | Use                                                        | If that does not fit                          | Avoid                                 |
| ------------------- | ---------------------------------------------------------- | --------------------------------------------- | ------------------------------------- |
| Do it later         | `dispatch` from `@ottabase/queue`                          | `createDispatcher`, for priorities and chains | Making the visitor wait               |
| Do it on a schedule | A task with [`@ottabase/cron`](../packages/cron/README.md) | `AlarmQueue` inside a Durable Object          | `setTimeout`: it dies with the Worker |
| Many long steps     | A job that dispatches the next one                         | `@ottabase/cf/workflows`                      | One request that does it all          |

## Mail and alerts

| Job                | Use                                                        | If that does not fit      | Avoid                            |
| ------------------ | ---------------------------------------------------------- | ------------------------- | -------------------------------- |
| Mail to one person | `resolveAppMailer(env)`                                    | A provider made by hand   | A second lookup of mail settings |
| Mail to a list     | The same, with `stream: 'bulk'`                            | A sender of its own       | Cloudflare Email Service         |
| Mail that comes in | [`@ottabase/postmaster`](../packages/postmaster/README.md) | Your own `email()` export | Polling a mailbox                |
| Tell you it broke  | [`@ottabase/alerts`](../packages/alerts/README.md)         | `POST /api/alerts/ingest` | Hoping someone reads the log     |

Cloudflare Email Service takes single mails only, such as sign-in links. `EMAIL_BULK_FROM` gives list mail its own
sender.

Before you mail a list, wrap the mailer with `suppressions.guard`, so that people who unsubscribed get nothing. Every
such mail needs a link to unsubscribe.

## AI, pages and PDFs

| Job               | Use                                                | If that does not fit                               | Avoid                              |
| ----------------- | -------------------------------------------------- | -------------------------------------------------- | ---------------------------------- |
| Call a model      | [`@ottabase/ottaai`](../packages/ottaai/README.md) | `@ottabase/cf/ai`, for Workers AI alone            | Calling a provider's API yourself  |
| Search by meaning | `@ottabase/cf/vectorize`                           | `@ottabase/cf/ai-search`, to index whole documents | Comparing vectors in the Worker    |
| Make a PDF        | [`@ottabase/cf-pdf`](../packages/cf-pdf/README.md) | `pdf` from `@ottabase/cf/browser`                  | Opening an address a stranger gave |

## The project

| Job                  | Use                                              | If that does not fit            | Avoid                                     |
| -------------------- | ------------------------------------------------ | ------------------------------- | ----------------------------------------- |
| Start an app         | `otta new web`                                   | `otta new worker`               | A Worker with no package list             |
| Answer with an error | `errorResponse`                                  | None                            | JSON in a `new Response`. Lint refuses it |
| Read a setting       | `env`, `getOttabaseConfig(env)`                  | None                            | `process.env`. Lint refuses it            |
| Add a dependency     | `catalog:` or `workspace:*`                      | `peerDependencies`              | A version of its own                      |
| Watch several apps   | [`@ottabase/fleet`](../packages/fleet/README.md) | `/api/fleet/report` with `curl` | Opening each admin in turn                |

`errorResponse` and `jsonResponse` come from `@ottabase/utils/http-errors`. For one small Worker, `otta new worker`
gives you server-rendered pages and an API.

## When you take another way

That is allowed, and sometimes right. Do it on purpose: say why in the code, keep it in one place, and check what the
default did for you that you now have to do yourself. Most often that is the filter on the organization.

The rules that lint enforces are listed in `AGENTS.MD`, under "Enforced by Lint", and defined in `eslint.config.mjs`.
