# Quickstart

From a clone to a running app with your own owner account, on your own machine. You do not need a Cloudflare account:
Wrangler, Cloudflare's command line tool, stands in for the database, the storage and the queues.

This runs the template app, `apps/otta-web`. To make an app of your own beside it, read
[Start a new app](./docs/NEW_APP.md) afterwards.

## Before you start

| You need | Version          | How to get it                                                           |
| -------- | ---------------- | ----------------------------------------------------------------------- |
| Node.js  | 24 or later      | [nodejs.org](https://nodejs.org), or `nvm install 24` and `nvm use 24`  |
| pnpm     | 10.27 or later   | `corepack enable pnpm`, which runs the version this repository asks for |
| Git      | A recent version | [git-scm.com](https://git-scm.com)                                      |

Check what you have:

```bash
node --version
pnpm --version
```

On Windows, also install the
[Visual C++ Redistributable](https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist). The local
Workers runtime needs it.

## 1. Get the code

```bash
git clone https://github.com/ottabase/ottabase.git
cd ottabase
pnpm install
pnpm build:pkg
```

`pnpm build:pkg` builds the shared packages. The app needs it once before the first run. After that Turborepo rebuilds
only what changed.

## 2. Write the local secrets

```bash
pnpm env:secrets
```

This creates `apps/otta-web/.env.local` from `.env.example` and fills in `AUTH_SECRET`, `MIGRATION_SECRET`,
`BOOTSTRAP_OWNER_SECRET` and `CRON_SECRET`. It prints what it wrote. Keep the terminal open: you need
`BOOTSTRAP_OWNER_SECRET` in step 4.

You can run it again at any time. It never overwrites a value you set, and it leaves OAuth and mail provider keys empty
for you.

<details>
<summary>Do it by hand</summary>

Copy the example:

```bash
cp apps/otta-web/.env.example apps/otta-web/.env.local
```

Then make a random value for each of the secrets above, on any system:

```bash
node -p "crypto.randomBytes(32).toString('base64')"
```

</details>

## 3. Start it

```bash
pnpm dev
```

It starts two servers, waits until both answer, and opens your browser:

| Address                 | What runs there                                           |
| ----------------------- | --------------------------------------------------------- |
| `http://127.0.0.1:3003` | Vite: the app you look at. It passes `/api` to the Worker |
| `http://127.0.0.1:3004` | Wrangler: the Worker, with its database, files and queues |

In production one Worker does both jobs.

`pnpm dev:full` installs, builds, runs every test and then starts. Use it to check a new machine, not every day.

## 4. Set it up

A new database sends you to `/__bootstrap__`, a setup page with four steps. Paste your `BOOTSTRAP_OWNER_SECRET` into
**Setup token** at the top, then:

1. **Database** creates the tables.
2. **Roles** creates the built-in roles, their permissions and the default brand kit.
3. **Owner** creates your account. The password needs eight characters, an uppercase letter and a symbol.
4. **Launch** checks what is there and opens the app.

You can reload the page at any point. It continues at the first step that still has work.

Your account is a platform owner: it can open every organization and every setting. It also gets an organization of its
own, as every later sign-up does.

### From a terminal

The same four steps as requests, for a script or a machine without a browser:

```bash
SECRET=paste-your-BOOTSTRAP_OWNER_SECRET
SETUP=http://localhost:3004/__bootstrap__/api

curl -X POST $SETUP/init -H "X-Bootstrap-Secret: $SECRET"
curl -X POST $SETUP/seed -H "X-Bootstrap-Secret: $SECRET"
curl -X POST $SETUP/create-owner -H "X-Bootstrap-Secret: $SECRET" \
  -H "Content-Type: application/json" \
  -d '{"email":"you@example.com","password":"Change-this-1!","name":"You"}'
curl -X POST $SETUP/finalize -H "X-Bootstrap-Secret: $SECRET"
```

`init` empties the KV namespace as well as creating the tables. On an app that is already set up it refuses with
`409 ALREADY_READY`.

## 5. Look around

- `/admin` says what needs you and lists every admin page.
- `/admin/crudhub` lets you browse and edit any registered model.
- `/admin/infrastructure/dev-mail` holds the mail the app sent. Nothing leaves your machine while
  `DEV_EMAIL_TRAP_ENABLED` is `true`, as it is in `.env.example`.
- `/demo` shows the packages at work, one page each.
- `/docs` shows these guides and every package's README.

## Before you write code

- **Logic belongs in models.** A model is a class with a table, and `todo.toggle()` lives on it. Routes check who is
  asking and pass the work on.
- **There is no Node.js at run time.** The code runs on Workers, so `fs` and `child_process` are not there. Reach
  storage through the bindings on `env`, such as `env.OBCF_D1` for the database and `env.OBCF_KV` for the cache.
- **Every request has a tenant.** The CRUD route filters rows by the caller's organization. In a route of your own, put
  `organizationId` in every query: a model call runs with the full rights of the server.
- **The browser has one way to the API.** Use the query and mutation hooks, never `fetch()`. A lint rule checks it.
- **Dependencies have two sources.** Packages from this repository use `workspace:*`. Versions shared by several
  packages use `catalog:`, which reads `pnpm-workspace.yaml`.

[A SaaS on your own](./docs/SOLO_FOUNDER_SAAS_GUIDE.md) uses all five to build one feature.

## Change the schema later

You add a model or a column in code, and the app brings the database up to it. Open **Admin**, then **Infrastructure**
and **Migrations**: the page adds what is missing as it checks. The same from a terminal:

```bash
curl -X POST http://localhost:3004/api/ottaorm/init
```

This needs no secret while `ENVIRONMENT` is `development`. Anywhere else it asks for `MIGRATION_SECRET`.

## Start over

These touch only the local copy of the data, never your Cloudflare account. Each asks you to type `YES` first; `--yes`
skips the question.

```bash
pnpm clean:state   # the local database, KV and files
pnpm clean:all     # those, the build caches and every built package
```

Afterwards run `pnpm build:pkg` if you used `clean:all`, start the app and set it up again.

## When something fails

| What you see                              | What to do                                                                           |
| ----------------------------------------- | ------------------------------------------------------------------------------------ |
| Port 3003 or 3004 is in use               | `pnpm dev:kill`, or `pnpm dev:kill --app=otta-web` for one app                       |
| `pnpm` is not found                       | `corepack enable pnpm`, then open a new terminal                                     |
| The setup page does not accept the token  | Compare it with `BOOTSTRAP_OWNER_SECRET` in `apps/otta-web/.env.local`, then restart |
| The API answers `503 PLATFORM_NOT_READY`  | Setup is not finished. Open `/__bootstrap__`                                         |
| An install or a build fails in a new way  | Delete `node_modules`, then `pnpm install` and `pnpm build:pkg`                      |
| A passkey cannot be added                 | Open `http://localhost:3003`. Passkeys do not work on an IP address                  |
| Wrangler asks for a token without a login | Set `CLOUDFLARE_API_TOKEN=dummy-local-dev`. Local runs accept any value              |

For anything else, ask in [GitHub Discussions](https://github.com/ottabase/ottabase/discussions) or open an
[issue](https://github.com/ottabase/ottabase/issues).

## Next

- [Start a new app](./docs/NEW_APP.md): your own app, with its own name, ports and resources
- [A SaaS on your own](./docs/SOLO_FOUNDER_SAAS_GUIDE.md): build a feature from the table to the page
- [Set up Cloudflare](./docs/CLOUDFLARE_CONFIGURATION_GUIDE.md): what the bindings in `wrangler.jsonc` are for
- [Deploy to Workers](./docs/CLOUDFLARE_DEPLOY.md): put it online
- [Testing](./docs/TESTING.md): run and write tests

`pnpm commands` lists every script in the repository, and `pnpm commands clean` filters the list.
