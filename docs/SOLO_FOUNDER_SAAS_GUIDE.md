# A SaaS on your own

How to build your first feature on Ottabase, from the table to the page, with each customer's data kept apart. Read it
after the [quickstart](../QUICKSTART.md), when the app runs and you want to put your product in it.

The example is a list of projects. Every organization has its own, members see them, and only people with the right
permission may archive one. You write six small files and add a few lines to four that exist.

## What is there already

Do not build these. They work in the template:

- **Accounts.** Sign-up, sign-in with a password, passkeys, OAuth or a mail link, two-factor, sessions.
- **Organizations.** Every new account gets one of its own and becomes its owner. People can belong to several and
  switch in the header.
- **Members and invitations.** Under **Admin**, **Access**, **Organizations**.
- **Roles.** `owner`, `admin`, `editor`, `author`, `viewer` and `member`, and any you add.
- **An audit log.** Sign-ins, invitations, role changes and more, without code from you.

Three words come up everywhere:

| Term         | What it is                                         | Where it comes from                                   |
| ------------ | -------------------------------------------------- | ----------------------------------------------------- |
| Organization | One of your customers. Rows carry `organizationId` | The session, checked against the person's memberships |
| User         | One person, with one login for every organization  | The session                                           |
| App          | One deployment. Rows may carry `appId`             | The app's config, never the request                   |

[Roles and tenants](./RBAC_MULTI_TENANT_GUIDE.md) explains how these are checked.

## 1. Describe the table

The table is a file of its own, so that the browser can use its types without loading the model:

```typescript
// apps/otta-web/ottabase/models/Project.schema.ts
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const projectsTable = sqliteTable('projects', {
    id: text('id')
        .primaryKey()
        .$defaultFn(() => crypto.randomUUID()),
    organizationId: text('organization_id').notNull(),
    name: text('name').notNull(),
    status: text('status').default('active').notNull(),
    createdAt: integer('created_at')
        .$defaultFn(() => Date.now())
        .notNull(),
});

export type ProjectType = typeof projectsTable.$inferSelect;
```

The `organizationId` column is what keeps customers apart. Give it to every table that holds customer data.

## 2. Write the model

What you can do to a project belongs on its class, not in a route:

```typescript
// apps/otta-web/ottabase/models/Project.ts
import { BaseModel, type ModelFields } from '@ottabase/ottaorm';
import { projectsTable } from './Project.schema';

export { projectsTable, type ProjectType } from './Project.schema';

export class Project extends BaseModel {
    static entity = 'projects';
    static table = projectsTable;
    static admin = { enabled: true, scope: 'org' as const };

    protected static fields: ModelFields = {
        name: {
            type: 'string',
            editable: true,
            searchable: true,
            uiConfig: { label: 'Name' },
            formConfig: { visible: true, fieldType: 'input' },
            tableConfig: { visible: true },
            validation: { rules: 'required' },
        },
        status: {
            type: 'string',
            uiConfig: { label: 'Status' },
            tableConfig: { visible: true },
        },
    };

    async archive() {
        this.set('status', 'archived');
        return this.save();
    }
}
```

`fields` drives validation, search and generated forms. `admin` puts projects in **Admin**, **Infrastructure**,
**CrudHub**, where the owners of an organization can browse their own rows. Leave it out and the model stays off that
page.

## 3. Put it in the app

Your app's own tables, models and routes are one package, `ottabase/packages/app.ts`. Add these entries beside the ones
that are there:

```typescript
// apps/otta-web/ottabase/packages/app.ts
export const appPackage = definePackage<CloudflareEnv>({
    key: 'app',
    name: APP_NAME,
    version: '1.0.0',
    tables: { todosTable, projectsTable },
    models: [Todo, Project],
    policies: [{ model: 'projects', policy: RLSPolicies.TenantScoped() }],
    // the routes, cron and queue entries stay as they are
});
```

`Project` and `projectsTable` come from `../models/Project`, and `RLSPolicies` from `@ottabase/ottaorm`.
`TenantScoped()` adds the caller's organization to every read and write. A model without a policy is refused for
everyone.

Two more lines, in files that already exist:

- In `ottabase/db/schema.ts`, `export { projectsTable } from '../models/Project';` lets drizzle-kit see the table.
- In `worker/routes/ottaorm-crud.ts`, add `'projects'` to `GENERIC_CRUD_ALLOWLIST`. The CRUD route serves no model that
  is not on this list.

Then create the table:

```bash
curl -X POST http://localhost:3004/api/ottaorm/init
```

`/api/ottaorm/projects` now lists, creates, reads, updates and deletes. The organization is filled in from the session.
A request that names someone else's is refused.

## 4. Show it on a page

Generate the hooks once:

