# Cache keys

How to name what you put in KV, so that one organization can never read another's cached value. Read it before you cache
anything that depends on who is asking.

KV is one big list of names shared by every organization, person and app. Row-level security does not apply to it: the
key is the only thing that keeps two tenants apart. So let a helper build the key.

## Cache a value

```typescript
import { orgKey } from '@ottabase/cf/cache-keys';
import { withCache } from '@ottabase/cf/kv-cache';

const key = orgKey('reports', organizationId, 'summary');
const report = await withCache(env.OBCF_KV, key, 300, () => buildReport());
```

`withCache` returns the cached value, or calls your function, stores the answer for 300 seconds and returns it. The key
is `reports:org:acme:summary`.

Take `organizationId` from the verified caller, never from a header or the address.

## Choose the helper

Ask what the value depends on. Everything it depends on belongs in the key:

| Helper            | The value differs by       | Key                                    |
| ----------------- | -------------------------- | -------------------------------------- |
| `globalKey`       | Nothing                    | `system:maintenance`                   |
| `orgKey`          | Organization               | `reports:org:acme:summary`             |
| `userKey`         | Person                     | `inbox:usr:u1:unread`                  |
| `appKey`          | App                        | `config:app:web:settings`              |
| `orgUserKey`      | Organization and person    | `reports:org:acme:usr:u1:mine`         |
| `orgAppKey`       | Organization and app       | `brand:org:acme:app:web:logo`          |
| `appUserKey`      | App and person             | `config:app:web:usr:u1:theme`          |
| `orgAppUserKey`   | All three                  | `access:org:acme:app:web:usr:u1:perms` |
| `versionedOrgKey` | Organization and a version | `reports:org:acme:v2:summary`          |

The first argument is a namespace: the name of your feature or package. The ids come next, in the order of the helper's
name. Whatever follows is up to you.

If a value depends on permissions, two people in one organization can see different things. Then `orgKey` is not enough.
Use `orgUserKey`.

For another order, build the key step by step:

```typescript
import { CacheKeyBuilder } from '@ottabase/cf/cache-keys';

const base = CacheKeyBuilder.create('reports').org(organizationId);
const key = base.version(3).user(userId).segment('summary').build();
```

### What the helpers check

- An empty id is an error. A missing organization can never become a shared key.
- Colons and spaces in an id become dashes, so an id cannot pretend to be another part of the key. `a:b` and `a-b` end
  up the same, so do not use such ids side by side.
- A key longer than 512 bytes is an error. That is KV's limit.

## Throw a value away

### One value

```typescript
import { invalidateCache } from '@ottabase/cf/kv-cache';

await invalidateCache(env.OBCF_KV, key);
```

Do it right after the write that made it wrong.

### Everything of one organization

Put a version in the key and raise it. Old values are never read again and expire by themselves:

```typescript
import { orgKey, versionedOrgKey } from '@ottabase/cf/cache-keys';

const versionKey = orgKey('reports', organizationId, 'version');
const version = (await env.OBCF_KV.get(versionKey)) ?? '1';
const summary = versionedOrgKey('reports', organizationId, version, 'summary');

// To drop them all
await env.OBCF_KV.put(versionKey, String(Number(version) + 1));
```

### Everything with a prefix

`invalidateCacheByPrefix(env.OBCF_KV, 'reports:')` lists the keys and deletes them. It is slow when there are many, and
a key written a moment ago may be missed.

## What to expect from KV

- **It is late.** After a write or a delete, other locations can see the old value for 60 seconds or longer.
- **It can be empty.** Your function has to work without the cache.
- **It keeps nothing for less than 60 seconds.** A shorter time is an error.
- **It is not a counter.** Two writes at once lose one. Use a table, or
  [`@ottabase/meter`](../packages/meter/README.md).

So never let a cached value alone decide what someone may do. If you cache access, keep the time short and delete the
value when the access changes.

## Keys the framework uses

Do not write to these. They are here so that you recognise them in KV:

| Key                                              | What it holds                                    |
| ------------------------------------------------ | ------------------------------------------------ |
| `auth:usr:{id}:sess:{session}`                   | A session's snapshot                             |
| `auth:usr:{id}:revoked`                          | Sessions before this moment are no longer valid  |
| `auth:usr:{id}:revoked-jti:{session}`            | One session that was signed out                  |
| `auth:usr:{id}:member-orgs`                      | The person's organizations, for five minutes     |
| `auth:usr:{id}:member-groups:{org}`              | Their groups in one organization                 |
| `brand:kit:{id}:resolved`, `brand:app:{id}:meta` | A brand kit, and which pages use which           |
| `ratelimit:…`                                    | Counters, where there is no rate limiter binding |
| `dedupe:…`                                       | Jobs that must run once                          |

If your own code changes who belongs to an organization, call `invalidateMembershipCache` from
`worker/lib/auth-utils.ts`.
[After you change someone's access](./RBAC_MULTI_TENANT_GUIDE.md#after-you-change-someones-access) says what else is
needed.

`parseKey` takes a key apart again, which helps when you look at KV by hand.
