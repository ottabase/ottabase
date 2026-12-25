# Deploy to Workers

Put your Ottabase app on Cloudflare: the first deploy with one command, then a deploy on every push. The second half
covers what a public app needs after that, such as a domain, a bot check and backups.

You need a Cloudflare account and a repository that runs on your machine. For what each binding and secret is, see
[Set up Cloudflare](./CLOUDFLARE_CONFIGURATION_GUIDE.md).

## Deploy from your machine

```bash
pnpm cf:login
pnpm otta deploy otta-web --owner-email you@example.com --owner-password '…'
```

The first command opens a browser once. The second does the rest:

1. Creates the database, KV namespace, buckets and queue that are missing.
2. Builds the packages the app uses, then the app, and uploads it as the Worker `otta-web-production`.
3. Makes the secrets the app cannot run without, and sets `AUTH_URL` to the Worker's address.
4. Creates the tables, the roles and you as the owner.
5. Asks `/api/health` whether the app answers.

It prints the address at the end. Run it again after a change: it keeps the resources and the secrets.

To keep the password out of your shell history, set it as `OTTA_OWNER_PASSWORD`. Without an owner, the command prints a
link to the setup wizard. The link contains the bootstrap secret and is shown once.

### Useful options

| Option             | What it does                              |
| ------------------ | ----------------------------------------- |
| `--dry-run`        | Prints the plan and deploys nothing       |
| `--env staging`    | Deploys another block of `wrangler.jsonc` |
| `--url https://…`  | The app's own domain, on a first deploy   |
| `--set NAME=value` | Gives a value for a placeholder           |
| `--skip-build`     | Deploys what the last build left          |

