# Start a new app

How to make your own app beside the template, from choosing a template to the first deploy from CI. Use it for your
first product and for every app after it.

`otta new` copies a template into `apps/<name>` and gives the copy its own name, Cloudflare resources, deploy values,
dev ports and identity. Do not copy an app folder by hand. The copy would keep the template's database and buckets.

## 1. Choose a template

| You need                                                    | Command                              |
| ----------------------------------------------------------- | ------------------------------------ |
| Accounts, an admin and a client app                         | `pnpm otta new web my-app`           |
| The same without the demo and the packages you will not use | `pnpm otta new web my-app --minimal` |
| A public site, edited in a web app's admin                  | `pnpm otta new landing my-site`      |
| One Worker with server-rendered pages and an API            | `pnpm otta new worker my-tool`       |

The name is lower case letters, digits and dashes. It becomes the Worker's name, and so part of its `workers.dev`
address. Keep it to 32 characters: longer names push the bucket names past Cloudflare's limit of 63, and `otta new`
refuses them.

### Presets

A preset keeps part of the web template and strips the rest:

- `--minimal` keeps sign-in, organizations, roles, the admin and Brand Engine.
- `--preset blog` adds the blog, the changelog, comments and the legal pages.
- `--preset saas` adds alerts, API keys, agent access, flags, meter, postmaster, the legal pages, referrals, backups and
  webhooks.

`pnpm otta presets` lists them. Later, `pnpm otta add <package> my-app` puts a package in and
`pnpm otta strip <package> my-app` takes one out.

### A landing app belongs to a web app

A landing app shows content that a web app's admin writes, so it uses that app's database and public bucket. With one
web app in `apps/` the two are paired for you. With several, name it:

```bash
pnpm otta new landing my-site --web my-app
```

### An app with a look of its own

The web template's admin is built on `@ottabase/ui`. If your interface is different, start from `--minimal` and add an
`apps/<name>/AGENTS.md` that says which interface rules of the root `AGENTS.MD` do not apply. Otherwise an agent working
there will bring them back.

## 2. What is already its own

| What                          | In the template                   | In `my-app`                                   |
| ----------------------------- | --------------------------------- | --------------------------------------------- |
| Worker and package name       | `otta-web`                        | `my-app`                                      |
| Database, buckets, queues     | `ottabase-db`, `ottabase-vault`   | `ottabase-my-app-db`, `ottabase-my-app-vault` |
| Values CI needs               | `D1_DATABASE_ID`                  | `OTTABASE_MY_APP_D1_DATABASE_ID`              |
| Rate limiter ids              | `1001`, `2001` and so on          | The next ids no app in `apps/` uses           |
| Dev ports                     | 3003 and 3004                     | The next free ones, which `otta new` prints   |
| `appId` and `appName`         | `otta-web`                        | `my-app` and `My App`                         |
| Sign-in cookie in development | `ottabase.otta-web.session-token` | `ottabase.my-app.session-token`               |
| Site address in legal pages   | `https://ottabase.com`            | `https://example.com`, until you set yours    |

Each of these prevents a collision:

- Two apps on one database or bucket share their data.
- CI has one set of values for every app, so two apps on one name deploy against one database.
- A rate limiter id is unique in the Cloudflare account, so two apps on one id share its count.
- `appId` scopes the rows that apps may share in one database.
- A browser keeps one cookie per name for every port of `127.0.0.1`, so two local apps would sign each other out.

`CLOUDFLARE_ACCOUNT_ID` keeps its name, because every app in the account uses the same value.

Comments, docs and test fixtures still mention `otta-web`. They change nothing. The tagline and the keywords in
`ottabase/ottabase.config.ts` are still the template's, the description is only the app's name, and the author is empty:
write all four.

## 3. Run it

```bash
pnpm install
pnpm env:secrets --app=my-app
pnpm otta dev my-app
```

The second line is for the web template. It writes `apps/my-app/.env.local` with development secrets.

The first run of a web app opens its setup page, `/__bootstrap__`, which creates the tables and your owner account. The
[quickstart](../QUICKSTART.md#4-set-it-up) describes it. The app's name, description and features are in
`apps/my-app/ottabase/ottabase.config.ts`.

Commands without an app, such as `pnpm dev` and `pnpm build`, act on `ottabase.defaultApp` in the root `package.json`.
It is `otta-web` as shipped. Change it when `my-app` is the app you work on, or set `OTTABASE_APP=my-app` for one
terminal.

## 4. Deploy it

### The first time, from a terminal

One command creates the app's resources under the names in its `wrangler.jsonc`, builds, deploys, sets the secrets it
cannot run without, and sets the app up when you give it an owner:

```bash
pnpm cf:login
pnpm otta deploy my-app --owner-email you@example.com --owner-password '…'
```

To keep the password out of your shell history, put it in `OTTA_OWNER_PASSWORD` instead of the flag.

### After that, from CI

A deploy from CI creates nothing. It fills in the values you give it. `otta new` prints their names, and the first
deploy or `pnpm cf:setup --app=my-app` prints the values.

- **Workers Builds.** Connect the repository to the Worker, use `pnpm otta deploy my-app --ci` as the deploy command,
  and add the values as build variables. [DEPLOYMENT.md](../.github/DEPLOYMENT.md#cloudflare-workers-builds) has every
  field.
- **GitHub Actions.** Add the values as repository secrets. The workflows find the app through its
  `cloudflare-config.json`.

A landing app uses its web app's values, on purpose: the same names give the same database.

## Before you call it done

- [ ] `pnpm otta dev my-app` starts, and `/api/health` answers with `"name":"my-app"`
- [ ] The description, author, tagline and keywords in `ottabase/ottabase.config.ts` are yours
- [ ] Packages you do not use are stripped
- [ ] `pnpm otta lint my-app`, `pnpm otta type-check my-app` and `pnpm otta test my-app` pass
- [ ] The first deploy went out, and the values are set where CI runs
- [ ] `defaultApp` in the root `package.json` names it, if this is the app you work on

## See also

- [Deploy to Workers](./CLOUDFLARE_DEPLOY.md): resources, secrets and domains
- [CLI README](../packages/cli/README.md): every `otta` command
- [Build your app on Ottabase](./BUILDING_ON_OTTABASE.md): keep taking updates
