# @ottabase/cli

The `otta` command: make an app, add a package to it or take one out, run it and deploy it. Use it for any change that
touches several files of an app at once.

## Install

It comes with the repository, and `pnpm install` builds it. It builds itself again when its source changes. Run it from
anywhere in the repository:

```bash
pnpm otta --help
```

Most commands take the name of an app, its folder or its package name. Without one they use `OTTABASE_APP`, then
`ottabase.defaultApp` in the root `package.json`, then the only app there is.

## Quick example

```bash
pnpm otta new web my-app --minimal
pnpm otta add vault my-app
pnpm install
pnpm env:secrets --app=my-app
pnpm otta dev my-app
```

## Make an app

```bash
pnpm otta new web my-app
pnpm otta new web my-app --preset saas
pnpm otta new landing my-site --web my-app
pnpm otta new worker my-tool
```

| Template  | What you get                                                                                        |
| --------- | --------------------------------------------------------------------------------------------------- |
| `web`     | Vite, TanStack Router and a Worker: accounts, roles, the admin and every package                    |
| `landing` | A Next.js site that shows what a web app's admin writes. `--web` names that app                     |
| `worker`  | One Worker with server-rendered pages and an API: internal tools, webhook receivers, scheduled work |

A preset keeps part of the `web` template and strips the rest. The core always stays: accounts, organizations, roles,
the admin and Brand Engine.

| Preset    | Keeps, besides the core                                                                         |
| --------- | ----------------------------------------------------------------------------------------------- |
| `minimal` | Nothing. `--minimal` is short for it                                                            |
| `blog`    | ottablog, comments, legal                                                                       |
| `saas`    | alerts, apikeys, mcp, oauth-server, flags, meter, postmaster, legal, referrals, vault, webhooks |

The new app has its own name, database, buckets, queue, ports and `appId`. [Start a new app](../../docs/NEW_APP.md) goes
through all of it.

`pnpm otta presets check` makes each preset in `apps/preset-check-<preset>`, type-checks, lints and tests it, and
removes it. Run it after you change the template. `--keep` leaves the app there.

## Add a package to an app

```bash
pnpm otta add vault my-app
pnpm otta add meter my-app --dry-run
pnpm otta add pro my-app
```

The last one adds every package in the folder `packages/pro`. `--dry-run` lists the changes and writes nothing.

