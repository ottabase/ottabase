# Set up Cloudflare

What an Ottabase app needs from Cloudflare, and where each name, id and secret goes. Read it when you add a binding,
turn on a feature that needs a key, or set up an environment by hand.

You need none of it to start. Local development runs without a Cloudflare account, and `pnpm otta deploy` creates what a
first deploy needs. To put an app online, go to [Deploy to Workers](./CLOUDFLARE_DEPLOY.md).

## One file describes the app

`apps/otta-web/wrangler.jsonc` lists everything the Worker can reach. Its top level is your own machine. Each block
under `env` is a place you deploy to:

| Block        | For                                           |
| ------------ | --------------------------------------------- |
| Top level    | Local development                             |
| `production` | Your real app                                 |
| `preview`    | Copies made for pull requests                 |
| `staging`    | A second app to try a release on, if you want |
| `demo`       | A public demo, if you want one                |

> [!IMPORTANT]
>
> A block under `env` does not inherit bindings or `vars` from the top level. When you add one, add it to every block
> you deploy.

Never deploy without an environment. The top level says `ENVIRONMENT: development`, which turns several protections off.
`pnpm otta deploy` always names one, `production` unless you say otherwise.

### Ids are placeholders

The file is committed, so it holds no real ids:

```jsonc
"d1_databases": [
    {
        "binding": "OBCF_D1",
        "database_name": "ottabase-db",
        "database_id": "D1_DATABASE_ID",
    },
],
```

- **In an `env` block**, a value in capitals with underscores is a placeholder. `otta deploy` finds the real id and
  writes the finished config to `wrangler.production.jsonc`, which git ignores. It never changes `wrangler.jsonc`.
- **At the top level**, values that start with `YOUR_` stay as they are. Local development does not use them.