[The CLI's README](../packages/cli/README.md#deploying-straight-to-cloudflare) describes each step.

## Deploy on every push

Do the first deploy from your machine. A deploy from CI creates no resources and sets no secrets.

Then let Cloudflare build your repository. In the dashboard, under **Workers and Pages**, import the repository with
these settings:

| Setting         | Value                                                        |
| --------------- | ------------------------------------------------------------ |
| Worker name     | `otta-web-production`                                        |
| Root directory  | `/`                                                          |
| Build command   | Empty                                                        |
| Deploy command  | `pnpm otta deploy otta-web --ci`                             |
| Build variables | `CLOUDFLARE_ACCOUNT_ID`, `D1_DATABASE_ID`, `KV_NAMESPACE_ID` |
| Watch paths     | What `pnpm otta deploy otta-web --watch-paths` prints        |
| Preview builds  | Off                                                          |

The first deploy printed the values of the variables. `pnpm cf:setup` prints the last two again.

On GitHub, require the checks of `ci.yml` before anything reaches `main`. Then only tested code is deployed.

Put `#skipdeploy` in a commit message to push without deploying.

### From GitHub instead

`.github/workflows/deploy.yml` deploys when you start it under **Actions**. It needs these repository secrets:

- `CLOUDFLARE_API_TOKEN`: make one under [API tokens](https://dash.cloudflare.com/profile/api-tokens) with the template
  **Edit Cloudflare Workers**, and add the permissions to edit D1 and Queues. Cloudflare shows it once.
- `CLOUDFLARE_ACCOUNT_ID`, `D1_DATABASE_ID` and `KV_NAMESPACE_ID`.

Use one automatic deployer for each Worker, never both.

### A preview for a pull request

Write `#preview` in the pull request's title or description, and `pr-preview.yml` deploys a copy of the app. Previews
share their own database, KV and buckets, never production's. They need two more secrets: `D1_PREVIEW_DATABASE_ID` and
`KV_PREVIEW_NAMESPACE_ID`.

[The deploy reference](../.github/DEPLOYMENT.md) has every setting, flag and message.

## Change the schema

A deploy does not touch the database. After you deploy a changed model, apply it:

```bash
curl -X POST https://app.example.com/api/ottaorm/init \
  -H "Authorization: Bearer $MIGRATION_SECRET"
```

It creates missing tables and columns and runs new custom migrations, so you can call it again. It does not rename or
drop anything by itself.

The first deploy made a `MIGRATION_SECRET` but did not show it, and Cloudflare never shows a secret again. So set one
you know before the first change, from `apps/otta-web`:

```bash
pnpm wrangler secret put MIGRATION_SECRET --env production
```

## Use your own domain

1. In the Cloudflare dashboard, open the Worker, then **Settings**, **Domains and Routes**, and add a custom domain.
2. Tell the app. Its links in mail and its sign-in depend on it:

```bash
cd apps/otta-web
pnpm wrangler secret put AUTH_URL --env production
```

Enter the full address, such as `https://app.example.com`. A later deploy never changes it. Update the redirect address
at each sign-in provider too.

## Give uploaded files their own domain

The app serves public files itself, at `/api/files/public/…`. Once strangers can upload, serve them from a domain of
their own.

Choose a separate domain, such as `files.example-usercontent.com`, not a subdomain of the app. A file somebody uploaded
then shares no cookies with your app and cannot act as part of it.

1. In the dashboard, open the bucket `ottabase-bucket`, then **Settings**, **Custom Domains**, and connect the domain.
   It has to be on Cloudflare. Leave the `r2.dev` address off.
2. In the `production` block of `wrangler.jsonc`, set `"R2_PUBLIC_URL": "https://files.example-usercontent.com"` under
   `vars`, and deploy.
3. On that domain, add a **Transform Rule** that sets two response headers, because the Worker no longer does:

```text
X-Content-Type-Options: nosniff
Content-Security-Policy: sandbox; default-src 'none'
```

4. On that domain, turn on the **CSAM Scanning Tool** under **Caching**, **Configuration**. It checks the images people
   upload.

New uploads get addresses on the new domain, and avatars and logos move with the setting. Addresses already pasted into
posts and pages keep working through the app.

> [!WARNING]
>
> Do this for `ottabase-bucket` only. `ottabase-files-private` and `ottabase-vault` hold your customers' files and
> backups. They must never have a public address.

### More settings for files

| Name                         | Kind    | What it does                                                     |
| ---------------------------- | ------- | ---------------------------------------------------------------- |
| `FILES_SIGNING_SECRET`       | Secret  | Allows links to private files that expire. 32 or more characters |
| `FILES_QUOTA_MB`             | Setting | Space for each organization. 1024 if you do not set it           |
| `CLOUDFLARE_FILES_ZONE_ID`   | Setting | The zone of the files domain                                     |
| `CLOUDFLARE_PURGE_API_TOKEN` | Secret  | A token that may purge that zone's cache                         |

Public files are cached for a year. When you quarantine one in the media library, the last two let the app remove it
from the cache as well. Without them, the admin shows you the addresses to purge by hand.

[`@ottabase/ottaupload`](../packages/ottaupload/README.md) explains the buckets and who can read what.

## Turn on the bot check

Every form a stranger can send, from sign-up to comments, can ask Cloudflare Turnstile whether a person is there. It is
off until you give it both keys:

1. In the dashboard, open **Turnstile** and add a widget. Choose **Managed** and enter your app's domains.
2. Paste the site key into `TURNSTILE_SITE_KEY` in each `env` block of `wrangler.jsonc` you deploy.
3. Set the secret key, then deploy:

```bash
cd apps/otta-web
pnpm wrangler secret put TURNSTILE_SECRET_KEY --env production
```

If you deploy `apps/otta-landing`, do the same there.

When Cloudflare cannot be reached, forms that send mail or create something refuse with a 503. Signing in with a
password goes through, held back by its rate limit.

To try it on your machine, put
[Cloudflare's test keys](https://developers.cloudflare.com/turnstile/troubleshooting/testing/) in `.env.local` and open
`/demo/cloudflare/turnstile`. To protect a form of your own, see [`@ottabase/cf`](../packages/cf/README.md).

Keep `"run_worker_first": ["/"]` in `wrangler.jsonc`. The Worker adds the site key to each page it serves. Without the
line, Cloudflare serves the home page itself and people who start there cannot send a form.

If you add a Content-Security-Policy, allow `https://challenges.cloudflare.com` in `script-src` and `frame-src`.

## Before people use it

- [ ] You can sign in as the owner, and **Admin**, **System readiness** shows nothing missing
- [ ] `AUTH_URL` is the address people use
- [ ] Mail arrives: send a test under **Admin**, **Infrastructure**, **Email**
- [ ] The bot check is on
- [ ] Uploaded files have their own domain
- [ ] A backup ran: **Admin**, **Infrastructure**, **Vault** makes one every night
- [ ] You know how to go back, as below

## Go back

To the version before:

```bash
cd apps/otta-web
pnpm wrangler rollback --env production
```

This changes the code, not the database. D1 can restore any minute of the last 30 days on Workers Paid, or 7 on Free,
with [Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/).
[`@ottabase/vault`](../packages/vault/README.md) keeps copies in your own bucket.

## When something fails

### See the log

```bash
cd apps/otta-web
pnpm wrangler tail --env production
```

### The app asks for the setup wizard

The database has no tables yet. Open `/__bootstrap__` with `BOOTSTRAP_OWNER_SECRET`, or set a new one with
`pnpm wrangler secret put` if you did not keep it.

### No value for a placeholder

The message names it. In CI, add a build variable or secret of that name. From a terminal, run `pnpm cf:login`.

### The token is refused

`CLOUDFLARE_API_TOKEN` is missing a permission. Make a new one as described under
[From GitHub instead](#from-github-instead).

### An API answers 500 after a deploy

The code expects a column the database does not have. [Change the schema](#change-the-schema).

## Speed up builds in CI

`apps/otta-cache` is a Turborepo remote cache you can run on your own account. It is optional, and off until you deploy
it: see [its README](../apps/otta-cache/README.md).
