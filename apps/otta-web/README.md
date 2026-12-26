# The web app

This is the full Ottabase app: a site, accounts, a blog and an admin, in one Cloudflare Worker. `otta new web` makes
your own app from it, so this page is also the map of the app you get.

New here? Start with the [quickstart](../../QUICKSTART.md). For what each feature does, open its
[package](../../README.md#the-packages).

## Run it

From the repository's root:

```bash
pnpm dev
```

The site is at `http://localhost:3003`, and the API behind it at `http://localhost:3004`. Use the first one. The first
time, a wizard at `/__bootstrap__` creates the tables and you as the owner.

| Command                                     | What it does                                            |
| ------------------------------------------- | ------------------------------------------------------- |
| `pnpm dev:fe`, `pnpm dev:be`                | Starts only the site, or only the API                   |
| `pnpm otta start otta-web --env production` | Builds the app and runs it as deployed, on your machine |
| `pnpm test:otta-web`                        | Runs its tests                                          |
| `pnpm otta deploy otta-web`                 | Deploys it                                              |

From this folder, `pnpm type-check` checks the browser, the Worker and the tools apart from each other.
`pnpm cf-typegen` writes `cloudflare-env.d.ts` after a change to `wrangler.jsonc` or `.env.example`.

## Where things are

```text
apps/otta-web/
├── cloudflare-worker.ts      the Worker: every request starts here
├── wrangler.jsonc            what the Worker can reach at Cloudflare
├── ottabase/                 your app, on the server
│   ├── ottabase.config.ts    name, features, settings
│   ├── packages.ts           the installed packages
│   ├── packages/             your options for each of them
│   ├── packages/app.ts       your own tables, routes and jobs
│   ├── models/               your models
│   ├── db/schema.ts          every table, for drizzle-kit
│   └── migrations/           changes the models cannot describe
├── worker/                   the framework's routes and helpers
└── src/                      the app in the browser
    ├── router.tsx            the pages
    ├── pages/                what they show
    ├── components/           what they share
    ├── ottabase/config/      menus, languages, notices, package pages
    └── styles/globals.css    Tailwind
```

Put what is yours into `ottabase/` and `src/pages`. You can change the rest, but updates are easier when you do not:
[Build your app on Ottabase](../../docs/BUILDING_ON_OTTABASE.md) explains why.

## Change the basics

| To change                       | Edit                                                                        |
| ------------------------------- | --------------------------------------------------------------------------- |
| The name, the features          | `ottabase/ottabase.config.ts`                                               |
| A secret, or a key              | `.env.local`. `.env.example` lists them all                                 |
| Which packages are installed    | `ottabase/packages.ts` and `src/ottabase/config/packages.ts`, or `otta add` |
| Colours, fonts, the header logo | A brand kit, under **Admin**, **Appearance**                                |
| The home page                   | `src/pages/home`                                                            |
| The languages                   | `src/ottabase/config/i18n.config.ts`                                        |

An environment variable wins over the config file, but only in the Worker. The browser uses the values from the build,
so change what a page shows in the file. `ottabase/config.loader.ts` puts the two together: leave it alone.

### Your own mark

Three files hold the drawing: `public/favicon.svg` for the browser's tab, `src/components/AppMark.tsx` for the header
and the sign-in pages, and `--first-mark` in `index.html` for the moment before the app starts. A logo in a brand kit
replaces the one in the header. In an app made with `otta new`, the loading screen starts as a plain spinner and the
mark as the first letter of its name.

### Take out the demo

```bash
pnpm otta strip demo --dry-run
pnpm otta strip demo
```

This removes the demo pages, the docs, the home page and the sample data, and leaves a plain start page. It works for a
package too: `pnpm otta strip ottablog`.

`ottabase/footprints.json` lists the files that belong to each of them. In files that several share, comments mark the
lines, such as `// otta:only ottablog`. Mark your line when you add one for a package. The
[CLI's README](../../packages/cli/README.md#mark-what-belongs-to-a-package) has the rules.

An app from `otta new web --minimal` starts without the demo.

## Pages

- **Public:** `/`, `/blog`, `/changelog`, `/legal`, and in this template `/demo` and `/docs`
- **Signing in:** `/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email`
- **Your account:** `/profile`, `/security`, `/sessions`, `/referrals`
- **Writing:** `/studio`
- **Running the app:** `/admin`. What someone sees there depends on
  [their role](../../docs/RBAC_MULTI_TENANT_GUIDE.md#the-screens)

`/admin/crudhub` has a list and a form for every model that declares `static admin`.

`/admin` opens with what needs attention. For platform administrators, **System readiness** names each missing setting
with the package that wants it, and the build that is running. Settings come from the `env` list in each package's
manifest, so add yours there.

## Talk to the API

Use the client in `src/lib/api.ts`, through the hooks. It adds the organization, turns an object into JSON, and sends
people to the sign-in page when their session has ended:

```typescript
import { api } from '@/lib/api';

await api('/api/email/test', {
    method: 'POST',
    body: { recipients: ['ada@example.com'], provider: 'auto' },
});
```

The routes are in `worker/routes/router.ts`, and those of packages in their manifests. Yours go into
`ottabase/packages/app.ts`. [A SaaS on your own](../../docs/SOLO_FOUNDER_SAAS_GUIDE.md) builds one.

Set `VITE_QUERY_DEVTOOLS=1` in `.env.local` to see what the page has loaded.

### After someone changes their account

The browser keeps a copy of the session. After a route changes the signed-in person's name, organization or roles, call
`refreshSession()` from `useSession()`. Pages do not read the session on their own.

### Answers without a stack trace

An error nobody handled becomes a 500 with a code and a request id. The log has a line with the same id, without
secrets. A `503 SECURITY_CONTEXT_UNAVAILABLE` means the app could not check who belongs to which organization, and
refused instead of guessing.

## Show a message after a redirect

Put a code in the address, never the text:

```typescript
import { withNotice } from '@ottabase/utils/url';

return Response.redirect(withNotice(`${origin}/login`, 'signed-out'));
```

`src/ottabase/config/notices.ts` says what each code shows. The app shows it once and removes it from the address. A
page that wants to show it in place, as the sign-in page does, calls `useNotice()`. Unknown codes are dropped, so nobody
can put words on your site with a link.

## AI

With a provider set up, the demo at `/demo/cloudflare/ai` uses the same routes your features would:

| Route                   | For                          | Largest request                       |
| ----------------------- | ---------------------------- | ------------------------------------- |
| `POST /api/ai/complete` | Text                         | 512 KB                                |
| `POST /api/ai/vision`   | Text and up to four pictures | About 11 MB, 10 a minute for a person |
| `POST /api/ai/embed`    | Turning text into vectors    | See the package                       |

The browser names a task, never a model. `worker/lib/ai.ts` declares the tasks: what each may read, which model it uses
and how much it may spend. The dials are under `features.ottaai` in the config, and the keys in `.env.example`.

**Admin**, **Infrastructure**, **AI gateway** shows what is set, without the keys.
[`@ottabase/ottaai`](../../packages/ottaai/README.md) explains customers' own keys, limits and billing.

## Mail

Two kinds of mail go out through two settings: single mails, such as sign-in links, and mail to lists.
`resolveAppMailer(env)` in `worker/lib/email-provider.ts` returns the right sender for either. Do not read mail settings
anywhere else. [`@ottabase/email`](../../packages/email/README.md) says how it chooses a provider.

To send later, use the `send-email` job:

```typescript
import { dispatch } from '@ottabase/queue';

await dispatch(env.OBCF_QUEUE, 'send-email', {
    to: 'ada@example.com',
    subject: 'Your export is ready',
    template: 'default',
    body: '<p>Open the app to download it.</p>',
});
```

With `template`, the text goes into your layout. Without it, `body` is sent as it is. Add `stream: 'bulk'` for mail to a
list. A mail that cannot be sent is tried again, then kept under **Admin**, **Infrastructure**, **Queues** with the
reason.

## Scheduled tasks

One trigger wakes the Worker every minute. It looks in the table `scheduled_tasks` for what is due, and gives each task
a queue message of its own. Handlers come from the packages' manifests, and times are UTC.

A task that runs every minute uses about 4,300 queue operations a day. Workers Free includes 10,000. Pause what you do
not need under **Admin**, **Infrastructure**, **Scheduled tasks**. [`@ottabase/cron`](../../packages/cron/README.md) has
the rest.

## Run it as a public demo

```bash
pnpm otta deploy otta-web --env demo
```

This deploys a second Worker with a database, buckets and a queue of its own, and `DEMO_MODE` switched on. Then:

- A strip at the top says that the data is a sandbox, with a link you set in `DEMO_CTA_LABEL` and `DEMO_CTA_URL`
- Mail goes only to people who have an account. The rest is held under **Dev mail**
- New accounts get a welcome mail

Whether or not it is on, demos that cost money, such as screenshots and AI, need an account. Each person has a realtime
room of their own.

Set `DEMO_MODE=true` in `.env.local` to see it on your machine.

## Read more

- [Set up Cloudflare](../../docs/CLOUDFLARE_CONFIGURATION_GUIDE.md) and
  [Deploy to Workers](../../docs/CLOUDFLARE_DEPLOY.md)
- [Roles and tenants](../../docs/RBAC_MULTI_TENANT_GUIDE.md)
- [`@ottabase/auth`](../../packages/auth/README.md): every sign-in route, option and limit, and what happens when KV
  refuses a write
- [`@ottabase/brand-engine`](../../packages/brand-engine/README.md): brand kits and their API
- [Migrations](./ottabase/migrations/README.md)
