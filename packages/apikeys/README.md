# @ottabase/apikeys

Gives your customers keys to call your API from their own programs. A key has scopes and an end date, can be revoked,
and is shown once.

These are keys you hand out. Keys that you use yourself, such as OpenAI's, belong to
[`@ottabase/ottaai`](../ottaai/README.md).

## Install

```bash
pnpm otta add apikeys my-app
```

[`otta add`](../cli/README.md#add-a-package-to-an-app) writes the composition `ottabase/packages/apikeys.ts` and the
line in the package list. Then [run the migrations](../kernel/README.md#install-packages-in-an-app) to create its table.
otta-web and the `saas` preset already have it.

## Quick example

Protect a route:

```typescript
import { apiKeys } from '../../ottabase/packages/apikeys';

const auth = await apiKeys.authenticate(request, env, { scopes: ['events:ingest'] });
if (auth instanceof Response) return auth;

const { organizationId, userId, appId } = auth.subject;
```

`authenticate` answers 401 when there is no good key, and 403 when the key lacks a scope. The subject says whose key it
is. Store it with what you save, and do not believe an organization in the body.

The customer sends the key in either header:

```bash
curl https://app.example.com/api/ingest -H "Authorization: Bearer ok_live_…"
curl https://app.example.com/api/ingest -H "X-Api-Key: ok_live_…"
```

## Choose the scopes

Scopes are words you make up. List them in the composition, and nobody can ask for another:

```typescript
import { createApiKeys, createApiKeysPackage } from '@ottabase/apikeys';
import { resolvePackageCaller } from './caller';

export const apiKeys = createApiKeys<CloudflareEnv>({ prefix: 'ok_live_' });

export const apiKeysPackage = createApiKeysPackage<CloudflareEnv>({
    keys: apiKeys,
    resolveCaller: resolvePackageCaller,
    allowedScopes: ['read', 'write', 'events:ingest'],
});
```

The scope `*` allows everything. `agent:read` and `agent:write` belong to [agent access](../mcp/README.md).

## Let people make their own

The page is yours to build. The routes are there, under `/api/keys`:

| Route         | Does                                                                                              |
| ------------- | ------------------------------------------------------------------------------------------------- |
| `GET /`       | The caller's keys. With `?scope=organization`, the organization's                                 |
| `POST /`      | Makes one from `name`, `scopes` and `expiresAt` (milliseconds). The answer has the key, this once |
| `DELETE /:id` | Revokes one                                                                                       |

Send `scope: 'organization'` with `POST` to make a key for the whole organization. That takes somebody who manages it,
and such a key has no `userId`.

From code, `apiKeys` has `issue`, `list`, `revoke` and `verify` as well.

`apiKeys.revokeAllForUser(env, { appId, userId })` revokes every key of one person, in every organization. Call it on a
password reset: whoever knew the old password may have made a key. An organization's keys have no user and stay.
`apiKeys.listOrganizationKeysMadeBy(env, { appId, userId })` returns the ones that person made and that still work, so
that the mail after a reset can name them. The key routes record who asked for an organization's key (`createdBy`); if
you call `issue` yourself for one, pass `createdBy`.

## Reference

### Entry points

| Import                     | Holds                                              |
| -------------------------- | -------------------------------------------------- |
| `@ottabase/apikeys`        | `createApiKeys`, `createApiKeysPackage`, the types |
| `@ottabase/apikeys/schema` | The table                                          |

### Options of `createApiKeys`

| Option              | Meaning                                                                           | Default    |
| ------------------- | --------------------------------------------------------------------------------- | ---------- |
| `prefix`            | How a key starts, so that people and scanners recognize it                        | `ok_live_` |
| `maxKeysPerSubject` | Keys one person or organization may have at a time                                | 25         |
| `touchIntervalMs`   | How often the time of last use is saved                                           | One minute |
| `afterVerify`       | Runs after a good key. Return a response to refuse. otta-web limits the rate here | None       |

### Tables

`api_keys`. It holds a SHA-256 of the key and its first characters, never the key.

## Limits

- A lost key cannot be shown again. Revoke it and make a new one.
- Without `afterVerify`, a key has no rate limit.
