# @ottabase/rbac

Answers "may this person do this, in this organization?" on the server. Use it in any route of your own that not every
signed-in person may call.

[Roles and tenants](../../docs/RBAC_MULTI_TENANT_GUIDE.md) explains the model behind it: roles, grants, permissions and
row-level security.

## Install

Every app made from the `web` template has it. To use it in a package of your own, add `"@ottabase/rbac": "workspace:*"`
to its dependencies.

The tables and the built-in roles belong to [`@ottabase/ottaorm`](../ottaorm/README.md) and are made when the app is set
up.

## Quick example

```typescript
import { hasPermission } from '@ottabase/rbac/admin-guard';
import { getRequestContext } from '@ottabase/rbac/request-context';
import { errorResponse } from '@ottabase/utils/http-errors';
import { getAuthOptions } from '../lib/auth-utils';

export async function handleReports(request: Request, env: CloudflareEnv) {
    const caller = await getRequestContext(request, env, { getAuthOptions, appId: 'my-app' });
    if (!caller.isAuthenticated) return errorResponse('Unauthorized', 401);
    if (!hasPermission(caller, 'reports:read')) return errorResponse('Forbidden', 403);
    return Response.json({ for: caller.organizationId });
}
```

`getRequestContext` verifies the session, finds the organization, checks that the person is an active member of it, and
reads what they hold there and in `system`. An organization they do not belong to becomes `null`, with no permissions
from it.

## Guard an admin route

In otta-web, `requireAdminAccess` from `worker/lib/admin-guard.ts` does this in one call. It is made of `assertAdmin`,
which you can use yourself:

```typescript
import { assertAdmin } from '@ottabase/rbac/admin-guard';

const allowed = assertAdmin(caller, { scope: 'organization', requiredPermissions: ['members:update'] });
if (allowed instanceof Response) return allowed;
```

| `scope`        | Lets in                                                         |
| -------------- | --------------------------------------------------------------- |
| `system`       | People with `platform:admin` from a grant in `system`           |
| `organization` | People with `org:admin` in the organization they are working in |
| `either`       | Both                                                            |

Always name the scope. Without one, `assertAdmin` takes `organization` when the request has an organization and `system`
when it has none.

A role's name decides nothing. Somebody may name a role `admin`, or own an organization of their own, so ask for a
permission.

## Ask about a person you already have

Every method needs an organization, or `'system'` for the app itself, and throws without one:

```typescript
import { Role, User } from '@ottabase/ottaorm/models';

const user = await User.find(userId);
const editor = await Role.findByName('editor');
if (!user || !editor) throw new Error('Not found');

const canPublish = await user.hasPermission('posts:publish', { organizationId });
const permissions = await user.getPermissions({ organizationId });

await user.assignRole(String(editor.get('id')), adminId, organizationId);
await user.removeRole(String(editor.get('id')), organizationId);
```

`hasAnyPermission`, `hasAllPermissions`, `roles`, `hasRole`, `hasAnyRole`, `hasAllRoles` and `isAdmin` work the same
way. After you change someone's roles, call `bumpProfileVersion(env, userId)` from `worker/lib/auth-utils.ts`, or their
open session still shows the old ones.

Roles are shared by the whole app. Only the grant belongs to an organization.

## Pass the caller around

`buildAppContext` puts the caller, the organization and the request in one object, for code that needs all of it:

```typescript
import { buildAppContext, isOwnerOrAdmin } from '@ottabase/rbac';

const context = await buildAppContext({
    organizationId: caller.organizationId,
    appId: caller.appId,
    user: caller.user,
    ipAddress: request.headers.get('cf-connecting-ip') ?? undefined,
});
if (!isOwnerOrAdmin(context)) return new Response('Forbidden', { status: 403 });
```

`createAuditData(context, action, resourceType, resourceId)` turns it into an entry for
[`@ottabase/audit`](../audit/README.md).

`buildAppContext` believes the `organizationId` you give it. Take it from `getRequestContext`, not from the request.

## Keep the answers in a cache

Reading roles takes a few queries for each request. A cache in KV avoids them. It is off until you start it, and no app
in this repository does:

```typescript
import { createKVClient } from '@ottabase/cf/kv';
import { getRBACCache, initRBACCache } from '@ottabase/rbac';

initRBACCache({ kv: createKVClient({ namespace: env.OBCF_KV }), ttl: 300 });
const cache = getRBACCache();
const caller = await getRequestContext(request, env, { getAuthOptions, appId: 'my-app', cache });
```

- Pass the same `cache` to `assignRole` and `removeRole`. They call `cache.invalidateOrganization(organizationId)`,
  which makes every stored answer for that organization old at once.
- Call it yourself after you change what a role may do, for each organization that uses the role.

## Reference

### Entry points

| Import                           | Holds                                                                                    |
| -------------------------------- | ---------------------------------------------------------------------------------------- |
| `@ottabase/rbac/request-context` | `getRequestContext`, `SYSTEM_ORGANIZATION_ID`                                            |
| `@ottabase/rbac/admin-guard`     | `assertAdmin`, `hasPermission`, `isPlatformAdmin`, `isOrgAdmin`, `assertBrandEditAccess` |
| `@ottabase/rbac/middleware`      | `withRBAC`, `checkPermission`, `checkRole`, and two decorators                           |
| `@ottabase/rbac/utils`           | `createRBACContext`, `evaluatePermission`, `evaluateRole`, `getAllowedActions`           |
| `@ottabase/rbac`                 | All of these, `buildAppContext` and the cache                                            |

### The caller

| Field                              | Meaning                                                    |
| ---------------------------------- | ---------------------------------------------------------- |
| `isAuthenticated`, `user`          | Whether someone is signed in, and their `User` model       |
| `organizationId`                   | The verified organization, or `null`                       |
| `permissions`, `roles`             | What they hold there and in `system`, together             |
| `systemPermissions`, `systemRoles` | What they hold in `system` only                            |
| `isSystemScope`                    | They are working on the app itself, not in an organization |

### Choose a check

| Function                                                                    | Gives                                                                       |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `hasPermission(caller, 'posts:update')`                                     | True or false                                                               |
| `evaluatePermission(caller, [...], { requireAll })`                         | `{ allowed, reason, missingPermissions }`. Never use it in an `if` as it is |
| `checkPermission(user, 'posts:update', { organizationId })`                 | Throws an `RBACError` when the answer is no                                 |
| `withRBAC(handler, { permissions, getUserFromRequest, getOrganizationId })` | A handler that answers 401 or 403 by itself                                 |

## Limits

- It checks what a person may do, not which rows they may see. In a route of your own, put `organizationId` in the
  query. The generic CRUD route does it with a [policy](../../docs/RBAC_MULTI_TENANT_GUIDE.md#row-level-security).
- A permission has two parts, `resource:action`. Either may be `*`. Anything else matches only itself.
- A person can be a member of an organization without a role in it, and then holds no permission there.
