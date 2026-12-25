# Time zones

Store every moment in UTC, and show it in the reader's own time zone. This guide has the few functions that do both, and
the two or three places where dates go wrong.

They are in `@ottabase/utils/timezone`. The page `/demo/timezone` lets you try them.

## The short version

```typescript
import { formatDateForUser, toUTC } from '@ottabase/utils/timezone';

// Now
const createdAt = Date.now();

// What someone typed into a form: 15 January, 14:30, their time
const publishAt = toUTC('2027-01-15T14:30', 'America/New_York')?.getTime();

// On a page
const shown = formatDateForUser(publishAt);
```

- A moment is a number: milliseconds since 1970, in UTC. `Date.now()` already is one.
- A person's input has no zone until you say which. `toUTC` does that.
- `formatDateForUser` shows it in the reader's zone and language.

## Store a moment

In a table, use an integer. In the model, cast it, and you get a `Date` when you read it:

```typescript
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const eventsTable = sqliteTable('events', {
    id: text('id').primaryKey(),
    startsAt: integer('starts_at').notNull(),
});
```

```typescript
static casts = { startsAt: 'date' as const };
```

A birthday or a public holiday is not a moment. It is the same day everywhere, so keep it as text, such as `2027-01-15`,
and never convert it.

## Show a date

```typescript
formatDateForUser(moment); // Jan 15, 2027, 2:30 PM
formatDateForUser(moment, 'date'); // Jan 15, 2027
formatDateForUser(moment, 'time'); // 2:30 PM
formatDateForUser(moment, 'long'); // Friday, January 15, 2027 at 2:30 PM
relativeTime(moment); // 3 hours ago
```

These follow the reader's language too. In German, the first one is `15.01.2027, 14:30`. For a missing or broken date
they return an empty text, so a table never shows "Invalid Date".

In the app, `RelativeTime` from `@/components/RelativeTime` shows "3 hours ago" with the exact time on hover, and keeps
it right while the page is open.

### Whose zone is used

In the browser: the one in the person's profile, or the device's if they have not chosen. The app sets this up when the
session loads.

In the Worker there is no reader, so the answer is UTC. Pass the zone and the language when you write something for a
person there, such as a mail:

```typescript
import { User } from '@ottabase/ottaorm/models';
import { formatDateForUser } from '@ottabase/utils/timezone';

const user = await User.find(userId);
const when = formatDateForUser(startsAt, 'long', {
    timeZone: user?.get('timezone') ?? 'UTC',
    locale: user?.get('locale') ?? 'en',
});
```

Add the zone's name in a mail about an appointment, because people travel and forward it.

### A fixed format

When the format must not change with the reader, name it. The letters are those of
[date-fns](https://date-fns.org/docs/format):

```typescript
import { formatInUserTimezone } from '@ottabase/utils/timezone';

formatInUserTimezone(moment, 'yyyy-MM-dd HH:mm', 'America/New_York');
// 2027-01-15 14:30
formatInUserTimezone(moment, 'PPpp zzz', 'America/New_York');
// Jan 15, 2027, 2:30:00 PM EST
```

For common ones there are functions, always in English:

| Function                 | Result                    |
| ------------------------ | ------------------------- |
| `formatShortDate`        | Jan 15, 2027              |
| `formatShortDateTime`    | Jan 15, 2027 2:30 PM      |
| `formatLongDateTime`     | January 15, 2027 2:30 PM  |
| `formatFullDate`         | Friday, January 15, 2027  |
| `formatCompactDateTime`  | Fri, Jan 15, 2027 2:30 PM |
| `formatDateAtTime`       | Jan 15 at 2:30 PM         |
| `formatDayMonthDateTime` | 15-JAN-2027 2:30 PM       |
| `formatSlashDate`        | 15/Jan/2027               |
| `formatISODateTime`      | 2027-01-15 2:30 PM        |
| `formatTime12Hour`       | 2:30 PM                   |
| `formatTime24Hour`       | 14:30                     |

`formatISODateTime` is not ISO 8601, whatever its name says. For machines, use `toISOString()`.

## Read what someone typed

A date field gives you text such as `2027-01-15T14:30`, without a zone. Send the zone along, and convert on the server:

```typescript
import { isValidTimezone, toUTC } from '@ottabase/utils/timezone';

const zone = isValidTimezone(body.timeZone) ? body.timeZone : 'UTC';
const startsAt = toUTC(body.startsAt, zone)?.getTime();
if (!startsAt) return errorResponse('That date is not valid', 400);
```

In the browser, `getUserTimezone()` gives the zone to send. `parseInTimezone` does the same as `toUTC`, for text only.

> [!WARNING]
>
> Give `toUTC` text, not a `Date` or a number: those are moments already, and `toUTC` moves them. Text that ends in `Z`
> or `+02:00` names its own zone and comes back as the moment it says.

The [date pickers](../packages/ottadate/README.md) handle zones themselves and give you the moment. You need no
conversion after them.

## Let people choose

Their choice is `timezone` on the user, with `locale` next to it. Both are on the profile page, and
`PATCH /api/users/me` saves them. The server checks them. An empty value means "follow my device".

For a list of your own, `getTimezonesForSelect({ preferredTimezone })` returns every zone the browser knows, with the
preferred one first. `getCommonTimezones()` returns a short list.

## Work with zones

```typescript
import { convertTimezone, fromUTC, getTimezoneOffsetMinutes, isDST } from '@ottabase/utils/timezone';

getTimezoneOffsetMinutes('Asia/Kolkata'); // 330
isDST(Date.UTC(2027, 6, 1), 'America/New_York'); // true
```

`fromUTC`, `convertTimezone` and `nowInTimezone` return a `Date` whose hours read as local time. It is for showing on a
clock or a calendar, and no longer the same moment. Never store it.

## Where dates go wrong

- **An offset written by hand.** `-5` is New York in winter only. Use the zone's name, `America/New_York`.
- **An hour that does not exist.** When clocks go forward, 2:30 is skipped. `toUTC` still returns a moment, but not the
  one people expect. Do not schedule for that hour.
- **"Every day at nine".** Store the zone and the hour, not the next moment, or it moves when the clocks change.
- **`getHours()` in the Worker.** That is always UTC. Use `formatInUserTimezone(moment, 'H', zone)`.
- **"Today" on the server.** A day starts at a different moment for each person. Take their zone first.
- **Scheduled tasks.** [Cron](../packages/cron/README.md) runs in UTC, without exceptions.

## Test it

Fix the moment and name the zone. The test then passes on every computer:

```typescript
import { expect, it } from 'vitest';
import { toUTC } from '@ottabase/utils/timezone';

it('reads the time in the person’s zone', () => {
    const moment = toUTC('2027-01-15T14:30', 'America/New_York');
    expect(moment?.toISOString()).toBe('2027-01-15T19:30:00.000Z');
});
```

`setTimezoneConfig({ userTimezone })` and `setLocaleConfig({ userLocale })` set the reader for a test that shows dates.