```typescript
// apps/otta-web/src/hooks/useProjects.ts
import { createModelHooks } from '@ottabase/ottaorm/client';
import type { ProjectType } from '../../ottabase/models/Project.schema';

export const { useList: useProjects, useCreate: useCreateProject } = createModelHooks<ProjectType>({
    entityName: 'projects',
});
```

Then the page. It shows its loading, failed and empty states, as every page should:

```tsx
// apps/otta-web/src/pages/projects/ProjectsPage.tsx
import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { useCreateProject, useProjects } from '@/hooks/useProjects';
import { Button, Input, PageHeader, SkeletonRows, toast } from '@ottabase/ui';
import { useState, type FormEvent } from 'react';

export function ProjectsPage() {
    const [name, setName] = useState('');
    const { data: projects = [], isLoading, error, refetch } = useProjects();
    const create = useCreateProject();

    const submit = (event: FormEvent) => {
        event.preventDefault();
        create.mutate(
            { name },
            {
                onSuccess: () => setName(''),
                onError: (failure) =>
                    toast.error('The project was not created', {
                        description: failure.message,
                    }),
            },
        );
    };

    if (isLoading) return <SkeletonRows label="Loading projects" />;
    if (error) return <ApiErrorDisplay error={error} onRetry={() => void refetch()} />;

    return (
        <div className="flex flex-col gap-8">
            <PageHeader title="Projects" description="What your team works on" />
            <form onSubmit={submit} className="flex gap-2">
                <Input aria-label="Project name" value={name} onChange={(event) => setName(event.target.value)} />
                <Button type="submit" loading={create.isPending}>
                    Create project
                </Button>
            </form>
            {projects.length === 0 ? (
                <p>No projects yet. Name your first one above.</p>
            ) : (
                <ul>
                    {projects.map((project) => (
                        <li key={project.id}>{project.name}</li>
                    ))}
                </ul>
            )}
        </div>
    );
}
```

List the page in the app's entry in `src/ottabase/config/packages.ts`. The router mounts it for signed-in people, and
`menu` links it from the account menu:

```typescript
// apps/otta-web/src/ottabase/config/packages.ts
export const CLIENT_PACKAGES = [
    definePackageClient({
        key: 'app',
        routes: [
            {
                path: '/projects',
                load: () => import('@/pages/projects/ProjectsPage'),
                exportName: 'ProjectsPage',
                menu: { title: 'Projects', icon: FolderKanban },
            },
        ],
    }),
    // the other packages stay as they are
];
```

`FolderKanban` is an icon from `lucide-react`. To link it from the header, make a menu under **Admin**, **Appearance**,
**Menus** and give it the `header-nav` slot.

You do not have to write a page for staff. `ModelCrud` from `@ottabase/forms/react` draws a list, a form and a detail
view from the model's fields, and CrudHub already shows them.

## 5. Add an action with its own permission

The CRUD route lets any member of the organization create, change and delete projects. To ask for one permission on all
of it, add `requiredPermissions` to the policy. When a single action needs a permission, or is more than a change of
fields, give it a route of its own.

Declare the route once. The Worker and the browser both use this file, so the path, the input and the answer cannot
drift apart:

```typescript
// apps/otta-web/ottabase/endpoints/projects.ts
import { defineEndpoint, returns } from '@ottabase/utils/endpoint';

export const archiveProject = defineEndpoint({
    method: 'POST',
    path: '/api/projects/:id/archive',
    output: returns<{ archived: true }>(),
});
```

Then serve it. The guard runs first and decides who may go on:

```typescript
// apps/otta-web/worker/routes/projects.ts
import { hasPermission } from '@ottabase/rbac/admin-guard';
import { getRequestContext } from '@ottabase/rbac/request-context';
import { endpointHandler } from '@ottabase/utils/endpoint';
import { errorResponse } from '@ottabase/utils/http-errors';
import { getOttabaseConfig } from '../../ottabase/config.loader';
import { archiveProject } from '../../ottabase/endpoints/projects';
import { Project } from '../../ottabase/models/Project';
import type { WorkerCtx } from '../lib/api-context';
import { recordAudit } from '../lib/audit-record';
import { getAuthOptions } from '../lib/auth-utils';

async function requireProjectEditor(c: WorkerCtx) {
    const { appId } = getOttabaseConfig(c.env);
    const caller = await getRequestContext(c.req, c.env, { getAuthOptions, appId });
    if (!caller.sessionUser) return errorResponse('Unauthorized', 401);
    if (!caller.organizationId || !hasPermission(caller, 'projects:update')) {
        return errorResponse('Forbidden', 403);
    }
    return {
        userId: caller.sessionUser.id,
        organizationId: caller.organizationId,
    };
}

export const projectArchive = endpointHandler(
    archiveProject,
    async (c: WorkerCtx, { params, auth }) => {
        const project = await Project.first({
            id: params.id,
            organizationId: auth.organizationId,
        });
        if (!project) return errorResponse('Not found', 404);

        await project.archive();
        await recordAudit(c.env, c.req, {
            userId: auth.userId,
            organizationId: auth.organizationId,
            action: 'archive',
            resourceType: 'project',
            resourceId: params.id,
        });
        return { archived: true as const };
    },
    { guard: requireProjectEditor },
);
```

