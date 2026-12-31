# @ottabase/scripts

The small commands behind `pnpm cf:*`, `pnpm env:*`, `pnpm clean:*` and a few others in the root `package.json`. Reach
for them to create Cloudflare resources, fill in local secrets, empty your local database or free a port.

To make, run and deploy apps, use [`pnpm otta`](../cli/README.md).

## Install

It is part of the repository. Nothing to add.

## Quick example

```bash
pnpm commands          # every command, with one line about each
pnpm commands clean    # only those about cleaning
```

In that list, `!` deletes data on your machine, `$` creates something in your Cloudflare account that can cost money,
and `~` clears a cache that builds itself again.

## Choose the app

The `cf:` and `env:` commands work on one app: the one you name with `--app`, or else the one in the variable
`OTTABASE_APP`, or else `ottabase.defaultApp` in the root `package.json`.

```bash
pnpm cf:setup --app=otta-landing
```

If none of these is set and there is more than one app, the command stops and lists them.

## Create the Cloudflare resources

```bash
pnpm cf:login       # sign in with Wrangler
pnpm cf:setup       # choose what to create of what wrangler.jsonc declares
pnpm cf:validate    # check that everything in wrangler.jsonc exists
```

`cf:setup` creates the D1 databases, KV namespaces, R2 buckets and queues that the app's `wrangler.jsonc` declares and
your account does not have yet, and prints the ids. What the file does not declare is not created. It does not change
the file. If one cannot be created it makes the rest, names what is missing and ends with an error. `pnpm otta deploy`
runs it for you and fills them in; see
[deploying straight to Cloudflare](../cli/README.md#deploying-straight-to-cloudflare).

| Option         | Does                                                          |
| -------------- | ------------------------------------------------------------- |
| `--force`      | Creates everything the file declares, without asking          |
| `--env=<name>` | Goes by that `env` block of `wrangler.jsonc` alone            |
| `--json`       | Asks nothing, and prints the ids as JSON at the end           |
| `--given=A,B`  | Skips the databases and namespaces whose ids have these names |

A preview copy is created only where the file declares one: a binding in `env.preview`, or a `preview_database_id`,
`preview_id` or `preview_bucket_name` on a binding. Only production has them, so `--env=staging` creates none. A copy in
`env.preview` without a name gets the name of the binding it copies, with `-preview`: a KV namespace, which never has a
name in the file, is `<worker>-kv-preview`. In any other env, what has no name gets one with the env in it
(`<worker>-staging-db`), so it is never production's.

The ids go by the placeholders in `wrangler.jsonc`, such as `D1_DATABASE_ID` and `KV_PREVIEW_NAMESPACE_ID`, which is
what CI expects. A binding whose id is already in the file is left alone. A second database or namespace is left alone
too when a variable with the name of its placeholder is set.

## Fill in local secrets

```bash
pnpm env:secrets
```

Creates the app's `.env.local` from `.env.example` if it is not there, and makes up a value for each of these that is
empty: `AUTH_SECRET`, `MIGRATION_SECRET`, `BOOTSTRAP_OWNER_SECRET`, `CRON_SECRET`, `AI_CREDENTIAL_SECRET` and
`BLOG_PREVIEW_SECRET`. What you have filled in stays. Keys of other companies you enter yourself.

## Start again with empty data

These delete files in your copy of the repository, for all apps. They never touch your Cloudflare account.

| Command            | Deletes                                                            |
| ------------------ | ------------------------------------------------------------------ |
| `pnpm clean:d1`    | The local databases                                                |
| `pnpm clean:kv`    | The local KV data                                                  |
| `pnpm clean:state` | The local databases, KV data and files                             |
| `pnpm clean:cache` | What Turborepo remembers of earlier builds                         |
| `pnpm clean:all`   | All of it, and the built packages. Run `pnpm build:pkg` afterwards |

Stop `pnpm dev` first: a file that is in use cannot be deleted. The command says which ones are left, and fails.

You type `YES` to confirm. Add `--yes` in a script. When the database is gone, open `/__bootstrap__` to set the app up
again. None of these deletes `node_modules`.

## Free a port

```bash
pnpm dev:kill                      # the ports of every app
pnpm dev:kill --app=otta-web       # one app
pnpm dev:kill --ports=3103,3104    # these
```

The ports come from `ottabase.start` in each app's `package.json`.

## Update the index for AI tools

```bash
pnpm docs:llms
```

Writes `llms.txt` and `llms-full.txt` from the guides and the package manuals. It takes the title and the first
paragraph of each, so write those well. Run it before a release, and commit both files.

## Add a command

Put it in `scripts` in the root `package.json`, and a line about it in `COMMAND_REGISTRY` in
`packages/scripts/src/cli/help.ts`. A test fails when either is missing.

## Limits

- `cf:validate` looks whether the declared things exist, not whether they are set up well.
