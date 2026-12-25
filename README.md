# Ottabase

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![CI](https://github.com/ottabase/ottabase/actions/workflows/ci.yml/badge.svg)](https://github.com/ottabase/ottabase/actions/workflows/ci.yml)

Ottabase is a codebase you copy to build a SaaS, an app or a content site on Cloudflare. Sign-in, organizations, roles,
a database layer, an admin and a blog already work together.

It is a TypeScript monorepo: one app to start from and more than 60 packages it is made of. It is for one person or a
small team who would rather write the product than the parts every product needs first.

[Start in four commands](#start), or look around a running copy at [demo.ottabase.com](https://demo.ottabase.com).

## What you get

- **Accounts.** Passwords, passkeys, OAuth, magic links and two-factor sign-in, with sessions you can end from the
  server.
- **Customers kept apart.** Every account belongs to an organization. The CRUD API adds the organization to each read
  and write, and a request without a known one gets nothing. In your own routes you add it.
- **Roles.** Permissions such as `posts:publish`, bundled into roles and granted per organization.
- **Data.** One class describes a table, its rules, its form fields and what you do to a record. The CRUD API, the
  browser hooks and the admin table come from that class.
- **Files.** Uploads to R2 with separate buckets for public files, private files and backups.
- **Work in the background.** Queues, scheduled tasks and events that packages use without knowing each other.
- **Content.** A blog with a block editor, a changelog, comments, a media library and landing pages.
- **A look you can change while it runs.** Brand kits hold colours, type and layout in the database, for the whole app
  or for one route.
- **An admin.** Users, roles, migrations, queues, mail, the audit log and more, in one place.
- **A way in for AI agents.** The app's records as MCP tools, behind the same permissions as its pages.

## Who it is for

Ottabase fits when:

- you are starting a product and are happy to run it on Cloudflare
- you want the source of everything in your own repository, and will change it
- you know TypeScript and React, or work with an agent that does

Look elsewhere when:

- **You need another host.** The app calls Workers, D1, KV, R2, Queues and Durable Objects directly. There is no adapter
  for a Node server.
- **You need Postgres or MySQL.** Models run on D1, which is SQLite. Cloudflare limits one D1 database to
  [10 GB on Workers Paid and 500 MB on Free](https://developers.cloudflare.com/d1/platform/limits/).
- **You want a library to add to an existing app.** The packages are not on npm. They live in this repository and expect
  each other.
- **You want a hosted backend.** Nobody runs this for you. You deploy it to your own Cloudflare account and pay
  Cloudflare for what you use.
- **You do not use React.** The app, the admin and the interface packages are React 19.

## Start

You need [Node.js](https://nodejs.org) 24 or later, [pnpm](https://pnpm.io) 10.27 or later and Git. You do not need a
Cloudflare account until you deploy.

```bash
git clone https://github.com/ottabase/ottabase.git && cd ottabase
pnpm install && pnpm build:pkg
pnpm env:secrets
pnpm dev
```

The app opens in your browser at `http://127.0.0.1:3003` and takes you to a setup page. It asks for the
`BOOTSTRAP_OWNER_SECRET` that `pnpm env:secrets` printed and wrote to `apps/otta-web/.env.local`, creates the tables and
makes your owner account.

[The quickstart](./QUICKSTART.md) explains each step and what to do when one fails.

## What you write

Most features start as a model. This is a whole one:

```typescript
// apps/otta-web/ottabase/models/Note.ts
import { BaseModel } from '@ottabase/ottaorm';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const notesTable = sqliteTable('notes', {
    id: text('id')
        .primaryKey()
        .$defaultFn(() => crypto.randomUUID()),
    organizationId: text('organization_id').notNull(),
    title: text('title').notNull(),
    pinned: integer('pinned', { mode: 'boolean' }).default(false).notNull(),
});

export class Note extends BaseModel {
    static entity = 'notes';
    static table = notesTable;
    static casts = { pinned: 'boolean' as const };

    async pin() {
        this.set('pinned', true);
        return this.save();
    }
}
```

List the table, the model and a tenant policy in your app's package, and allow the name on the CRUD route. Then
`/api/ottaorm/notes` serves it, and one line gives the browser its hooks:

```typescript
import { createModelHooks } from '@ottabase/ottaorm/client';

export const noteHooks = createModelHooks({ entityName: 'notes' });
// noteHooks.useList(), useDetail(), useCreate(), useUpdate(), useDelete()
```

[A SaaS on your own](./docs/SOLO_FOUNDER_SAAS_GUIDE.md) builds one feature this way from the table to the page. The
[OttaORM README](./packages/ottaorm/README.md) is the reference.

## The code is yours

You copy this repository and own what you copy. That has a price as well as a use:

- **Updates are yours to take.** The `ottabase-update` agent skill applies what changed here to your copy and keeps what
  you changed. Never `git merge` this repository into yours.
  [Build your app on Ottabase](./docs/BUILDING_ON_OTTABASE.md) explains the model.
- **Your data is yours to look after.** Back up before a schema change, and read what an update does to the tables.
- **The infrastructure is yours.** Your Cloudflare account, your keys, your bill.

## What is in the repository

```text
apps/
  otta-web/        the app to start from: React, the Worker, the admin
  otta-landing/    a Next.js public site, edited in otta-web's admin
  otta-worker/     one Worker: server-rendered pages and an API
  otta-cache/      optional: your own Turborepo build cache on R2
  otta-docs-mcp/   these docs as an MCP server; not part of your app
packages/          everything the apps are made of
docs/              the guides
.claude/skills/    how an AI agent should work in this codebase
```

A package joins an app through one list, `ottabase/packages.ts`. Its manifest there brings its tables, routes, scheduled
tasks, jobs and permissions along. `pnpm otta add` and `pnpm otta strip` put a package in and take it out.

## The packages

Each name links to its README. The app at `/docs` shows the same pages.

### Interface

- [`ui`](./packages/ui/README.md): the kit: components, tokens and hooks, on Radix
- [`ui-tailwind`](./packages/ui-tailwind/README.md): the Tailwind 4 theme, every token as a class
- [`ui-datatable`](./packages/ui-datatable/README.md): tables that sort, filter and page on the server
- [`forms`](./packages/forms/README.md): create, edit and list screens made from a model
- [`charts`](./packages/charts/README.md): SVG charts with no other dependency
- [`ottaselect`](./packages/ottaselect/README.md): select one or many, search, create
- [`ottadate`](./packages/ottadate/README.md): date, range and time pickers that store UTC
- [`ottamenu`](./packages/ottamenu/README.md): navigation, drawn six ways from one tree
- [`ottalayout`](./packages/ottalayout/README.md): page frames, and which address gets which
- [`spotlight`](./packages/spotlight/README.md): the command palette
- [`ui-code-highlight`](./packages/ui-code-highlight/README.md): code blocks
- [`ui-cropper`](./packages/ui-cropper/README.md): an image cropper
- [`ui-mantine`](./packages/ui-mantine/README.md): an optional adapter for Mantine

### Brand

- [`brand-engine`](./packages/brand-engine/README.md): design tokens, brand kits and the CSS they become
- [`brand-engine-react`](./packages/brand-engine-react/README.md): the React provider and hooks for it
- [`og`](./packages/og/README.md): the picture a shared link shows
- [`i18n`](./packages/i18n/README.md): translations, with English, Spanish, French and German files

### Content

- [`ottablog`](./packages/ottablog/README.md): articles, short posts, photo journals, changelogs and docs
- [`ottaeditor`](./packages/ottaeditor/README.md): the block editor, on Editor.js
- [`ottarenderer`](./packages/ottarenderer/README.md): what the editor wrote, as a page
- [`ottalanding`](./packages/ottalanding/README.md): landing pages kept in the database, in three themes
- [`comments`](./packages/comments/README.md): threads, reactions and moderation
- [`medialibrary`](./packages/medialibrary/README.md): browse, pick and show uploads
- [`ottaupload`](./packages/ottaupload/README.md): the file service and the upload field
- [`legal`](./packages/legal/README.md): terms, privacy and cookie pages from one config
- [`docs`](./packages/docs/README.md): the viewer these pages are shown in

### Data

- [`ottaorm`](./packages/ottaorm/README.md): models, relations, row-level security and migrations
- [`db`](./packages/db/README.md): the Drizzle driver for D1
- [`state`](./packages/state/README.md): shared state in the browser, on Jotai
- [`audit`](./packages/audit/README.md): who did what, with what changed
- [`vault`](./packages/vault/README.md): backups to R2, restore, and one customer's data as an export

### People and access

- [`auth`](./packages/auth/README.md): sign-in and sessions, on Web Crypto with no auth service
- [`rbac`](./packages/rbac/README.md): roles, permissions and the request's verified context
- [`apikeys`](./packages/apikeys/README.md): API keys for your customers
- [`referrals`](./packages/referrals/README.md): referral links and who they brought

### Plans

- [`flags`](./packages/flags/README.md): what each plan includes and how much of it
- [`meter`](./packages/meter/README.md): usage credits that two requests cannot spend twice
- [`premium`](./packages/premium/README.md): sell an add-on, or install one

### Messages

- [`email`](./packages/email/README.md): mail through Cloudflare, Resend, Amazon SES or SMTP
- [`postmaster`](./packages/postmaster/README.md): inbound mail, bounces and one-click unsubscribe
- [`notifications`](./packages/notifications/README.md): messages to your users, by mail or live
- [`alerts`](./packages/alerts/README.md): messages to you when something breaks
- [`webhooks`](./packages/webhooks/README.md): signed webhooks your customers can subscribe to

### AI and agents

- [`ottaai`](./packages/ottaai/README.md): model calls on your key or your customer's
- [`mcp`](./packages/mcp/README.md): the app's records as tools for an agent
- [`oauth-server`](./packages/oauth-server/README.md): lets an agent connect without a pasted key
- [`discover`](./packages/discover/README.md): `robots.txt`, sitemap and product facts that machines read
- [`context`](./packages/context/README.md): one file that says what a product is

### Cloudflare

- [`cf`](./packages/cf/README.md): typed clients for D1, KV, R2, Queues, Workers AI and the rest
- [`ottarouter`](./packages/ottarouter/README.md): the Worker's router
- [`queue`](./packages/queue/README.md): background jobs with retries and priorities
- [`cron`](./packages/cron/README.md): scheduled tasks, in code or from the admin
- [`analytics`](./packages/analytics/README.md): events and queries on Analytics Engine
- [`cf-realtime`](./packages/cf-realtime/README.md): channels over WebSockets
- [`cf-pdf`](./packages/cf-pdf/README.md): HTML to PDF
- [`screenshot`](./packages/screenshot/README.md): pictures of pages, from a script or a route
- [`shortlinks`](./packages/shortlinks/README.md): short addresses that count clicks
- [`fleet`](./packages/fleet/README.md): a report other tools can watch the app through

### Foundations

- [`kernel`](./packages/kernel/README.md): the contract every package follows
- [`api`](./packages/api/README.md): the typed fetch client
- [`events`](./packages/events/README.md): the event bus
- [`config`](./packages/config/README.md): app settings and environment variables
- [`logger`](./packages/logger/README.md): structured logs
- [`utils`](./packages/utils/README.md): time zones, sanitizing, URLs, errors and strings
- [`cli`](./packages/cli/README.md): the `otta` command
- [`scripts`](./packages/scripts/README.md): Cloudflare setup and cleanup scripts
- [`hello-world`](./packages/hello-world/README.md): the smallest package, to copy from

## Commands

`pnpm commands` lists every script in the repository with a line about each. These are the ones you use most:

```bash
pnpm dev                          # start the app
pnpm test --filter=@ottabase/ui   # test one package
pnpm lint
pnpm type-check
pnpm build                        # packages, then the app
```

`pnpm otta` works on one app at a time:

```bash
pnpm otta new web my-app          # a new app with its own database, ports and name
pnpm otta add postmaster my-app   # put a package in
pnpm otta strip demo my-app       # take the demo out
pnpm otta deploy my-app           # Cloudflare resources, build, deploy, secrets
```

`pnpm otta --help` lists the rest, and the [CLI README](./packages/cli/README.md) describes them.

## Free and paid

Everything in this repository is free under the MIT license, including for commercial use. What you need to build and
ship an app belongs here and does not move behind a payment.

Ottabase Pro is a separate, paid set of packages for running a business on the app: billing, a support inbox, email
campaigns, error tracking, a status page and more. It comes as source in a private repository and installs the way any
package does. [ottabase.com/pro](https://ottabase.com/pro) lists what is in it and what it costs.

You can sell your own add-ons the same way: see [Premium packages](./docs/PREMIUM_PACKAGES.md).

## Where to go next

- [Quickstart](./QUICKSTART.md): from a clone to a running app
- [Start a new app](./docs/NEW_APP.md): your own app beside the template
- [The recommended way](./docs/RECOMMENDED_SUPPORTED_POSSIBLE.md): one good path for each job
- [Roles and tenants](./docs/RBAC_MULTI_TENANT_GUIDE.md): who may do what, in which organization
- [Deploy to Workers](./docs/CLOUDFLARE_DEPLOY.md): the first deploy, then every push
- [Architecture](./ARCHITECTURE.md): how the layers fit
- [Changelog](./CHANGELOG.md): what changed

Working with an AI agent: it should read [`AGENTS.MD`](./AGENTS.MD) first. [`llms.txt`](./llms.txt) is an index of these
docs, the [agent skills](./.claude/skills/README.md) are task by task instructions, and `https://mcp.ottabase.com/mcp`
serves the docs as an MCP server.

## Help and contributing

- Questions: [GitHub Discussions](https://github.com/ottabase/ottabase/discussions)
- Bugs: [GitHub Issues](https://github.com/ottabase/ottabase/issues)
- Security: report privately, as [SECURITY.md](./.github/SECURITY.md) says
- Changes: [CONTRIBUTING.md](./.github/CONTRIBUTING.md) and the [code of conduct](./.github/CODE_OF_CONDUCT.md)

[MIT License](./LICENSE).
