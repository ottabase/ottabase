# @ottabase/fleet

Lets another program ask an app how it is: which packages and versions it runs, whether its health checks pass, how its
scheduled tasks went, when it was last backed up, how many users it has. Reach for it when you run several apps and want
to see them in one place.

This is the half inside each app. The board that watches them, Tower, is part of
[Ottabase Pro](../../docs/PREMIUM_PACKAGES.md#ottabase-pro). You can also read the report from a script of your own.

## Install

```bash
pnpm otta add fleet my-app
```

[`otta add`](../cli/README.md#add-a-package-to-an-app) writes the composition `ottabase/packages/fleet.ts` and the line
in the package list. otta-web and otta-worker already have it. It has no tables.

Then give the app a token, any long random text:

```bash
wrangler secret put FLEET_TOKEN --env production
```

## Quick example

```bash
curl -H "Authorization: Bearer $FLEET_TOKEN" https://app.example.com/api/fleet/report
```

```json
{
    "data": {
        "app": "my-app",
        "environment": "production",
        "version": { "id": "9f2c…", "tag": "abc1234", "createdAt": "2026-10-29T10:00:00Z" },
        "takenAt": 1792584000000,
        "packages": [{ "key": "vault", "name": "Vault", "version": "1.0.0" }],
        "health": { "ok": true, "checks": [{ "package": "core", "name": "env:OBCF_D1", "ok": true }] },
        "tasks": [
            {
                "name": "Nightly backup",
                "task": "vault:backup",
                "isActive": true,
                "schedule": "23 2 * * *",
                "nextRunAt": 1792635780000,
                "lastStatus": "success",
                "lastRunAt": 1792549391000,
                "lastError": null,
                "failCount": 0
            }
        ],
        "backup": { "id": "20261016T022300Z-3f9a", "createdAt": "2026-10-16T02:23:00.000Z" },
        "users": { "total": 1280, "last24h": 12 },
        "icon": "https://cdn.example.com/brand/icon.png",
        "canInit": false,
        "errors": []
    }
}
```

An active task whose `nextRunAt` is well in the past is not being started any more. Times are in milliseconds, schedules
in UTC. A report from an older app has no `schedule` and no `nextRunAt`. A paid package also has `premium`, with the
state of its license.

## Judge a report

```typescript
import { summarize, type FleetReport } from '@ottabase/fleet';

const answer = await fetch('https://app.example.com/api/fleet/report?users=0', {
    headers: { Authorization: `Bearer ${env.FLEET_TOKEN}` },
});
const { data } = (await answer.json()) as { data: FleetReport };
console.log(summarize(data).status);
```

`ok` turns to `degraded` when a health check fails, or when the last run of an active task did.

`users=0` leaves out the count, which reads the whole table. When you ask every few minutes, ask for it once an hour.

## Say more in the report

```typescript
import { createFleetPackage } from '@ottabase/fleet';
import { readDeploymentVersion } from '@ottabase/kernel';
import { getOttabaseConfig } from '../config.loader';
import { vault } from './vault';

export const fleetPackage = createFleetPackage<CloudflareEnv>({
    appId: (env) => getOttabaseConfig(env).appId,
    environment: (env) => env.ENVIRONMENT || 'development',
    version: (env) => readDeploymentVersion(env.OBCF_VERSION),
    sources: { backup: async (env) => (await vault.list(env, 1))[0] ?? null },
});
```

`version` needs `"version_metadata": { "binding": "OBCF_VERSION" }` in each `env` block of `wrangler.jsonc`, which the
template has. The tag is the commit, when CI deployed it.

## Reference

### Options

| Option                           | Meaning                                          | Default              |
| -------------------------------- | ------------------------------------------------ | -------------------- |
| `appId`                          | The name in the report, and whose tasks to list  | Required             |
| `environment`                    | Such as `production`                             | `unknown`            |
| `version`                        | Which build this is                              | None                 |
| `token`                          | The token to expect                              | `env.FLEET_TOKEN`    |
| `sources.backup`, `sources.icon` | The newest backup, and the app's icon            | None                 |
| `sources.tasks`, `sources.users` | Other ways to list the tasks and count the users | The app's own tables |
| `licenses`                       | The licenses of paid packages                    | None                 |
| `init`                           | What `POST /init` runs                           | None                 |
| `basePath`                       | Where the routes are                             | `/api/fleet`         |

### Routes

| Route                   | Does                                                              |
| ----------------------- | ----------------------------------------------------------------- |
| `GET /api/fleet/report` | The report. 503 when the app has no token, 401 for a wrong one    |
| `POST /api/fleet/init`  | Runs `init`, or answers 501. In otta-worker it creates the tables |

The health check is `fleet:token`. It says whether there is a token.

## Limits

- Whoever has the token can read the whole report, and run `init` where there is one. Nothing else.
- A part that cannot be read is named in `errors`, and the rest is still there.
- The report says how things are now. To keep a history, store it yourself.
