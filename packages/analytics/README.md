# @ottabase/analytics

Counts things that happen, such as page views, clicks and calls, in Cloudflare's Analytics Engine, and asks it for the
totals. Reach for it when you want numbers over time and do not want a database row for each event.

To record who changed what, use the [audit log](../audit/README.md). To count what a customer may use up, use
[`@ottabase/meter`](../meter/README.md).

## Install

Every app made from the `web` template has it. For another app:

```bash
pnpm --filter ./apps/my-app add "@ottabase/analytics@workspace:*"
```

An app from the template counts page views by itself, and shows the numbers under Admin > Growth > Analytics once
[two values are set](../../docs/CLOUDFLARE_CONFIGURATION_GUIDE.md#read-the-analytics). Writing needs only the binding:

```jsonc
{ "analytics_engine_datasets": [{ "binding": "OBCF_ANALYTICS_CORE", "dataset": "core_events" }] }
```

A dataset appears with its first event.

## Quick example

From a page, without any setup:

```typescript
navigator.sendBeacon('/api/analytics/track', JSON.stringify({ event: 'signup_click', metadata: ['/pricing'] }));
```

From the Worker, with what you know there:

```typescript
import { extractRequestContext, trackCoreEvent } from '@ottabase/analytics/track';
import { resolveVisitorId } from '@ottabase/analytics/identity';

trackCoreEvent({
    dataset: env.OBCF_ANALYTICS_CORE,
    event: 'export_made',
    appId: 'my-app',
    userId,
    visitorId: await resolveVisitorId(request),
    ...extractRequestContext(request),
    metadata: ['csv'],
});
```

It does not wait and never throws. Name events with letters, digits, dots, `-` and `_`: a name with anything else, such
as a space, is counted but cannot be asked for.

## Ask for the numbers

```typescript
import { queryEvents, queryFunnel, queryTopK, queryUniqueVisitors } from '@ottabase/analytics/query';

const config = { accountId: env.CLOUDFLARE_ACCOUNT_ID!, apiToken: env.CLOUDFLARE_ANALYTICS_API_TOKEN };

const perDay = await queryEvents(config, {
    dataset: 'core_events',
    indexFilter: 'page_view',
    groupBy: 'day',
    days: 30,
});
const countries = await queryTopK(config, { dataset: 'core_events', column: 'blob3', k: 10 });
const people = await queryUniqueVisitors(config, { dataset: 'core_events', days: 7 });
const funnel = await queryFunnel(config, {
    dataset: 'core_events',
    steps: [{ event: 'page_view' }, { event: 'signup_click', label: 'Clicked' }],
});
console.log(perDay.data, countries.data, people, funnel[1]?.conversionRate);
```

`data` is a list of `{ dimension, value }`. The name of the dataset is the one in `wrangler.jsonc`, not the binding, and
it may differ between environments.

A failed query throws an `AnalyticsQueryError` with a `status` and a `detail`. The status is 400 when the filter has a
character that is not allowed, and otherwise what Cloudflare answered.

For days on which nothing happened there is no row. [`fillTimeSeries`](../charts/README.md#prepare-the-data) adds them.

## Decide what a visitor is

Without cookies, a visitor is a hash of the IP address and the browser, which changes every week. So you can count
people, but you cannot follow one from week to week. People behind one address with the same browser count as one.

To use something else, set it once when the Worker starts:

```typescript
import { defaultVisitorIdResolver, setVisitorIdResolver } from '@ottabase/analytics/identity';

setVisitorIdResolver(async (request) => (await readUserId(request)) ?? defaultVisitorIdResolver(request));
```

## Keep a dataset of your own

A dataset has numbered places instead of names. Fill them in the same order every time:

```typescript
import { getRequestCountry, trackEvent } from '@ottabase/analytics/track';

trackEvent({
    dataset: env.OBCF_ANALYTICS_SHORTLINKS,
    index: shortCode,
    blobs: [getRequestCountry(request), request.headers.get('user-agent') ?? ''],
    doubles: [1],
});
```

`index` is what you filter by, `blobs` are texts and `doubles` are numbers. Put the country first, and
`groupBy: 'country'` works.

## Reference

### Entry points

| Import                         | Holds                                                                        |
| ------------------------------ | ---------------------------------------------------------------------------- |
| `@ottabase/analytics`          | All but the last two                                                         |
| `@ottabase/analytics/track`    | `trackCoreEvent`, `trackEvent`, `extractRequestContext`, `getRequestCountry` |
| `@ottabase/analytics/query`    | The queries, `buildAnalyticsQuery`, `validateAnalyticsConfig`                |
| `@ottabase/analytics/identity` | `resolveVisitorId`, `setVisitorIdResolver`, `fastVisitorHash`                |
| `@ottabase/analytics/server`   | `handleAnalyticsTrack`, the route below                                      |

### Where a core event keeps things

| Place               | Holds                          |
| ------------------- | ------------------------------ |
| `index1`            | The event's name               |
| `blob1`, `blob2`    | The app, the user              |
| `blob3`             | The country                    |
| `blob4`, `blob5`    | The browser, the page before   |
| `blob6`             | The visitor                    |
| `blob7` to `blob11` | `metadata`, five texts at most |
| `double1`           | `value`, 1 if you give none    |

### Options of `queryEvents`

| Option            | Meaning                                                                    | Default                 |
| ----------------- | -------------------------------------------------------------------------- | ----------------------- |
| `dataset`         | Which one                                                                  | Required                |
| `indexFilter`     | Only this event                                                            | All                     |
| `days`            | How far back, 1 to 90                                                      | 7                       |
| `groupBy`         | `index`, `country`, `visitor`, `hour`, `day`, `week`, `month`, or a column | `country`               |
| `aggregate`       | `SUM`, `COUNT`, `AVG`, `MIN` or `MAX`                                      | `SUM`                   |
| `aggregateColumn` | Which number                                                               | The count, or `double1` |
| `limit`           | Rows, 1000 at most                                                         | 100                     |
| `extraWhere`      | More SQL for the condition                                                 | None                    |

`groupBy: 'country'` reads `blob1`. For core events write `blob3`. For any other question,
`executeRawQuery(config, sql)` runs SQL.

> [!WARNING]
>
> `dataset`, `groupBy`, `aggregateColumn`, `extraWhere` and the `column` of `queryTopK` go into the SQL as they are.
> Never take them from a request.

### Routes

| Route                       | Who                     | Does                                    |
| --------------------------- | ----------------------- | --------------------------------------- |
| `POST /api/analytics/track` | Anybody                 | Counts `{ event, metadata, value }`     |
| `GET /api/analytics/core`   | Platform administrators | The numbers. `event`, `days`, `groupBy` |

`groupBy` is `event`, `country` or `day` here. An `event` that cannot be a filter gives `400 INVALID_FILTER`.

## Limits

- Cloudflare keeps events for three months, and nothing is stored from your own machine.
- When there is a lot, Cloudflare stores a sample. `SUM` allows for that; unique visitors are then too low.
- An event has no organization. Do not show these numbers to one of your customers as theirs.
- Anybody can send events to the track route. Do not bill by them.
- A funnel compares how often each event happened. It does not follow a person from one step to the next.
