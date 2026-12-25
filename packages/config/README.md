# @ottabase/config

Reads and checks the one file that holds an app's settings: its id, its name, and how some features behave. You reach
for it through that file, `ottabase/ottabase.config.ts`, and rarely import the package yourself.

Which packages an app has is not a setting. That is its [package list](../kernel/README.md#install-packages-in-an-app).

## Install

Apps made from the `web` and `landing` templates have it. To use it in a package of your own, add
`"@ottabase/config": "workspace:*"` to its dependencies.

## Quick example

```typescript
// apps/my-app/ottabase/ottabase.config.ts
import { defineOttabaseConfig } from '@ottabase/config';

export default defineOttabaseConfig({
    appId: 'my-app',
    appName: 'My App',
    meta: { description: 'Invoices that send themselves.', companyName: 'Acme Inc.' },
    email: { from: 'hello@my-app.example' },
});
```

`appId` and `appName` are required. Everything else has a default. A key that does not exist gets a warning in the log.

> [!WARNING]
>
> Choose the `appId` before you have data, and keep it. It is stored with your users, files and settings, and rows with
> another id are not found.

The name and the tagline are what people see until the [brand kit](../brand-engine/README.md#what-a-kit-fills-in) has
its own.

## Read a setting

In the Worker, pass the `env`:

```typescript
import { getOttabaseConfig } from '../../ottabase/config.loader';

const { appName, features } = getOttabaseConfig(env);
```

In the browser there is no `env`, so it is the file alone:

```typescript
import { getOttabaseConfig } from '../../ottabase/config.loader';

export const title = getOttabaseConfig().meta.title;
```

## Change a setting without a deploy

An environment variable wins over the file. For a yes or no, write `true`, `1`, `yes` or `on`, or their opposites. A
value that means nothing is ignored, and the file decides.

Secrets are the other way round: they are only ever variables, and never in the file.

## Decide who may sign up, and how

These are under `features.authBehavior`:

| Setting                     | Meaning                                                                                                                                    | Default |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------- |
| `requireEmailVerified`      | Nobody gets in before they confirm their address                                                                                           | `false` |
| `disableCredentials`        | No passwords, only the other ways to sign in                                                                                               | `false` |
| `signupRole`                | What a new person is in the organization they get: `owner`, or `member` without an admin area                                              | `owner` |
| `oauthClaimsUnclaimedUsers` | Google or GitHub may open an account you made beforehand. Only while it has no password and no other sign-in, and the address is confirmed | `false` |

The first person is always the owner. The last two have no variable: the file decides.

## Reference

### Settings

| Setting                                          | Default               | Variable               |
| ------------------------------------------------ | --------------------- | ---------------------- |
| `appId`, `appName`                               | Required              | `APP_ID`, `APP_NAME`   |
| `meta.title`                                     | The name              | `APP_TITLE`            |
| `meta.description`                               | Empty                 | `APP_DESCRIPTION`      |
| `meta.keywords`                                  | Empty                 | `APP_KEYWORDS`         |
| `meta.author`                                    | Empty                 | `APP_AUTHOR`           |
| `meta.companyName`                               | Empty                 | `APP_COMPANY_NAME`     |
| `meta.logoUrl`                                   | `/logo.png`           | `APP_LOGO_URL`         |
| `meta.robots`                                    | `index, follow`       | `APP_ROBOTS`           |
| `meta.tagline`, for the footer and sign-in pages | Empty                 | None                   |
| `email.from`                                     | `noreply@example.com` | `EMAIL_FROM`           |
| `email.sesRegion`                                | `us-east-1`           | `AWS_REGION`           |
| `storage.prefix`, for what the browser stores    | `ottabase`            | `STORAGE_PREFIX`       |
| `ui.enforceGoogleFonts`                          | `true`                | `ENFORCE_GOOGLE_FONTS` |
| `features.spotlight.enabled`                     | `true`                | `SPOTLIGHT_ENABLED`    |
| `features.spotlight.shortcuts`                   | `['/']`               | None                   |
| `features.ottablog.mode`                         | `platform`            | None                   |

`requireEmailVerified` and `disableCredentials` have `AUTH_REQUIRE_EMAIL_VERIFIED` and `AUTH_DISABLE_CREDENTIALS`.
`features.ottaai` can be changed with `OTTAAI_MODE`, `OTTAAI_APP_SCOPE`, `OTTAAI_BYOK_ENABLED`,
`OTTAAI_ALLOW_ORG_CREDENTIALS`, `OTTAAI_RATE_LIMIT_PER_USER`, `OTTAAI_RATE_LIMIT_PER_ORG`, `OTTAAI_RATE_LIMIT_PER_APP`,
`OTTAAI_PLATFORM_PROVIDER`, `OTTAAI_PLATFORM_BILLING`, `OTTAAI_PLATFORM_MODEL` and `CFAI_GATEWAY_NAME`.

What the features mean is told where they belong: [referrals](../../docs/REFERRAL_SYSTEM.md#settings),
[`spotlight`](../spotlight/README.md), [`ottablog`](../ottablog/README.md) and [`ottaai`](../ottaai/README.md).

### Functions

| Function                            | Does                                                                               |
| ----------------------------------- | ---------------------------------------------------------------------------------- |
| `defineOttabaseConfig(settings)`    | Checks the settings and fills in the defaults. Throws without `appId` or `appName` |
| `resolveConfigWithEnv(config, env)` | Lays the variables over them. `getOttabaseConfig` uses it                          |

`createAppConfig` and `createStorageKey` belong to an older kind of settings. New code does not need them.

## Limits

- The browser has the values from when the app was built. A variable you set later reaches the Worker only.
- `features.pagination`, `features.crudHub` and `ui.debounceMs` can be set, but the web template does not read them.