From a terminal the ids come from your Cloudflare account. In CI you give each placeholder a value of the same name:
[Values, placeholders and secrets](../.github/DEPLOYMENT.md#values-placeholders-and-secrets).

Two apps with the same placeholder name share the resource. `otta new` gives a new app names of its own.

## The bindings

All of them start with `OBCF_`, so they cannot collide with a binding another library expects.

| Binding               | What it is       | What the app keeps there                                 |
| --------------------- | ---------------- | -------------------------------------------------------- |
| `OBCF_D1`             | D1 database      | Every table                                              |
| `OBCF_KV`             | KV namespace     | Sessions, caches, setup state                            |
| `OBCF_R2`             | R2 bucket        | Public files: avatars, media, brand assets               |
| `OBCF_R2_PRIVATE`     | R2 bucket        | Files for members and owners. Never served by their key  |
| `OBCF_R2_VAULT`       | R2 bucket        | Backups. No route serves them                            |
| `OBCF_QUEUE`          | Queue            | Background jobs and scheduled tasks                      |
| `OBCF_REALTIME`       | Durable Object   | WebSocket rooms                                          |
| `OBCF_ANALYTICS_*`    | Analytics Engine | Events, short link clicks, referral clicks               |
| `OBCF_RATE_LIMITER`   | Rate limiter     | Sign-in and other public routes: 10 a minute             |
| `OBCF_RATE_LIMITER_*` | Rate limiters    | Uploads 60, API keys 120, assistant 3 a minute           |
| `OBCF_IMAGES`         | Images           | Smaller versions of uploaded pictures                    |
| `OBCF_AI`             | Workers AI       | Models that run at Cloudflare                            |
| `OBCF_BROWSER`        | Browser Run      | Screenshots and PDFs                                     |
| `OBCF_VERSION`        | Version metadata | Which build is running                                   |
| `OBCF_ASSETS`         | Static assets    | The built pages                                          |
| `OBCF_EMAIL`          | Email Service    | Sign-in and other single mails. Off until you turn it on |

You create four kinds of these: the database, the KV namespace, the three buckets and the queue. The others exist as
soon as the Worker is deployed, and an analytics dataset appears with its first event.

The buckets are separate because a bucket is public or private as a whole. Never give a public address to
`OBCF_R2_PRIVATE` or `OBCF_R2_VAULT`.

In production, uploads, API keys and the assistant refuse requests when their rate limiter is missing.

## Create the resources

`pnpm otta deploy` does this for you. To do it without deploying:

```bash
pnpm cf:login
pnpm cf:setup
```

Choose what to create, or add `--force` for everything `wrangler.jsonc` declares. Running it twice is safe: it finds
what exists. It goes by the default app, creates a preview copy only where the file declares one, and prints the ids.
For another app, add `--app=my-app`.

`pnpm cf:validate` checks that they exist.

### By hand

The same with Wrangler, from `apps/otta-web`. Use the names from the `env` block you want to fill:

```bash
pnpm wrangler d1 create ottabase-db
pnpm wrangler kv namespace create OBCF_KV
pnpm wrangler r2 bucket create ottabase-bucket
pnpm wrangler r2 bucket create ottabase-files-private
pnpm wrangler r2 bucket create ottabase-vault
pnpm wrangler queues create ottabase-queue
```

The first two print an id. Those are the values of `D1_DATABASE_ID` and `KV_NAMESPACE_ID`. Buckets and queues have no id
to fill in.

## Settings and secrets

There are two kinds, and they live in different places:

- **A setting** can be public. It goes in `vars`, in each `env` block of `wrangler.jsonc`.
- **A secret** goes to Cloudflare, once for each environment, and never into a file you commit:

```bash
cd apps/otta-web
pnpm wrangler secret put FILES_SIGNING_SECRET --env production
```

On your machine both come from `apps/otta-web/.env.local`, which git ignores. The [quickstart](../QUICKSTART.md) shows
how to make it.

`apps/otta-web/.env.example` lists every setting and secret with a comment. **Admin**, **System readiness** shows which
ones your running app has. These are the ones most apps need:

| Name                             | Kind    | What it does                                                       |
| -------------------------------- | ------- | ------------------------------------------------------------------ |
| `AUTH_SECRET`                    | Secret  | Signs sessions. The first deploy makes it                          |
| `MIGRATION_SECRET`               | Secret  | Allows schema changes. The first deploy makes it                   |
| `BOOTSTRAP_OWNER_SECRET`         | Secret  | Opens the setup wizard. The first deploy makes it                  |
| `CRON_SECRET`                    | Secret  | Lets a scheduler of yours publish posts. The first deploy makes it |
| `AI_CREDENTIAL_SECRET`           | Secret  | Encrypts the AI keys people save. Set it before you allow that     |
| `AUTH_URL`                       | Secret  | The app's public address. The first deploy sets it                 |
| `EMAIL_FROM`                     | Setting | The sender of your mail                                            |
| `FILES_SIGNING_SECRET`           | Secret  | Signs links to private files. Without it there are none            |
| `R2_PUBLIC_URL`                  | Setting | The address of the public bucket                                   |
| `TURNSTILE_SITE_KEY`             | Setting | The bot check, in the page                                         |
| `TURNSTILE_SECRET_KEY`           | Secret  | The bot check, on the server                                       |
| `CLOUDFLARE_ANALYTICS_API_TOKEN` | Secret  | Lets the analytics pages read their data                           |
| `CORS_ALLOWED_ORIGINS`           | Setting | Other sites whose pages may call your API, with commas             |

Make a random secret with Node, which you have already:

```bash
node -p "crypto.randomBytes(32).toString('base64')"
```

### Sign in with Google, GitHub and others

A provider turns itself on when both its id and its secret are set. There is nothing to configure in code:

```bash
pnpm wrangler secret put GOOGLE_CLIENT_ID --env production
pnpm wrangler secret put GOOGLE_CLIENT_SECRET --env production
```

`GITHUB_`, `DISCORD_`, `AZURE_AD_` and `AUTH0_` work the same way. Azure also needs `AZURE_AD_TENANT_ID`, and Auth0
needs `AUTH0_ISSUER`.

At the provider, register `https://app.example.com/api/auth/callback/google` as the redirect address, with your own
domain and the provider's name at the end. More in [`@ottabase/auth`](../packages/auth/README.md).

## Send mail through Cloudflare

On your machine the app keeps its mail in `/admin/infrastructure/dev-mail`. In production it sends nothing until it has
a provider. Cloudflare Email Service needs no key:

1. In the Cloudflare dashboard, add your domain under **Email Sending**.
2. In `wrangler.jsonc`, remove the comment marks around `send_email`, at the top level and in each `env` block you
   deploy.
3. Set `EMAIL_FROM` to an address on that domain.
4. Run `pnpm --filter @ottabase/otta-web cf-typegen` and deploy.

On the Workers Free plan it only delivers to addresses you have verified. Anyone else needs
[Workers Paid](https://developers.cloudflare.com/email-service/platform/pricing/).

It carries only single mails such as sign-in links and receipts. Newsletters and campaigns need Amazon SES, Resend or
SMTP: see [`@ottabase/email`](../packages/email/README.md). To record bounces, see
[`@ottabase/postmaster`](../packages/postmaster/README.md).

**Admin**, **Infrastructure**, **Email** shows which provider is in use and sends a test.

## Read the analytics

The app writes events without any setup. To read them on the analytics pages, it needs two values, and answers
`503 ANALYTICS_NOT_CONFIGURED` until it has them:

1. `CLOUDFLARE_ACCOUNT_ID`, a setting. `otta deploy` fills it in for `production`, `preview` and `demo`.
2. `CLOUDFLARE_ANALYTICS_API_TOKEN`, a secret. Create a custom token under
   [API tokens](https://dash.cloudflare.com/profile/api-tokens) with the permission **Account**, **Account Analytics**,
   **Read**.

Events from your own machine are not stored. The pages are for platform administrators, because an event carries no
organization.

## Add a binding

1. Add it to the top level of `wrangler.jsonc` and to every `env` block you deploy. Start its name with `OBCF_`.
2. If it has an id, use a new placeholder in capitals, and give CI a value of that name.
3. Run `pnpm --filter @ottabase/otta-web cf-typegen`. It writes the type into `cloudflare-env.d.ts`, so do not edit that
   file.
4. Use it as `env.OBCF_…` in the Worker. [Cloudflare features](./cloudflare-features.md) has the helpers.

A Durable Object also needs its class exported from `cloudflare-worker.ts`, and an entry under `migrations`.

## When something fails

### A binding is not found

The code asks for a name the config does not have, or the `env` block you deployed does not list it. Compare the block
with the top level, then run `cf-typegen`: the type check points at the wrong name.

### Migration not applied

Tables or columns are missing. A deploy does not change the database, so apply the schema after it:

```bash
curl -X POST https://app.example.com/api/ottaorm/init \
  -H "Authorization: Bearer $MIGRATION_SECRET"
```

On your machine, use `http://localhost:3004` and leave the header out. A database that was never set up needs the wizard
at `/__bootstrap__` instead.

### No value for a placeholder

`otta deploy` names each value it could not find. In CI, add it to the build variables or secrets. From a terminal,
check that you are signed in with `pnpm cf:login`, or pass it with `--set NAME=value`.

### Types are out of date

After a change to `wrangler.jsonc` or `.env.example`, run `cf-typegen`. CI fails when the two differ.
