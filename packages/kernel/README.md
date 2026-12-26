# @ottabase/kernel

The contract between a package and an app. A package describes everything it adds in one manifest, and the app installs
it with one line. Read this when you write a package, or when you want to know what installing one does.

A paid package uses the same contract and adds licensing with [`@ottabase/premium`](../premium/README.md).

## Install

Apps made from the `web` and `worker` templates have it. A package that exports a manifest lists it as a dependency:

```json
{ "dependencies": { "@ottabase/kernel": "workspace:*" } }
```

## Quick example

A package with a table, a model and an API:

```typescript
// packages/notes/src/manifest.ts
import { definePackage } from '@ottabase/kernel';
import { Router } from '@ottabase/ottarouter';
import { Note, notesTable } from './Note';
import { listNotes } from './routes';

export function createNotesPackage<Env>() {
    return definePackage<Env>({
        key: 'notes',
        name: 'Notes',
        version: '1.0.0',
        tables: { notesTable },
        models: [Note],
        routes: {
            basePath: '/api/notes',
            build: () => new Router<Env>().get('/', listNotes),
        },
    });
}
```

The app lists it:

```typescript
// apps/my-app/ottabase/packages.ts
import { createNotesPackage } from '@ottabase/notes';
import { appPackage } from './packages/app';
import { corePackage } from './packages/core';
import { definePackageList } from './registry';

definePackageList(() => [corePackage, appPackage, createNotesPackage<CloudflareEnv>()]);
```

That is the whole job. The migrations create the table, the ORM knows the model, and the route answers at `/api/notes`.

## Install packages in an app

Five names come back in every manual:

| Name                   | Where                             | What it is                                       |
| ---------------------- | --------------------------------- | ------------------------------------------------ |
| **Manifest**           | In the package                    | What the package adds, made with `definePackage` |
| **Package descriptor** | `ottabase` in the package.json    | What `otta add` needs to know                    |
| **Composition**        | `ottabase/packages/<key>.ts`      | Your app's options for the package               |
| **Package list**       | `ottabase/packages.ts`            | The manifests this app has installed             |
| **Client entry**       | `src/ottabase/config/packages.ts` | The pages the package adds to the browser        |

