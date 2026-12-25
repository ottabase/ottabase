# Roles and tenants

Who may do what, in which organization, and how one customer's rows stay apart from another's. Read this before you
write a route, a policy or a screen that not everyone may use.

[A SaaS on your own](./SOLO_FOUNDER_SAAS_GUIDE.md) shows the same rules at work in one feature.

## The model

A person can belong to an organization, and can hold roles there. These are two separate facts:

```text
person ── membership ──► organization    who is on the team, and who runs it
person ── role grant ──► organization    what they may do in it
person ── role grant ──► system          what they may do in the whole app
```

- An **organization** is one customer. Every account gets one of its own when it is made.
- A **membership** is a row in `organization_members`. Its role is `owner`, `admin` or `member`, and its status is
  `active`, `invited` or `suspended`. It decides whose rows a person can reach, and who may manage the members.
- A **role** is a named set of permissions, such as `editor`. The whole app shares one list of roles.
- A **grant** gives a person a role in one organization, or in `system`, which stands for the app itself.
- A **permission** is `resource:action`, such as `posts:publish`.

> [!IMPORTANT]
>
> A membership is not a grant. An invited member with the role `admin` is on the team but holds no permission until you
> [give them a role](#give-someone-a-role). Only the person's own organization comes with a grant.

A role's name decides nothing. Checks ask for a permission and for where the grant was made. Somebody who names a role
`admin`, or owns their own organization, does not reach the parts that run the app: those need `platform:admin` from a
grant in `system`.

## Built-in roles

Setup creates seven roles. Their definitions are in `packages/ottaorm/src/models/Role.ts`.

| Role               | Permissions                                                            |
| ------------------ | ---------------------------------------------------------------------- |
| `platform_owner`   | `*:*`, granted in `system`                                             |
| `owner`, `admin`   | Everything in the organization, including `org:admin`                  |
| `editor`           | `*:read`, `*:create`, `*:update`, `posts:publish`, `posts:manage`      |
| `author`           | `*:read`, `posts:create`, `posts:update`, `media:create`, `media:read` |
| `viewer`, `member` | `*:read`                                                               |

`owner` and `admin` hold the same set: the four actions on everything, `org:admin`, `media:*`, `comments:moderate`,
`audit:read`, `posts:publish`, `posts:manage` and `ai:manage`.

You cannot edit or delete these seven. Make a role of your own instead. When an update of Ottabase changes one of them,
open `/__bootstrap__/seed` to bring your database up to it.

New accounts become `owner` of their own organization. Set `features.authBehavior.signupRole` to `'member'` in
`ottabase.config.ts` to keep them out of the admin.

## Permissions

A permission has exactly two parts. In a role, either part may be `*`:

- `posts:update` allows one action on one thing.
- `posts:*` allows every action on posts.
- `*:read` allows reading everything.
- `*:*` allows all of it. Only `platform_owner` should hold it.

A single `*` means nothing, and a permission with three parts matches only itself.

You do not register a permission. Check for `projects:update` in your code, give it to a role, and it exists. The
wildcards of the built-in roles cover it at once: `editor` can already update projects.

Two permissions open the admin:

- `org:admin` runs one organization: its members, content and settings.
- `platform:admin` runs the app: every user, the infrastructure, the brand. It counts only from a grant in `system`.

## Check a permission

### In your own route

`getRequestContext` turns a request into a verified caller: who they are, which organization they are working in, and
what they hold there, together with what they hold in `system`.

```typescript
import { hasPermission } from '@ottabase/rbac/admin-guard';
import { getRequestContext } from '@ottabase/rbac/request-context';
import { errorResponse } from '@ottabase/utils/http-errors';
import { getOttabaseConfig } from '../../ottabase/config.loader';
import type { WorkerCtx } from '../lib/api-context';
import { getAuthOptions } from '../lib/auth-utils';

export async function requireReportReader(c: WorkerCtx) {
    const { appId } = getOttabaseConfig(c.env);
    const options = { getAuthOptions, appId };
    const caller = await getRequestContext(c.req, c.env, options);

    if (!caller.isAuthenticated) return errorResponse('Unauthorized', 401);
    if (!caller.organizationId) return errorResponse('Forbidden', 403);
    if (!hasPermission(caller, 'reports:read')) {
        return errorResponse('Forbidden', 403);
    }
    return caller;
}
```

It reads roles from the database on every call, so a change counts from the next request. Keep the refusal short: do not
say which permission was missing.

### In an admin route

`requireAdminAccess` from `worker/lib/admin-guard.ts` returns the caller, or a finished 401 or 403:

```typescript
import { requireAdminAccess } from '../lib/admin-guard';
import type { ApiRouteContext } from './router';

export async function handleReports(context: ApiRouteContext) {
    const auth = await requireAdminAccess(context, { scope: 'organization' });
    if (auth instanceof Response) return auth;
    // auth.userId, auth.organizationId, auth.appId
}
```

| `scope`           | Lets in                                                         |
| ----------------- | --------------------------------------------------------------- |
| `system`, default | People with `platform:admin` from a grant in `system`           |
| `organization`    | People with `org:admin` in the organization they are working in |
| `either`          | Both                                                            |

`requiredPermissions` adds permissions on top.

### On a user you already have

Every role method on `User` needs an organization, and throws without one:

```typescript
const user = await User.find(userId);
const canPublish = await user?.hasPermission('posts:publish', {
    organizationId,
});
```

Pass `'system'` to ask about the app itself.

### In the browser

The browser decides only what to show. The server refuses in any case.

```tsx
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { isOrgAdmin, useSession } from '@/lib/auth';

export function ReportsPage() {
    const { user } = useSession();
    return (
        <ProtectedRoute requiredPermissions={['reports:read']}>
            <h1>Reports</h1>
            {isOrgAdmin(user) && <a href="/admin">Settings</a>}
        </ProtectedRoute>
    );
}
```

`user.permissions` and `user.roles` are the session's copy. `isPlatformAdmin(user)` is the matching check for the app.

## Which organization a request is for

A person works in one organization at a time. The server picks it like this:

1. The session's active organization. This is what the switcher in the header sets.
2. If the session has none: the `X-Org-Id` header, then `?organizationId=`, then the subdomain.

Whatever it finds must be on the person's list of active memberships. If it is not, the request has no organization, and
tenant data stays out of reach. If the list cannot be read, the answer is `503 SECURITY_CONTEXT_UNAVAILABLE`.

`appId` always comes from the server's config, never from a header.

To switch from your own code, save the choice and read the session again:

```typescript
import { api } from '@/lib/api';

export async function workIn(organizationId: string, refreshSession: () => Promise<unknown>) {
    await api('/api/users/me', {
        method: 'PATCH',
        body: { activeOrganizationId: organizationId },
    });
    await refreshSession();
}
```

`refreshSession` comes from `useSession()`. The browser's cache is kept per organization, so the old one's rows are gone
after the switch. Platform administrators can also choose **Platform**, which means rows that belong to no organization.

## Row-level security

A policy says which rows a caller can reach. The ORM adds it to every query and checks every write.

> [!WARNING]
>
> Policies guard the CRUD route, `/api/ottaorm/*`, and what goes through `executeSecureCrudRequest`. They do not guard
> models you call yourself. In your own route, put `organizationId` in the query.

On the CRUD route this means:

- Reading lists only rows of the caller's organization. One row of another organization is a 404.
- Creating fills in the organization. A body that names another one is a 403.
- Updating and deleting work only on rows the caller can read.
- A model without a policy is refused for everyone, and so is one whose policy filters on a column it does not have.
- Each refusal by a policy is written to the audit log.

### Choose a policy

Name it in your package's manifest, where the model is listed. See
[step 3 of the SaaS guide](./SOLO_FOUNDER_SAAS_GUIDE.md#3-put-it-in-the-app).

| Policy                             | A caller reaches                                 |
| ---------------------------------- | ------------------------------------------------ |
| `RLSPolicies.TenantScoped()`       | Rows of their organization                       |
| `RLSPolicies.UserScoped()`         | Rows with their own `userId`                     |
| `RLSPolicies.OwnerOnly('ownerId')` | Rows where the named column is their id          |
| `RLSPolicies.Hierarchical()`       | Their own rows in their organization             |
| `RLSPolicies.AppScoped()`          | Every row of this app, whoever they are          |
| `RLSPolicies.PublicReadOnly()`     | Every row, and may change none                   |
| `RLSPolicies.AdminOnly()`          | Everything, if they are a platform administrator |
| `RLSPolicies.PermissionBased([…])` | Everything, if they hold all the permissions     |

`TenantScoped(true)` also accepts a caller without an organization. `AppScoped()` does not ask who is calling, so add a
permission to it when the rows are not for everyone. Any policy takes `readOnly`, `requiredPermissions` and
`requirePlatformAdmin`:

```typescript
import { RLSPolicies } from '@ottabase/ottaorm';

export const invoicePolicy = {
    model: 'invoices',
    policy: {
        ...RLSPolicies.TenantScoped(),
        requiredPermissions: ['invoices:read'],
    },
};
```

Do not use `requiredRoles`. It compares names, and anyone can own an organization.

### Write your own

Return the conditions a row must meet, or `null` to refuse:

```typescript
import type { ModelRLSConfig } from '@ottabase/ottaorm';

export const documentPolicy: ModelRLSConfig = {
    model: 'documents',
    policy: {
        level: 'custom',
        filter: (caller) => {
            if (!caller.organizationId) return null;
            const own = { organizationId: caller.organizationId };
            return { $or: [own, { isPublic: true }] };
        },
    },
    contextFields: ['organizationId'],
};
```

`contextFields` are filled in when a row is created and must match on every write. `enforceOnWrite` does the same for a
column with another name, such as `{ ownerId: 'userId' }`. Without either, a custom policy only checks that an
`organizationId` in the body is one of the caller's.

### Policies that ship

From `packages/ottaorm/src/rls/registry.ts`:

| Models                                                                   | Who reaches the rows                               |
| ------------------------------------------------------------------------ | -------------------------------------------------- |
| `organizations`                                                          | Active members. Platform administrators reach all  |
| `organization_members`                                                   | The organization                                   |
| `user_groups`, `user_group_members`                                      | Members of the group                               |
| `roles`, `permissions`, `user_roles`, `system_config`, `scheduled_tasks` | Platform administrators                            |
| `audit_logs`                                                             | The organization, reading only                     |
| `users`, `accounts`, `todos`, `referral_tracking`                        | The person they belong to                          |
| `verification_tokens`, `authenticators`                                  | Nobody                                             |
| `posts`                                                                  | The organization. An author reaches only their own |
| `post_versions`                                                          | The organization                                   |
| `series`, `categories`, `tags`, `post_tags`, blog themes and plugins     | The app                                            |
| `post_tag_links`, `post_category_links`                                  | Everyone: links between the rows above             |
| `brand_kits`, `layout_templates`, `layout_route_mappings`                | The app                                            |
| `menus`, `menu_items`, `menu_slot_assignments`                           | People with `brand:edit`                           |
| `shortlinks`                                                             | Platform administrators                            |

Packages add policies for their own tables in their manifests. When the blog runs with one blog for each organization
(`features.ottablog.mode: 'org'`), its shared tables become tenant scoped as well.

**Admin**, **Security**, **Row-level security** lists the policies and lets you ask them questions with sample people
and rows.

### What the CRUD route serves

A policy alone does not open a model. `GENERIC_CRUD_ALLOWLIST` in `apps/otta-web/worker/routes/ottaorm-crud.ts` does. As
shipped it holds the blog's models, `media` (reading only), `comments`, `organizations` and `todos`. These have routes
of their own instead:

| Model                  | Use                                                                 |
| ---------------------- | ------------------------------------------------------------------- |
| `users`                | `/api/users/me`, and `/api/admin/users` for platform administrators |
| `organization_members` | `/api/admin/organizations/:id/members`                              |
| `roles`, `user_roles`  | `/api/admin/roles`                                                  |
| `menus`, `menu_items`  | `/api/brand/menus`                                                  |
| `shortlinks`           | `/api/shortlinks`                                                   |
| `scheduled_tasks`      | `/api/admin/cron`                                                   |
| `media`, for writing   | `/api/files`                                                        |

## Members and invitations

In the admin: **Access**, **Organizations**, then the organization. Over the API:

```text
GET    /api/admin/organizations/:id/members
POST   /api/admin/organizations/:id/members/invite
PATCH  /api/admin/organizations/:id/members/:memberId
DELETE /api/admin/organizations/:id/members/:memberId
```

An invitation takes an `email` or a `userId`, and a `role` of `owner`, `admin` or `member`. With an address nobody has
signed up with yet, it waits as `invited` and becomes active when that person first signs in. Somebody with an account
is added at once.

The rules behind it:

- The caller must be an owner or admin on that organization's list. A platform administrator who is not on it is
  refused.
- Only an owner can invite, change or remove an owner.
- The last active owner cannot be removed, demoted or suspended.
- Lowering someone's membership role takes away every role they were granted in that organization.

## Give someone a role

The admin creates roles and shows who holds what, but has no screen for granting a role to a member. Do it in your own
code, for example in a route behind `org:admin`:

```typescript
import { Role, User } from '@ottabase/ottaorm/models';
import { bumpProfileVersion } from '../lib/auth-utils';

export async function grantRole(
    env: CloudflareEnv,
    grant: { userId: string; role: string; organizationId: string; by: string },
) {
    const user = await User.find(grant.userId);
    const role = await Role.findByName(grant.role);
    if (!user || !role) throw new Error('No such person or role');

    const roleId = role.get('id') as string;
    await user.assignRole(roleId, grant.by, grant.organizationId);
    await bumpProfileVersion(env, grant.userId);
}
```

Check two things before you call it: that the person is a member of the organization, and that the role is one an owner
may give. Never let a request choose `'system'` as the organization.

`user.removeRole(roleId, organizationId)` takes it back.

### Make a role

**Admin**, **Access**, **Roles and permissions**. Only platform administrators can, because the list of roles is shared
by every organization. The matrix on the second tab changes several roles at once.

### Add a platform owner

Open `/__bootstrap__/promote-owner` and give `BOOTSTRAP_OWNER_SECRET` with the person's address. They must have signed
up already. This is also the way back in when nobody can.

## After you change someone's access

Two copies have to learn about it. The admin's own routes take care of both. In your code:

- **The session.** It holds the person's roles and permissions for the browser, and for the checks of the CRUD route.
  Call `bumpProfileVersion(env, userId)` from `worker/lib/auth-utils.ts` and it is read again on their next request.
  Without it the old copy lasts until they sign in again.
- **The list of memberships.** It is cached in KV for five minutes. Call
  `invalidateMembershipCache(env.OBCF_KV, userId)` after you add or remove a member.

In the browser, call `refreshSession()` when the person changed their own access.

`@ottabase/rbac` can also cache roles in KV: create it with `initRBACCache` and pass it as `cache` to
`getRequestContext`. The template does not, so its routes always see the current roles. A cache that fails is ignored
and never changes an answer.

## The audit log

**Admin**, **Security**, **Audit log** shows who did what, and when. It fills itself: sign-ins and refused ones,
organizations, members, invitations, roles, API keys, webhooks, alert channels, backups, scheduled tasks, brand kits,
files, CrudHub changes and what agents did. `apps/otta-web/worker/lib/audit-trail.ts` names the requests. A row keeps
the person, the organization, the address, the browser and a few safe fields, never the whole body.

Who sees which rows:

- Owners and admins of an organization see all of its rows.
- Other members see their own.
- Platform administrators also see rows that belong to no organization. They do not see another customer's.

To record an action of your own:

```typescript
import { recordAudit } from '../lib/audit-record';

await recordAudit(env, request, {
    userId,
    organizationId,
    action: 'export',
    resourceType: 'report',
    resourceId: reportId,
});
```

It never fails the request. For a plain route, one line in the table in `audit-trail.ts` does the same.
[`@ottabase/audit`](../packages/audit/README.md) has helpers that store what changed, before and after.

Rows are kept for 90 days. The task **Prune audit logs** deletes older ones every night, and its `olderThanDays` is
under **Admin**, **Infrastructure**, **Scheduled tasks**.

## The screens

| Page                  | Address                                   | For                         |
| --------------------- | ----------------------------------------- | --------------------------- |
| Users                 | `/admin/access/users`                     | Platform administrators     |
| One person's access   | `/admin/access/users/:id/rbac`            | Platform administrators     |
| Organizations         | `/admin/access/organizations`             | Organization administrators |
| Members               | `/admin/access/organizations/:id/members` | Organization administrators |
| Roles and permissions | `/admin/access/rbac`                      | Platform administrators     |
| Audit log             | `/admin/security/audit`                   | Organization administrators |
| Row-level security    | `/admin/security/rls`                     | Platform administrators     |

Platform administrators can open all of them. To build screens of your own, use the hooks in
`apps/otta-web/src/hooks/useRBAC.ts`:

```tsx
import { useInviteMember, useOrganizationMembers } from '@/hooks/useRBAC';
import { Button } from '@ottabase/ui';

export function Team({ organizationId }: { organizationId: string }) {
    const { data } = useOrganizationMembers(organizationId);
    const invite = useInviteMember();
    const email = 'ada@example.com';

    return (
        <Button loading={invite.isPending} onClick={() => invite.mutate({ organizationId, email, role: 'member' })}>
            Invite {email} ({data?.pagination.total ?? 0} members)
        </Button>
    );
}
```

The same file has hooks for organizations, roles, permissions and audit rows. They refresh what they changed.

## If your app has no customers to keep apart

You can ignore organizations, but they stay: every account still gets one. Choose policies that fit. Use `UserScoped()`
for what belongs to a person and `AppScoped()` with `requiredPermissions` for what everyone shares. With
`TenantScoped()` two people would not see each other's rows, because each works in an organization of their own.

For an app that only its owner runs, two environment variables go further. `MULTI_TENANT_ENABLED=false` gives the first
owner no organization. `ALLOW_NULL_TENANT=true` lets people with a role in `system`, and no organization, work there.

## Two apps on one database

You can bind the same database to a second app. Each app has an `appId` in `ottabase.config.ts`, and it divides only
some of the rows:

- **Kept apart:** brand kits, layouts, menus, short links, uploaded files, scheduled tasks, and the blog's categories,
  tags and series. Their policies or queries compare the `appId`.
- **Shared:** people, organizations, memberships and roles. Somebody who signs up in one app has the same account and
  the same rights in the other.

Your own tables are shared too, until you give them an `appId` column and use `AppScoped()`, or add `appId` to
`contextFields`. For two unrelated products, use two databases.

## Before you go live

- [ ] Two accounts in two organizations cannot read, change or guess each other's rows
- [ ] Every route of your own puts `organizationId` in its queries, and takes it from the caller's context
- [ ] Every new model has a policy, and `AppScoped()` ones have a permission where they need it
- [ ] Nobody holds `platform_owner` who does not need it
- [ ] The people who run an organization can open what they should, and get a 403 for the rest

## Reference

- [`@ottabase/rbac`](../packages/rbac/README.md): the guards, the context and the cache
- [`@ottabase/ottaorm`](../packages/ottaorm/README.md): models and the policy engine
- [`@ottabase/auth`](../packages/auth/README.md): sessions, sign-in methods and two-factor
- `AGENTS.MD`, "Security Context: what may be trusted": the rules in short
