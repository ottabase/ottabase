# @ottabase/alerts

Tells the people who run the app that something is wrong, by mail, Slack, Discord, Telegram, PagerDuty or a webhook. One
call raises an alert, and the package decides who hears it, how often, and when to try again.

It is not for your users. Use [`@ottabase/notifications`](../notifications/README.md) or
[`@ottabase/email`](../email/README.md) for them.

## Install

```bash
pnpm otta add alerts my-app
```

[`otta add`](../cli/README.md#add-a-package-to-an-app) writes the composition `ottabase/packages/alerts.ts`, the line in
the package list and the admin page. Then [run the migrations](../kernel/README.md#install-packages-in-an-app) to create
its tables and its scheduled tasks. otta-web and the `saas` preset already have it.

Press New channel under Admin > Observe > Alerts, or set `ALERTS_EMAIL_TO` to a list of addresses. With neither, alerts
are stored and written to the log.

From here on, every request that ends in a 5xx, every scheduled task that fails and every queue job that gives up raises
an alert by itself.

## Quick example

```typescript
import { alerts } from '../../ottabase/packages/alerts';

await alerts.raise(
    env,
    {
        source: 'app',
        kind: 'import.failed',
        severity: 'warning',
        title: 'The nightly import failed',
        body: 'The supplier answered 503 three times.',
        url: '/admin/imports',
        key: 'import:supplier-a',
    },
    { waitUntil: (work) => ctx.waitUntil(work) },
);
```

- `source` is who raises it, `kind` what happened. A channel can listen to some of them only.
- `severity` is `info`, `warning` (the default) or `critical`.
- `key` says which alerts are the same. Without one, the source, the kind and the title together are the key, so give
  one when the title changes.
- `url` may be a path in your app.
- Leave the last argument out in a scheduled task or a queue job. The call then waits until the alert is sent.

`raise` does not throw. It returns `{ id, suppressed, routed }`. An `id` of `null` that was not suppressed means the
alert could not be stored; the same alert goes out the next time you raise it.

## Say that it is over

Raise the same `key` with `status: 'resolved'` and the same severity. It goes to the same channels and closes the
incident in PagerDuty.

A change from broken to fine, or back, is always sent. The same state again within 30 minutes is only counted, and the
next alert tells how many there were. `cooldownMs` changes the 30 minutes, and `0` sends every one.

## Choose who hears what

| Channel   | Needs                              | Note                                     |
| --------- | ---------------------------------- | ---------------------------------------- |
| Email     | Up to 10 addresses                 | Goes through the app's own mail settings |
| Slack     | An incoming webhook URL            | `hooks.slack.com` only                   |
| Discord   | A channel's webhook URL            | Never mentions anybody                   |
| Telegram  | A bot token and a chat id          | Links have no preview                    |
| PagerDuty | An integration key (Events API v2) | Opens and closes incidents               |
| Webhook   | An `https` URL                     | [Signed](#receive-alerts-on-a-webhook)   |

Each channel has settings of its own:

- **How serious.** The least severity it takes.
- **From whom.** All sources, some (`blackbox`), or some kinds of one (`tower:app.unreachable`).
- **When.** At once, at most 30 an hour with the rest in one summary, or once a day at an hour you choose, in UTC.

A `critical` alert skips the limit and the daily digest. A message that could not be sent is tried again after 1, 5, 15
and 60 minutes. A refusal that will not change, such as a deleted webhook, is not.

The page shows every alert with where it went, sends a test, and sends a failed one again.

## Raise alerts from a package

A package takes the engine as an option, so that it also works without:

```typescript
import type { AlertSink } from '@ottabase/alerts';

export interface FeedOptions<Env> {
    alerts?: AlertSink<Env>;
}

export async function reportEmptyFeed<Env>(env: Env, options: FeedOptions<Env>) {
    if (!options.alerts) return console.warn('The feed is empty');
    await options.alerts.raise(env, { source: 'feed', kind: 'feed.empty', title: 'The feed is empty' });
}
```

The app passes its one engine in the package's composition: `createFeedPackage({ alerts })`.

## Raise alerts from outside

Set `ALERTS_INGEST_TOKEN`, at least 24 characters, and CI or another server can raise one:

```bash
curl -X POST https://app.example.com/api/alerts/ingest \
  -H "Authorization: Bearer $ALERTS_INGEST_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"title":"Deploy failed","kind":"ci.failed","severity":"critical","key":"deploy"}'
```

The source is `external`. Send `"status":"resolved"` with the same key when it is fixed. A body is 16 KB at most.

## Receive alerts on a webhook

```text
X-Ottabase-Event: alert.firing, alert.resolved, alerts.digest or alerts.held
X-Ottabase-Delivery: <id>
X-Ottabase-Signature: t=<seconds>,v1=<signature>
```

The body is JSON: `type`, `app`, `deliveryId` and `alert`. Check the signature with the secret that the page showed
once, when you made the channel:

```typescript
import { verifySignatureHeader } from '@ottabase/utils/hmac-signature';

const body = await request.text();
const signature = request.headers.get('X-Ottabase-Signature');
if (!(await verifySignatureHeader(secret, body, signature))) return new Response(null, { status: 401 });
```

## Unhandled errors

One bug raises one alert an hour, however often it strikes. Numbers and ids in the message are ignored when the package
compares them, and private data is removed before anything is stored.

An alert that could not be stored does not use up its hour: the next time the error strikes it is tried again. After
three failures in a row, each Worker instance waits a minute before it tries another.

The alert names the route, not the address: every part of the path that is not a plain word of the route (an id, a file
name, a secret in a webhook's address) reads `*`, as in `POST /api/email/hooks/ses/*`. Of the error it carries the first
line of the message and the lines of the stack that name a place, so the values of a failed query stay out.

`reportErrors: false` in the composition turns this off. otta-web turns it off by itself when Blackbox, the error
tracker of Ottabase Pro, is installed.

## Reference

### Entry points

| Import                    | Holds                                                         |
| ------------------------- | ------------------------------------------------------------- |
| `@ottabase/alerts`        | `createAlerts`, `createAlertsPackage`, `AlertSink`, the types |
| `@ottabase/alerts/schema` | The tables                                                    |
| `@ottabase/alerts/react`  | `AlertsConsole`, the admin page                               |

### Options

`createAlerts` takes `appId` and `secret`, and optionally `appName`, `baseUrl`, `email`, `emailTo`, `ingestToken` and
`cooldownMs`. Most are functions of `env`.

`createAlertsPackage` takes `alerts` and `resolveCaller`, and optionally:

| Option                           | Meaning                                                   | Default                 |
| -------------------------------- | --------------------------------------------------------- | ----------------------- |
| `reportErrors`                   | Raise unhandled errors. A boolean, or a function of `env` | `true`                  |
| `retentionDays`                  | How long alerts are kept                                  | 30                      |
| `rateLimit`                      | A guard in front of `/ingest`. otta-web passes its own    | None                    |
| `requireAdmin`                   | Who may use the page                                      | Platform administrators |
| `basePath`                       | Where the routes are                                      | `/api/alerts`           |
| `sweepSchedule`, `pruneSchedule` | When the scheduled tasks run                              | See below               |

### Environment

| Name                  | Meaning                                                               |
| --------------------- | --------------------------------------------------------------------- |
| `ALERTS_EMAIL_TO`     | Addresses, separated by commas, that get every alert                  |
| `ALERTS_SECRET`       | Encrypts the channels' addresses and keys. `AUTH_SECRET` when not set |
| `ALERTS_INGEST_TOKEN` | Opens `/ingest`                                                       |

### Tables

`alert_channels`, `alert_events`, `alert_deliveries` and `alert_keys`. They have no row-level security: only the routes
below read them.

### Routes

Under `/api/alerts`, for platform administrators, except `POST /ingest`:

```text
GET    /channels            POST   /channels
PATCH  /channels/:id        DELETE /channels/:id
POST   /channels/:id/test   POST   /deliveries/:id/retry
GET    /alerts              GET    /summary
```

### Scheduled tasks

| Task           | Runs            | Does                                           |
| -------------- | --------------- | ---------------------------------------------- |
| `alerts:sweep` | Every 5 minutes | Tries again, sends summaries and daily digests |
| `alerts:prune` | Daily at 04:20  | Deletes what is older than `retentionDays`     |

## Limits

- If you change the secret, the channels cannot be read any more. The page says so, and you enter each one again.
- There are no quiet hours, no templates and no SMS. Microsoft Teams works through a webhook channel and Power Automate.
- Alerts belong to the whole app. An organization cannot have its own.