> [!WARNING]
>
> Row-level security covers the CRUD route, not the models you call in your own code. In a route like this one, put
> `organizationId` in every query yourself, and take it from the context, never from a header, the address or the body.

Mount it in the app package, beside the routes that are there:

```typescript
// one more entry in the `routes` of apps/otta-web/ottabase/packages/app.ts
const projectRoutes = {
    basePath: '/api/projects',
    build: () => new Router<CloudflareEnv>().post('/:id/archive', projectArchive),
};
```

And call it from the page:

```typescript
import { useEndpointMutation } from '@ottabase/ottaorm/client';
import { archiveProject } from '../../../ottabase/endpoints/projects';

const archive = useEndpointMutation(archiveProject, {
    invalidateEntities: ['projects'],
});

// archive.mutate({ params: { id: project.id } });
```

Of the built-in roles, `owner`, `admin` and `editor` can archive a project, because they hold `*:update`. `member` and
`viewer` hold only `*:read`. The person who signed up owns their organization, so it works for them at once.

People they invite hold no role yet. An invitation puts someone on the team; it does not say what they may do.
[Give someone a role](./RBAC_MULTI_TENANT_GUIDE.md#give-someone-a-role) has the few lines that grant one.

## 6. Limit it by plan

`ottabase/packages/flags.ts` says what each plan includes. The template ships with a `free` plan of three projects and a
`pro` plan without a limit, as an example. Ask it before you create a project in a route of your own:

```typescript
import { flags } from '../../ottabase/packages/flags';

const subject = { userId, organizationId, appId };
const used = await Project.count({ organizationId });
const refused = await flags.requireLimit(env, subject, 'projects', used);
if (refused) return refused; // 402 UPGRADE_REQUIRED
```

The CRUD route does not ask about plans. If the limit matters, take creation off it: serve your own endpoint, and refuse
`POST` for `projects` in `worker/routes/ottaorm-crud.ts`.

For things you count down, such as AI calls or exports, use credits: [`@ottabase/meter`](../packages/meter/README.md).

Taking the money is not in this repository. Connect a payment provider and return the customer's plan from `resolvePlan`
in `flags.ts`, or use PayPort from [Ottabase Pro](https://ottabase.com/pro).

## 7. Test it and ship it

Three tests are worth writing for every feature like this: a member of another organization cannot see the row, someone
without the permission is refused, and the model method does what it says. [Testing](./TESTING.md) shows how to run a
route without a browser.

```bash
pnpm otta type-check otta-web
pnpm otta lint otta-web
pnpm otta test otta-web
```

[Deploy to Workers](./CLOUDFLARE_DEPLOY.md) puts it online. Before you let customers in, check these:

- [ ] `AUTH_SECRET`, `AUTH_URL`, `MIGRATION_SECRET` and `BOOTSTRAP_OWNER_SECRET` are set, and setup is finished
- [ ] New tables were created in production with `POST /api/ottaorm/init`
- [ ] Two accounts in two organizations cannot see each other's data
- [ ] A mail provider is connected, or nobody can reset a password
- [ ] A backup ran: **Admin**, **Infrastructure**, **Vault**
- [ ] Alerts reach you: **Admin**, **Observe**, **Alerts**
- [ ] The legal pages say what is true: `ottabase/legal.config.ts`

**Admin**, **Observe**, **System readiness** lists the settings and bindings that are still missing.

## When something is refused

| What you get                                  | Why                                                                          |
| --------------------------------------------- | ---------------------------------------------------------------------------- |
| `403 CRUD_NOT_ALLOWED`                        | The model is not in `GENERIC_CRUD_ALLOWLIST`                                 |
| `403 FORBIDDEN` from the CRUD route           | The model has no policy, or the person has no active organization            |
| `404` for a row you can see in the database   | The row belongs to another organization                                      |
| `organizationId is required` from a role call | Role checks need an organization. Pass `'system'` for platform roles         |
| A new role has no effect on the page          | The browser's copy of the session is old. Reload, or call `refreshSession()` |
| `503 SECURITY_CONTEXT_UNAVAILABLE`            | The person's memberships could not be read, so nothing is allowed            |

## Next

- [Roles and tenants](./RBAC_MULTI_TENANT_GUIDE.md): custom roles, invitations, switching organization
- [The recommended way](./RECOMMENDED_SUPPORTED_POSSIBLE.md): jobs, files, mail and the rest
- [OttaORM README](../packages/ottaorm/README.md): relations, casts, scopes and migrations
- `apps/otta-web/ottabase/models/Todo.ts`: a finished model to read