`otta add` does every step of [the kernel's contract](../kernel/README.md#install-packages-in-an-app) and skips the ones
already done, so you can run it again:

| File                              | What it writes                                                           |
| --------------------------------- | ------------------------------------------------------------------------ |
| `package.json`                    | The dependency, as `workspace:*`                                         |
| `ottabase/packages/<key>.ts`      | The composition: the package's own, or otta-web's, or a stub you fill in |
| `ottabase/packages.ts`            | The import and the line in the package list                              |
| `src/ottabase/config/packages.ts` | The client entry, with the package's pages                               |
| `ottabase/db/schema.ts`           | The tables, for drizzle-kit                                              |
| Pages and other files             | Copied from the package, or from otta-web                                |

Then:

1. `pnpm install`, and `pnpm build:pkg`.
2. Read the composition. It holds your app's choices, such as limits and recipients.
3. [Run the migrations](../kernel/README.md#install-packages-in-an-app) to create the tables.

Lines that otta-web marks with `otta:only <key>`, such as a menu entry, are not copied. The output says when there are
some.

### Take a newer version of a package

Run `otta add` again after you pull it. It adds what is new and keeps your edits:

- **Copied files.** `apps/<app>/.ottabase-templates.json` records what each file was copied from, so commit it. A copy
  you did not change is replaced. A copy you changed gets the package's changes merged in, with conflict markers where
  both changed the same lines.
- **New pages, messages and tables** are added to the package's own entries.
- **Files the package no longer has** are deleted if you did not change them, and named if you did.

Where a line was edited so that the command cannot read it, it leaves it alone and says what to add.

## Take a package out

```bash
pnpm otta strip demo my-app
pnpm otta strip ottaai,shortlinks my-app --dry-run
```

`demo` is the demo gallery, the docs pages, the home page and the sample data. Stripping removes what `otta add` wrote
and the files that belong to the package. A package that needs the one you strip goes too: comments goes with ottablog,
ottaai with meter. A copied page you edited stays, and the plan names it. Database tables are never dropped.

`otta add <key> my-app` puts it back from otta-web, but without its marked lines, its `scripts` and its extra npm
packages.

### Mark what belongs to a package

Two things tell `strip` what to remove. `ottabase/footprints.json` lists, for each key, its `paths`, the npm
`dependencies` and `scripts` only it uses, and the keys it `needs`. Comments mark lines in files the app keeps:

```typescript
import { BlogLink } from './BlogLink'; // otta:only ottablog

// otta:begin ottablog
export const blogRoute = '/blog';
// otta:end ottablog

/* otta:unless demo
export const home = '/dashboard';
otta:end demo */
```

- `otta:only` takes one line, `otta:begin` to `otta:end` a block.
- `otta:unless` holds code that starts to work when the key goes.
- A marker with several keys, such as `otta:only ottablog shortlinks`, goes with the last of them.
- A marker without its end stops the command and gives the line.

## Deploying straight to Cloudflare

```bash
pnpm cf:login
pnpm otta deploy my-app --owner-email you@example.com --owner-password '…'
```

[Deploy to Workers](../../docs/CLOUDFLARE_DEPLOY.md) is the walk through. These are the steps:

1. **Resources.** Finds or creates the databases, KV namespaces, buckets and queues that the `env` block in the app's
   `wrangler.jsonc` declares, and nothing else. Production also gets the preview copies the file declares. A database or
   namespace whose id you give with `--set` is not created.
2. **Settings.** Fills the placeholders, such as `D1_DATABASE_ID`, into `wrangler.<env>.jsonc`, which Git ignores. A
   value it does not know comes from `--set NAME=value` or the environment. One without a value stops the deploy.
3. **Build.** Builds the packages the app uses, then the app, checks the result, and deploys it tagged with the commit.
4. **Secrets.** Makes the ones the framework needs, such as `AUTH_SECRET` and `MIGRATION_SECRET`, and sets `AUTH_URL`,
   where they are missing. It never changes one. Your own secrets, such as mail keys, are set with
   `wrangler secret put`.
5. **Set-up.** With an owner, creates the tables, the roles and the owner. Without one, prints a link to the wizard.
6. **Health.** Asks the app's health address. A failure is reported and does not undo the deploy.

`AUTH_URL` is `--url` if you give it, then the `workers.dev` address, then the custom domain in the config. To change it
later, run `wrangler secret put AUTH_URL --env production` in the app's folder.

How an app is built and checked is in its `cloudflare-config.json`. An unknown key or a wrong value there stops the
deploy.

### From CI

```bash
pnpm otta deploy my-app --ci
pnpm otta deploy --all --ci --changed-since "$BEFORE_SHA"
pnpm otta deploy my-app --watch-paths
pnpm otta deploy my-app --ci --preview pr-12
```

`--ci` builds and deploys, and nothing else: it creates no resources and sets no secrets. `--all` takes every app that
does not say `"deployable": false`. With `--changed-since`, give the commit before the push, not `HEAD~1`, which sees
only the last commit of several.

[The deploy reference](../../.github/DEPLOYMENT.md) has Workers Builds, GitHub Actions, every flag, every key of the
manifest and what each failure means.

## Run an app

```bash
pnpm otta dev my-app
pnpm otta start my-app --env staging
pnpm otta dev my-app --process worker
pnpm otta dev my-app --port 3100 --port-for worker=3101
```

`dev` starts all the app's processes with hot reload, waits until they answer and opens the browser. `pnpm dev` does it
for the default app. When one process fails, or you press Ctrl+C, all of them stop.

`start --env <name>` builds the app and runs it on your machine with that block of `wrangler.jsonc`. It does not deploy.
Local databases and buckets are used, though some Cloudflare services exist only remotely. `preview` is
`start --env preview`.

| Option                   | What it does                                                |
| ------------------------ | ----------------------------------------------------------- |
| `--port 3100`            | Moves the main process                                      |
| `--port-for <name=port>` | Moves another process                                       |
| `--process <name>`       | Starts one process only                                     |
| `--skip-build`           | Uses the last build, with `--env`                           |
| `--no-open`              | Leaves the browser closed                                   |
| `--timeout <seconds>`    | How long to wait for an answer. 90 unless you say otherwise |
| `--dry-run`              | Prints the plan                                             |

### App lifecycle contract

An app names its processes and ports in its `package.json`, and nowhere else. `otta dev` starts them from here, and
`pnpm dev:kill` frees their ports. An app without the block runs its `dev` script, and `dev:kill` cannot find it.

```json
{
    "scripts": { "dev": "vite", "dev:worker": "wrangler dev --local" },
    "ottabase": {
        "start": {
            "development": {
                "processes": [
                    {
                        "name": "web",
                        "script": "dev",
                        "url": "http://127.0.0.1:3003",
                        "portEnv": "PORT_FE",
                        "primary": true
                    },
                    {
                        "name": "worker",
                        "script": "dev:worker",
                        "readyUrl": "http://127.0.0.1:3004/api/health",
                        "portEnv": "PORT_BE",
                        "portArg": "--port"
                    }
                ]
            },
            "worker": {
                "url": "http://127.0.0.1:3004",
                "readyUrl": "http://127.0.0.1:3004/api/health"
            }
        }
    }
}
```

- `script` is the `package.json` script to run.
- `readyUrl` says the process is up. `url` is used when it is not there.
- `portEnv` is set to the port for every process, so they find each other. You can set it yourself:
  `PORT_BE=3101 pnpm dev`.
- `portArg` also passes the port as a flag, for a program such as Wrangler that does not read the variable.
- `primary` is the one that opens in the browser and that `--port` moves.
- `worker` holds the addresses for `start --env`. `unsupportedPlatforms`, inside it, names systems this cannot run on
  and why. `readyTimeoutMs`, inside `start`, changes the 90 seconds.

## Update Ottabase Pro

```bash
pnpm otta pro update my-app
pnpm otta pro update my-app --tag v1.2.0
```

Pulls a release into `packages/pro` with `git subtree`, runs `otta add pro` for anything new, and prints the release
notes. Commit your work first. Afterwards run `pnpm install`, `pnpm build:pkg`, the checks and the migrations, and
commit.

## Reference

### Commands

| Command                      | What it does                                  |
| ---------------------------- | --------------------------------------------- |
| `new <template> <name>`      | Makes an app                                  |
| `templates`, `presets`       | Lists what `new` can make                     |
| `presets check [presets...]` | Makes and checks each preset                  |
| `add <package> [app]`        | Adds a package, or a folder of them           |
| `strip <keys> [app]`         | Takes packages or the demo out                |
| `dev [app]`, `start [app]`   | Runs an app                                   |
| `preview [app]`              | Builds and runs `env.preview` on your machine |
| `deploy [app]`               | Deploys an app                                |
| `build`, `clean` `[app]`     | Runs the app's script of that name            |
| `test [app]`                 | The same; `--watch`, `--coverage`             |
| `lint [app]`                 | The same; `--fix`                             |
| `type-check [app]`           | The same. `types` is short for it             |
| `list`, `info <app>`         | The apps, and the details of one              |
| `pro update [app]`           | Takes a release of Ottabase Pro               |

### Package descriptor

A package can be added when its `package.json` has an `ottabase` field:

```json
{
    "ottabase": {
        "key": "postmaster",
        "factory": "createPostmasterPackage",
        "export": "postmasterPackage",
        "tables": { "import": "@ottabase/postmaster/schema", "names": ["emailSuppressionsTable"] }
    }
}
```

| Field            | Meaning                                                                                          |
| ---------------- | ------------------------------------------------------------------------------------------------ |
| `key`, `factory` | Required. The manifest's key, and the function that makes the manifest                           |
| `export`         | The name in the composition. `<key>Package` unless you say otherwise                             |
| `manifestImport` | Where the factory is, when not at the package's root                                             |
| `tables`         | The tables and the entry point that exports them                                                 |
| `adminPages`     | Admin pages: `path`, `title`, `description`, `icon`, `group`, `scope`, `page`, `export`          |
| `routes`         | Other pages: `path`, `page`, `export`, `access`, and `menu` or `signIn` (`title`, `icon`)        |
| `notices`        | Messages a redirect may show, by code: `type`, `message`, `title`, `inline`                      |
| `audit`          | Words for what the package writes to the audit log, by action: what was done, what could not be  |
| `errorReporter`  | `import` and `export` of a function that gets the errors `<ErrorBoundary>` catches in `main.tsx` |
| `note`           | One line that `otta add` prints                                                                  |

`page` is a file under the app's `src/pages`, without its extension. `icon` is a name from `lucide-react`. The groups
and scopes are in [the kernel's manual](../kernel/README.md#add-pages). A package that ships files for the app puts them
in an `app/` folder with the app's layout, such as `app/src/pages/…`.

### Use it from code

`@ottabase/cli` exports what the commands run, among them `newApp`, `addPackage`, `stripPackages`, `deployApp`,
`startApp`, `listApps` and `getAppInfo`.

```typescript
import { getAppInfo, listApps } from '@ottabase/cli';

for (const app of listApps()) console.log(app.name, app.path);
console.log(getAppInfo('my-app'));
```

## Limits

- It works inside the repository only: it looks for `pnpm-workspace.yaml` in the folders above.
- An app's name is lower case letters, digits and dashes, at most 50 characters. For a web app the limit is 32, because
  its bucket names have to fit in Cloudflare's 63.
- `otta start --env` needs that block in `wrangler.jsonc` and stops before the build when it is not there.