[`pnpm otta add <package> my-app`](../cli/README.md#add-a-package-to-an-app) writes the last three, adds the dependency
and exports the tables for drizzle-kit. By hand, `ottabase/__tests__/packages-registration.test.ts` fails until all of
them agree.

Then create what the package stores: open Admin > Infrastructure > Migrations and choose **Run the migrations**, or call
the route behind it.

```bash
curl -X POST http://localhost:3004/api/ottaorm/init
```

It creates the tables, adds the scheduled tasks and runs `onInstall` or `onUpgrade`. Outside local development it needs
`MIGRATION_SECRET`; [Deploy to Workers](../../docs/CLOUDFLARE_DEPLOY.md) has the command.

To remove a package, take its line out, or run `otta strip`. Its routes and pages go. Its tables stay.

Code that a manifest imports (a route handler, a library file) reads the registry from `ottabase/registry.ts`, never
from `ottabase/packages.ts`. The list imports the handlers, so the other way round is a cycle.

## Let the app fill in the rest

Some parts belong to the app: handlers that need its session, an extra scheduled task, a different description. Take
them as `PackageExtras` and spread them over your own half.

```typescript
import { definePackage, type PackageExtras } from '@ottabase/kernel';

export function createNotesPackage<Env>(extras: PackageExtras<Env> = {}) {
    return definePackage<Env>({ key: 'notes', name: 'Notes', version: '1.0.0', ...extras });
}
```

`PackageExtras` allows `routes`, `cron`, `queue`, `events`, `nav`, `env`, `health` and `lifecycle`.

## Add pages

A manifest carries server code, so it cannot be imported in the browser. A package that draws pages also has a client
entry:

```typescript
// apps/my-app/src/ottabase/config/packages.ts
import { definePackageClient } from '@ottabase/kernel/client';
import { StickyNote } from 'lucide-react';

export const CLIENT_PACKAGES = [
    definePackageClient({
        key: 'notes',
        adminPages: [
            {
                path: '/admin/content/notes',
                title: 'Notes',
                description: 'What people wrote down',
                icon: StickyNote,
                group: 'content',
                scope: 'org',
                load: () => import('@/pages/admin/content/NotesAdminPage'),
                exportName: 'NotesAdminPage',
            },
        ],
        routes: [
            {
                path: '/notes',
                load: () => import('@/pages/NotesPage'),
                exportName: 'NotesPage',
                menu: { title: 'Notes', icon: StickyNote },
            },
        ],
    }),
];
```

- `adminPages` need a path under `/admin/`. `scope` is `platform` (the default: platform admins only) or `org`.
- `group` is one of `customers`, `observe`, `content`, `growth`, `infrastructure`, `access`, `security` or `appearance`.
  A page in any other group is listed under Infrastructure, with a line in the console.
- `routes` are the other pages. `access` is `protected` (the default: signed in) or `public`. `menu` links the page from
  the account menu. `signIn`, with a `title` and an `icon` too, puts a button on the sign-in page: for a public page
  that is another way in. The button hands over where the person was going as `?callbackUrl=`.

Every admin page also needs an entry in the manifest's `nav`, with the same address.

### Show a message after a redirect

A redirect carries a code, never the text. Declare the codes in the client entry:

```typescript
import { definePackageClient } from '@ottabase/kernel/client';

definePackageClient({ key: 'billing', notices: { 'checkout-complete': { type: 'success', message: 'Paid.' } } });
```

The server adds the code to the address with `withNotice(url, 'billing.checkout-complete')` from `@ottabase/utils/url`,
and the app shows the message. A page that shows its own message sets `inline: true` and calls
`claimNotice((code) => code.startsWith('billing.'))`. Do not read `location.search`: the app takes the code out of the
address before a page that loads late has drawn.

### Say what the audit log records

The app's audit log shows sentences that start with a person. Give each action your package writes two of them: what
they did, and what they could not do. `{thing}` stands for the record's type.

```typescript
definePackageClient({
    key: 'billing',
    audit: { 'billing.refund': ['gave money back', 'could not give money back'] },
});
```

An action without words still shows, read off its name.

## Store files

Declare each kind of file once, then write it through the app's files service
([`@ottabase/ottaupload`](../ottaupload/README.md)), which your package takes as an option.

```typescript
import { definePackage } from '@ottabase/kernel';

definePackage({
    key: 'helpdesk',
    name: 'Helpdesk',
    version: '1.0.0',
    files: [
        {
            purpose: 'ticket-attachment',
            label: 'Ticket attachments',
            audience: 'members',
            types: ['image/*', 'application/pdf', 'text/plain'],
            maxBytes: 10 * 1024 * 1024,
        },
    ],
});
```

| Field      | Meaning                                                                                  |
| ---------- | ---------------------------------------------------------------------------------------- |
| `purpose`  | Part of every key: `<appId>/ticket-attachment/<id>.<ext>`. Unique in the app             |
| `audience` | `public` (anyone), `members` (the organization) or `owner` (who uploaded it, and admins) |
| `types`    | The types found by reading the file. The name and the browser's label never count        |
| `variants` | WebP copies, with the Images binding: `thumb` 160 px, `card` 640 px, `full` 1600 px wide |
| `svg`      | Accepts SVG. Only for files that trusted admins write                                    |
| `server`   | Only your own route may write it; `POST /api/files` refuses                              |

## Say which settings you need

```typescript
import { definePackage } from '@ottabase/kernel';

definePackage<CloudflareEnv>({
    key: 'notes',
    name: 'Notes',
    version: '1.0.0',
    env: {
        required: [{ key: 'OBCF_D1', kind: 'binding', description: 'The D1 database.' }],
        optional: [
            { key: 'NOTES_SECRET', kind: 'secret', description: 'Signs shared links.' },
            { key: 'NOTES_URL', secret: false, description: 'Public address of a shared note.' },
        ],
    },
    health: (env) => ({ name: 'd1', ok: Boolean(env.OBCF_D1) }),
});
```

Admin > Observe > System readiness lists every setting with the package that asked for it, whether it is set, and the
answer of each health check. A value is shown, masked, only when you say `secret: false`. A plain string in the list
means a secret. A D1, KV, R2 or queue binding of the wrong kind counts as not set.

`health` returns one check or a list. A check that throws, or takes longer than three seconds there, counts as failed.

## Run code when it is installed or upgraded

```typescript
import { definePackage } from '@ottabase/kernel';

definePackage({
    key: 'notes',
    name: 'Notes',
    version: '1.1.0',
    lifecycle: {
        onInstall: async ({ env }) => {},
        onUpgrade: async ({ env, previousVersion, version }) => {},
    },
});
```

The first run of the migrations with a new key calls `onInstall`. A changed `version` calls `onUpgrade`. A hook that
throws is logged and not tried again, because the version is recorded either way. Anything that must succeed belongs in
a migration. Without KV the record is lost, so `onInstall` runs each time.

## Hear about errors

`errors: { report(incident) }` receives every error the app could not handle: a request, a scheduled task or a queue
job. [`@ottabase/alerts`](../alerts/README.md) works this way.

When your own code catches such an error, hand it on with `packages.report({ error, env, source })`. Pass `waitUntil` in
a request. In a scheduled task or a queue job there is none, so `await` it, or the report ends with the handler.

## Require two-factor sign-in

`auth.secondFactorRequiredFrom(env, { userId, organizationId, signInMethod })` returns the time, in milliseconds, from
which this person must have two-factor sign-in on, or `null`. The earliest answer of all packages counts. If yours
throws, the sign-in fails.

- It is asked about the organization the person works in, and about any other one a request names. Keep it to one or two
  reads.
- `signInMethod` is `password`, `oauth:google`, `sso:<id>` and so on. It is `null` for an API key or an agent: give your
  strictest answer then.
- After a change for a whole organization, call `bumpOrganizationVersion(organizationId, env)` from
  `@ottabase/auth/backend` once. Every open session asks again on its next request.

## Reference

### Entry points

| Import                    | Holds                                                             |
| ------------------------- | ----------------------------------------------------------------- |
| `@ottabase/kernel`        | `definePackage`, the registry, mounting, health, lifecycle, types |
| `@ottabase/kernel/client` | `definePackageClient` and what the router and the menus read      |

### The manifest

`key`, `name` and `version` are required. A key is lower case letters, digits and hyphens, 2 to 49 characters.

| Field             | What the app does with it                                                             |
| ----------------- | ------------------------------------------------------------------------------------- |
| `tables`          | Creates them. Every name must end in `Table`                                          |
| `migrations`      | Runs them after the tables                                                            |
| `suppressIndexes` | Does not create the indexes named here                                                |
| `renameMap`       | Renames columns and keeps the data ([how](../ottaorm/README.md#rename-a-column))      |
| `models`          | Registers them with [OttaORM](../ottaorm/README.md)                                   |
| `policies`        | Registers these row-level security rules                                              |
| `files`           | Lets the files service store these kinds                                              |
| `routes`          | Mounts what `build(host)` returns. `before` runs first, `when` can hide it            |
| `cron`            | Registers the handlers; `schedule` also adds the task ([cron](../cron/README.md))     |
| `queue`           | Registers the job handlers, lists each job in the admin ([queue](../queue/README.md)) |
| `events`          | Subscribes them on the app's bus ([events](../events/README.md))                      |
| `nav`             | Describes the admin pages                                                             |
| `env`, `health`   | Shows them on the readiness page                                                      |
| `lifecycle`       | Calls `onInstall` and `onUpgrade`                                                     |
| `errors`          | Reports unhandled errors to it                                                        |
| `auth`            | Asks it who needs two-factor sign-in                                                  |
| `premium`         | Set by `definePremiumPackage`: routes and lifecycle wait for the license              |

Names of scheduled handlers, queue jobs and file purposes are shared by the whole app. Put your key in front:
`notes:purge`.

### The registry

otta-web builds it in `ottabase/registry.ts` with `createPackageRegistry({ packages })`. You need these functions when
you put together an app of your own:

| Function                                              | What it does                                               |
| ----------------------------------------------------- | ---------------------------------------------------------- |
| `packages.has(key)`, `.get(key)`, `.keys()`           | What is installed                                          |
| `packages.tables()`, `.models()`, `.cron()` and so on | Everything of one kind, one method for each field          |
| `mountPackages(router, { packages })`                 | Mounts the routes of every free package                    |
| `applyPackageLifecycle({ registry, env, store })`     | Runs the hooks; `createKvInstallStore(kv)` is the store    |
| `runHealth(packages, env)`                            | Required settings and health checks                        |
| `runReadiness(packages, env, { probeTimeoutMs })`     | The readiness page: every setting, every check, the counts |
| `readDeploymentVersion(env.OBCF_VERSION)`             | `{ id, tag, createdAt }` of the running build, or `null`   |

In the browser, `installedPackages`, `packageAdminPages`, `packageRoutes` and `packageNotices` read the client entries.

## Limits

- `definePackage` refuses a bad key, a table name without `Table`, a scheduled handler without a description, and a path
  without a leading slash.
- The app does not start when two packages share a key, a table name, a scheduled handler, a queue job, a file purpose
  or a page address, answer the same request, or give one column two new names. The message names the clash. The
  addresses of admin pages are not compared.
- There is no switch to turn a package off while the app runs. Take its line out and deploy.
- Nothing runs when you take a package out. Only [premium packages](../premium/README.md) have an `onUninstall`, for
  your own code to call.
