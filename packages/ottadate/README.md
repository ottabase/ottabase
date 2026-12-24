# @ottabase/ottadate

This package has the date pickers: a day, a range, a date with a time, and dates people only half remember, such as
"early 1990s" or "summer 1998". Use it wherever someone chooses a date; for a plain day in a form, the `Calendar` of
[`@ottabase/ui`](../ui/README.md) or a native date input may be enough.

```tsx
import { DatePicker } from '@ottabase/ottadate/react';
import '@ottabase/ottadate/styles.css';
import { useState } from 'react';

export function DueDate() {
    const [due, setDue] = useState<number | string | Date | null>(null);
    return (
        <>
            <label htmlFor="due">Due date</label>
            <DatePicker id="due" name="due" value={due} onChange={setDue} />
        </>
    );
}
```

To install it, add `"@ottabase/ottadate": "workspace:*"` to your app, and import the stylesheet once. The pickers are
plain DOM code, so they also work [without React](#use-it-without-react). Try them at `/demo/ottadate`.

## Know what you get

Values are Unix time **in seconds**, in UTC. People see and choose dates in their own time zone. Set `timestampFormat`
to `iso` for a string or `date` for a `Date`, and `timezone` to a name such as `Asia/Kolkata` to fix the zone.

- `Date.now()` is in milliseconds. Divide it by 1000 before you pass it in.
- A day from the calendar is midnight at the start of that day, in the person's time zone. The Today button gives the
  present moment.
- **The end of a range is the start of its last day** when people pick it in the calendar. Compare with the end of that
  day, and nothing of it is missed. The ready-made ranges end at 23:59:59 instead.

## Pick a range

```tsx
import { getDefaultRangePresets, type DateRange } from '@ottabase/ottadate';
import { DateRangePicker } from '@ottabase/ottadate/react';
import { useState } from 'react';

const presets = getDefaultRangePresets(); // once, not on every render

export function ReportRange() {
    const [range, setRange] = useState<DateRange>({ start: null, end: null });
    return <DateRangePicker aria-label="Period" presets={presets} value={range} onChange={setRange} />;
}
```

With `presets`, people see a list of ready-made ranges beside the calendars, and the choice counts when they press
Apply. Without it, the second day they press is enough. A double click picks one day, unless `allowSameDay` is `false`.

The default list runs from Today to Last 12 months. A preset of your own is
`{ label, range: () => ({ start: Date, end: Date }) }`.

## Pick a date and a time

```tsx
<DateTimePicker aria-label="Starts at" minuteStep={15} value={startsAt} onChange={setStartsAt} />
```

People drag along the day or type the time. The arrow keys move the minutes by `minuteStep`. Dragging moves by a quarter
of an hour, or by `minuteStep` if that is more. `showSeconds` adds seconds. `use12Hour` starts with AM and PM, and
people can switch.

## Pick a date someone half remembers

```tsx
import type { FuzzyDateTime } from '@ottabase/ottadate';
import { FuzzyDateTimePicker } from '@ottabase/ottadate/react';

export function WhenWasIt({ value, onChange }: Props) {
    return (
        <FuzzyDateTimePicker
            aria-label="When was it?"
            resolutions={['decade', 'year', 'month', 'day']}
            value={value}
            onChange={onChange}
        />
    );
}
```

People go as deep as they remember: a decade, a year, a month, a day, a time. At each step they can stop, or say early,
mid or late, a season, or a part of the day. Roughly marks the answer as uncertain. They can also type "late may 2010".
Every change counts at once. `FuzzyDateTimeCompact` gives the same value from a row of selects, for a tight form.

| Option             | Default            | What it does                                                      |
| ------------------ | ------------------ | ----------------------------------------------------------------- |
| `resolutions`      | `year` to `second` | How coarse and how fine it goes. The coarsest is always filled in |
| `parts`            | `true`             | Offers early, summer, evening and so on                           |
| `allowApproximate` | `true`             | Offers Roughly                                                    |
| `quickEntry`       | `true`             | The field to type in. Only in the full picker                     |
| `hemisphere`       | `north`            | When the seasons are                                              |
| `formatLabel`      |                    | Your own words, from everything but the label                     |

The value is a `FuzzyDateTime`:

| Field                | What it is                            |
| -------------------- | ------------------------------------- |
| `label`              | "Late May 2010", ready to show        |
| `earliest`, `latest` | The first and last second it can mean |
| `timestamp`          | Where to sort it                      |
| `resolution`, `part` | How exact it is: `month` and `late`   |
| `approximate`        | Whether it is rough                   |

A fuzzy date has no time zone. What people say is kept as if it were UTC, so it reads the same everywhere.

### Find and store fuzzy dates

To find everything in a period, look for an overlap: `earliest` is not after its end, and `latest` is not before its
start. To keep the value in one column, turn it into a short text and back:

```typescript
import { decodeFuzzyDateTime, encodeFuzzyDateTime } from '@ottabase/ottadate/fuzzy';

const text = encodeFuzzyDateTime(value); // '2010-05:late'
const back = decodeFuzzyDateTime(text); // the full value, or null if the text is not one
```

| Label                        | Text                | From and to                                 |
| ---------------------------- | ------------------- | ------------------------------------------- |
| Sometime in the 1990s        | `199X`              | 1990 to 1999                                |
| Early 1990s                  | `199X:early`        | 1990 to 1993                                |
| Summer 1998                  | `1998:summer`       | June to August. South: December to February |
| Winter 1998                  | `1998:winter`       | December 1998 to February 1999              |
| Around 1996                  | `1996~`             | 1995 to 1997                                |
| Late May 2010                | `2010-05:late`      | 21 to 31 May                                |
| Night of May 21, 2010        | `2010-05-21:night`  | 21:00 to 23:59                              |
| Around 14:30 on May 21, 2010 | `2010-05-21T14:30~` | 14:15 to 14:45                              |

Early, mid and late are the years 0 to 3, 4 to 6 and 7 to 9 of a decade. In a year they are four months each. In a month
they are the days 1 to 10, 11 to 20 and the rest. Morning starts at 5, afternoon at 12, evening at 17 and night at 21.

### Read a date from text

```typescript
import { parseFuzzyInput } from '@ottabase/ottadate/parse';

parseFuzzyInput('early 90s'); // Early 1990s
parseFuzzyInput('1996ish'); // Around 1996
parseFuzzyInput('21 july 2026 9pm'); // July 21, 2026 at 21:00
parseFuzzyInput('two months ago'); // that month
parseFuzzyInput('next friday 9pm'); // the first Friday after today
parseFuzzyInput('friday'); // null, because it does not say which
```

It reads English only and never guesses: a word it does not know gives `null`. "98" is 1998, and "may 10" is a day of
this year. Pass `{ now }` to fix today in a test.

## Shared options

Every picker takes these, as props or as options:

| Option                        | Default            | What it does                                                         |
| ----------------------------- | ------------------ | -------------------------------------------------------------------- |
| `value`, `onChange`           |                    | The chosen date                                                      |
| `minDate`, `maxDate`          |                    | The first and last day that can be chosen, in seconds or as a `Date` |
| `timezone`, `timestampFormat` | `auto`, `unix`     | See [Know what you get](#know-what-you-get)                          |
| `locale`                      | `en-US`            | The language of months, weekdays and dates                           |
| `firstDayOfWeek`              | 1                  | 1 for Monday, 0 for Sunday                                           |
| `displayFormat`               | As the locale does | A `date-fns` pattern such as `d MMM yyyy`                            |
| `inline`                      | `false`            | Always visible, without a field                                      |
| `placeholder`, `disabled`     |                    | As on any field                                                      |

In React there are also `className`, `name` for an ordinary form post, and `id` and the `aria-` attributes, which go to
the button. Leave `value` out and the picker keeps its own. Changing `timezone`, `inline`, `minDate` or `maxDate`
rebuilds the picker.

## Use it without React

```typescript
import { OttaDate } from '@ottabase/ottadate';
import '@ottabase/ottadate/styles.css';

const picker = OttaDate.createDatePicker(document.getElementById('due')!, {
    value: 1704067200, // 1 January 2024
    onChange: (seconds) => console.log(seconds),
});

picker.setOptions({ disabled: true });
picker.destroy(); // removes it and its listeners
```

The others are `createDateRangePicker`, `createDateTimePicker`, `createFuzzyDateTimePicker` and
`createFuzzyDateTimeCompact`. Each returns `open`, `close`, `toggle`, `isOpen`, `setValue`, `getValue`, `setOptions`,
`destroy` and its `element`.

| Import                     | What it holds                                                                           |
| -------------------------- | --------------------------------------------------------------------------------------- |
| `@ottabase/ottadate`       | The pickers and everything below, without React                                         |
| `@ottabase/ottadate/react` | The React components                                                                    |
| `@ottabase/ottadate/core`  | Converting and formatting dates. Safe on a server                                       |
| `@ottabase/ottadate/fuzzy` | Fuzzy dates, and `createFuzzySelection` to build a picker of your own. Safe on a server |
| `@ottabase/ottadate/parse` | `parseFuzzyInput`. Safe on a server                                                     |

## Change how it looks

The pickers take their colours, corners and fonts from the app's theme, in light and dark. To differ, set variables on
`.ottadate` or on something around it:

```css
.booking .ottadate {
    --od-primary: hsl(217 91% 60%);
    --od-radius: 0.25rem;
    --od-cell: 2.5rem;
}
```

The others start with `--od-` too, and stand at the top of `src/styles/ottadate.css`.

## Keyboard

Arrow keys walk the days, Home and End go to the ends of the week, and Page Up and Page Down change the month, or the
year with Shift. Escape closes only the picker and returns to its field. So does Tab when it leaves the panel, and what
was not applied is not kept. The arrows walk the months and years too.

## Limits

- The words on the buttons, and the questions of the fuzzy pickers, are English. Only dates follow `locale`.
- The panel opens above everything else, so a scrolling box does not cut it off. A browser without the `popover`
  attribute can still do that.
- With `inline`, `open()` and `close()` do nothing.
