# @ottabase/charts

Draws charts as SVG in the app's own colours: lines, bars, donuts, heatmaps, funnels, flows and more. Reach for it
whenever a page shows numbers, from a small line in a tile to 50,000 rows.

In otta-web every chart is at `/demo/charts`, with its code.

## Install

Every app made from the `web` template has it. For another app:

```bash
pnpm --filter ./apps/my-app add "@ottabase/charts@workspace:*"
```

There, let Tailwind read the package too:

```css
/* src/styles/globals.css */
@source '../../../../packages/charts/src';
```

## Quick example

```tsx
import { dateFormatter } from '@ottabase/charts';
import { LineChart } from '@ottabase/charts/react';

const data = [
    { day: '2026-10-23', requests: 182, jobs: 60 },
    { day: '2026-10-24', requests: 204, jobs: 72 },
    { day: '2026-10-25', requests: 171, jobs: 58 },
];

export const Traffic = () => (
    <LineChart
        data={data}
        index="day"
        series={[
            { key: 'requests', label: 'Requests' },
            { key: 'jobs', label: 'Queue jobs' },
        ]}
        indexFormatter={dateFormatter('day')}
        title="Requests and queue jobs"
    />
);
```

`index` is the column along the bottom, and each of the `series` is a column to draw. The chart fills the width it is
given. Always give a `title`: it is the chart's name for a screen reader.

## Choose a chart

| Question                          | Component                    | Good to know                              |
| --------------------------------- | ---------------------------- | ----------------------------------------- |
| How is it going over time?        | `LineChart`, `AreaChart`     | `Sparkline` when there is little room     |
| How do things compare?            | `BarChart`                   | `orientation="horizontal"` for long names |
| Two units over the same time?     | `ComboChart`                 | Put the second on `axis: 'right'`         |
| Do two measures go together?      | `ScatterChart`               | `size` makes it a bubble chart            |
| How do a few things score?        | `RadarChart`                 | Best with 3 to 12 axes                    |
| What is it made of?               | `DonutChart`, `CategoryBar`  | Up to eight parts                         |
| What is it made of, many parts?   | `TreemapChart`               | `groupBy` makes blocks                    |
| How did we get from start to end? | `WaterfallChart`             | Each bar starts where the last one ended  |
| Where do people drop off?         | `FunnelChart`                | `variant="flow"` splits it by channel     |
| What goes where?                  | `SankeyChart`                | Nodes, and links with a value             |
| What is at the top?               | `BarList`                    | A table you can compare at a glance       |
| When is it busy?                  | `Heatmap`, `CalendarHeatmap` | Hours by weekday, or one cell a day       |
| Was it up?                        | `Tracker`                    | One bar for each period                   |
| How full is it?                   | `ProgressCircle`             | A quota or a goal                         |
| Did it change?                    | `Delta`                      | An arrow and a percentage                 |

## Draw lines, areas and bars

`LineChart`, `AreaChart`, `BarChart` and `ComboChart` take the [same props](#props-of-line-area-bar-and-combo-charts).

```tsx
import { currencyFormatter } from '@ottabase/charts';
import { BarChart, ComboChart } from '@ottabase/charts/react';

export const Jobs = () => (
    <BarChart
        data={jobs}
        index="day"
        series={[
            { key: 'succeeded', label: 'Succeeded', color: 'success' },
            { key: 'failed', label: 'Failed', color: 'danger' },
        ]}
        stack="stacked"
        referenceLines={[{ value: 200, label: 'Capacity' }]}
        annotations={[{ index: '2026-10-24', label: 'v2.4', color: 'info' }]}
    />
);

export const Revenue = () => (
    <ComboChart
        data={signups}
        index="day"
        series={['signups', { key: 'revenue', label: 'Revenue', type: 'line', axis: 'right' }]}
        rightAxis={{ valueFormatter: currencyFormatter('USD', true), title: 'Revenue' }}
    />
);
```

With more than one series the chart names them itself: at the end of each line where there is room, or as keys over the
plot. A click on a name hides that series.

### Let people pick from it

```tsx
import { BarChart } from '@ottabase/charts/react';

export const Pick = () => (
    <BarChart
        data={jobs}
        index="day"
        series={['succeeded']}
        onValueClick={({ row }) => openDay(row.day)}
        onRangeSelect={({ rows }) => setSelection(rows)}
    />
);
```

`onRangeSelect` is a drag across the chart, or Shift with the arrow keys and then Enter. `onActiveChange` tells you
which row is being read, for a figure beside the chart that follows.

## Choose the colours

A `color` is one of these:

- A number from 1 to 8, for one of the theme's eight chart colours. Without a `color`, a series takes the next free one.
- A tone, when it has a meaning: `success`, `warning`, `danger`, `info` or `smoke`.
- Any CSS colour.

After eight, everything has colour 8, a grey. Put the small ones together with `groupOther` first. To change the eight,
set `chart-1` to `chart-8` in the [brand](../brand-engine/README.md#write-a-theme).

Marks are cut out of a card. On another background, say so on an element around the chart:
`style={{ '--chart-surface': 'hsl(var(--muted))' }}`.

## Show what something is made of

```tsx
import { CategoryBar, DonutChart, ProgressCircle, TreemapChart } from '@ottabase/charts/react';

export const Storage = () => (
    <>
        <DonutChart
            data={[
                { name: 'Active', value: 9 },
                { name: 'Expired', value: 1 },
            ]}
            colors={{ Active: 'success', Expired: 'danger' }}
            label="licenses"
        />
        <CategoryBar
            data={[
                { name: 'Images', value: 18 },
                { name: 'Video', value: 11 },
            ]}
            total={50}
            marker={{ value: 45, label: 'Soft limit' }}
        />
        <TreemapChart data={buckets} index="bucket" category="gb" groupBy="team" />
        <ProgressCircle value={38} max={50} title="Storage used" />
    </>
);
```

- The middle of a donut shows the total, or the part under the pointer. A pie has no middle, so it has a tooltip.
- In a `CategoryBar`, a `total` larger than the sum leaves the rest empty.
- A `ProgressCircle` past its `max` stays full and goes on counting: 120%.

## Show steps and flows

```tsx
import { FunnelChart, SankeyChart, WaterfallChart } from '@ottabase/charts/react';

export const Steps = () => (
    <>
        <FunnelChart
            data={[
                { name: 'Visited', value: 12400 },
                { name: 'Signed up', value: 3100 },
            ]}
        />
        <FunnelChart
            variant="flow"
            series={['direct', 'ads']}
            data={[
                { name: 'Seen', breakdown: { direct: 6000, ads: 4100 } },
                { name: 'Bought', breakdown: { direct: 720, ads: 80 } },
            ]}
        />
        <WaterfallChart
            index="step"
            totalKey="total"
            totalLabel="1 November"
            data={[
                { step: '1 October', value: 48200, total: true },
                { step: 'New', value: 6400 },
                { step: 'Lost', value: -2640 },
            ]}
        />
        <SankeyChart
            data={{
                nodes: [{ name: 'Search' }, { name: 'Pricing' }, { name: 'Signed up' }],
                links: [
                    { source: 'Search', target: 'Pricing', value: 3200 },
                    { source: 'Pricing', target: 'Signed up', value: 1900 },
                ],
            }}
        />
    </>
);
```

- A funnel's steps go from the largest to the smallest. It prints each step's share of the one before; a flow prints the
  share of the first step.
- In a waterfall each value is a change. A row with `totalKey` set is a total that stands on zero, and the first one is
  where you start. For costs, where up is bad, pass `colors={{ increase: 'danger', decrease: 'success' }}`.
- A Sankey chart cannot show a circle. A link that closes one is left out.

## Compare points and profiles

```tsx
import { RadarChart, ScatterChart } from '@ottabase/charts/react';

export const Compare = () => (
    <>
        <ScatterChart data={requests} x="kb" y="ms" groupBy="region" xTitle="Size (KB)" yTitle="Time (ms)" />
        <ScatterChart data={accounts} x="seats" y="spend" size="usage" groupBy="plan" label="name" />
        <RadarChart data={plans} index="feature" series={['starter', 'pro']} maxValue={100} />
    </>
);
```

The axes of a scatter chart need not begin at zero. Pin them with `xMinValue`, `xMaxValue`, `minValue` and `maxValue`.
Each group has a colour and a shape. `label` names a point in the tooltip.

## Rank, and show when

```tsx
import { BarList, CalendarHeatmap, Heatmap } from '@ottabase/charts/react';

export const Rank = () => (
    <>
        <BarList labels={['Page', 'Visits']} showPercent data={pages} onSelect={(page) => filterBy(page.name)} />
        <Heatmap data={hourly} x="hour" y="day" xDomain={hours} yDomain={weekdays} />
        <CalendarHeatmap data={activity} unit="events" />
    </>
);
```

`Heatmap` takes one row for each cell. `xDomain` and `yDomain` set the order and fill in what is missing: a cell without
a reading is an outline, and a zero has the palest colour. `valueLabel` names the value in the tooltip.
`CalendarHeatmap` takes rows with `date` and `value`.

## Put a small one in a tile

```tsx
import { Delta, Sparkline, Tracker } from '@ottabase/charts/react';
import { Stat } from '@ottabase/ui';

export const Tiles = () => (
    <>
        <Stat label="Requests" value="1.2K" foot={<Delta current={1240} previous={1100} />} />
        <Sparkline data={[3, 5, 4, 8, 7, 9]} title="Requests, last six days" />
        <Tracker
            data={[
                { color: 'success', tooltip: '24 October', detail: 'Up all day' },
                { color: 'danger', tooltip: '25 October', detail: 'Down for 42 minutes' },
            ]}
        />
    </>
);
```

Use `invert` on `Delta` when down is good, such as errors. When there are more periods than fit, several share one bar
of the `Tracker`, and it shows the worst of them. In a long list, turn the drawing off with `animate={false}`.

## Prepare the data

A query gives you only the days on which something happened. Fill in the others, or they are missing from the chart:

```typescript
import { fillTimeSeries, groupOther, pivot } from '@ottabase/charts';

const daily = fillTimeSeries(rows, { index: 'day', step: 'day', fill: { clicks: 0 } });
const { data, keys } = pivot(rows, { index: 'day', column: 'country', value: 'clicks' });
const top = groupOther(countries, 7);
```

`pivot` turns one row for each day and country into one row for each day, and gives you the `series` as `keys`.
`groupOther` keeps the largest and adds up the rest. Times without a zone are read as UTC.

## Save a chart or its numbers

```typescript
import { toCsv } from '@ottabase/charts';
import { copyText, downloadText, exportChart } from '@ottabase/charts/react';

await exportChart(element, { format: 'png', filename: 'signups' });
downloadText(toCsv(rows, [{ key: 'day', label: 'Day' }, { key: 'signups' }]), 'signups.csv');
await copyText(toCsv(rows));
```

`element` is any element around the chart. The picture has the title and the names of the series on it, so it can stand
alone.

## Draw without React

`@ottabase/charts` has no DOM and no React. It gives you positions and SVG paths, for a Worker, a native app or a chart
of your own:

```typescript
import { computeCartesian, resolveSeries } from '@ottabase/charts';

const layout = computeCartesian({
    data: [
        { day: 'Mon', a: 3 },
        { day: 'Tue', a: 5 },
    ],
    index: 'day',
    series: resolveSeries(['a'], 'line'),
    width: 320,
    height: 160,
});
console.log(layout.series[0]?.line, layout.yTicks, layout.xTicks);
```

The others are `computeDonut`, `computeFunnel`, `computeFlowFunnel`, `computeSankey`, `computeHeatmap`,
`computeCalendar`, `computeTreemap`, `computeRadar`, `computeWaterfall` and `computeScatter`.

## Reference

### Entry points

| Import                   | Holds                                              |
| ------------------------ | -------------------------------------------------- |
| `@ottabase/charts`       | Data, formats and geometry. Runs anywhere          |
| `@ottabase/charts/react` | The charts, the parts they are made of, and saving |

### Props of line, area, bar and combo charts

`data`, `index` and `series` are required. A series is a column, or `{ key, label, color, type, axis }`.

| Prop                                 | Meaning                                                                        | Default            |
| ------------------------------------ | ------------------------------------------------------------------------------ | ------------------ |
| `height`, `width`                    | Pixels                                                                         | 240, full width    |
| `orientation`                        | `vertical`, or `horizontal` for bars that go sideways                          | `vertical`         |
| `stack`                              | `none`, `stacked`, or `percent` for shares                                     | `none`             |
| `curve`                              | `linear`, `monotone` (smooth) or `step`                                        | `linear`           |
| `connectNulls`                       | Draws through missing values instead of a faint dotted line                    | `false`            |
| `valueFormatter`                     | How numbers look                                                               | Short: 12.4K       |
| `indexFormatter`                     | How the names along the bottom look. A name several rows share is written once | As they are        |
| `rightAxis`                          | `valueFormatter`, `title`, `minValue`, `maxValue` of the second axis           | None               |
| `xTitle`, `yTitle`                   | Names of the axes                                                              | None               |
| `minValue`, `maxValue`               | Where the axis ends                                                            | From the data      |
| `autoMinValue`                       | Starts a line at its lowest value instead of zero                              | `false`            |
| `indexTickFormatter`                 | Shorter names for the axis alone: months under a year of days                  | `indexFormatter`   |
| `yTickCount`                         | About how many lines the grid has                                              | 4                  |
| `yTicks`                             | The left axis' lines exactly, for a scale not counted in tens: `[0, 6, 12]`    | Round numbers      |
| `showXAxis`, `showYAxis`, `showGrid` | Whether they are there                                                         | `true`             |
| `dots`                               | Dots on a line: `none`, `last` or `all`                                        | `last`             |
| `showValues`                         | Prints the values that have room, or only the `last`                           | `false`            |
| `referenceLines`                     | `{ value, label, color, axis }`, a dashed line                                 | None               |
| `referenceAreas`                     | `{ from, to, label }`, a shaded part                                           | None               |
| `annotations`                        | `{ index, label, color }`, a mark at a row                                     | None               |
| `showLegend`                         | Names the series                                                               | With more than one |
| `legendPosition`                     | `auto`, `top` or `bottom`                                                      | `auto`             |
| `showTooltip`, `renderTooltip`       | The box beside the pointer, and your own content for it (`null`: no box)       | `true`             |
| `onValueClick`                       | A row was chosen: `{ row, index }`                                             | None               |
| `onActiveChange`                     | A row is being read, or `null`                                                 | None               |
| `onRangeSelect`                      | Rows were selected: `{ start, end, rows }`                                     | None               |
| `range`                              | The selection, if you keep it yourself                                         | None               |
| `radius`                             | Round corners of the bars: `none`, or 2, 4 or 8 pixels with `sm`, `md` or `lg` | `sm`               |
| `barPadding`, `maxBarWidth`          | Room between bars from 0 to 1, and the widest bar in pixels                    | 0.35, 28           |
| `animate`                            | Draws itself once. Never for people who ask for less motion                    | `true`             |
| `loading`                            | Shows a moving line instead of the chart                                       | `false`            |
| `title`, `emptyText`                 | The name, and what to say without data                                         | None, "No data"    |

### Props of the other charts

Most also take `title`, `height`, `width`, `valueFormatter`, `radius`, `animate` and `className`.

| Chart             | Its own props                                                                                                                                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DonutChart`      | `index`, `category`, `colors`, `variant` (`donut`, `pie`, `half`), `size`, `thickness`, `label`, `centerValue`, `maxSlices`, `sort`, `showLegend`, `legendPosition`, `showTooltip`, `renderTooltip`, `onSliceClick` |
| `CategoryBar`     | `total`, `marker`, `showLegend`, `showPercent`                                                                                                                                                                      |
| `TreemapChart`    | `index`, `category`, `groupBy`, `colors`, `color`, `maxTiles`, `maxGroups`, `showLegend`, `valueLabel`, `onTileClick`, `loading`                                                                                    |
| `ProgressCircle`  | `value`, `max`, `size`, `thickness`, `color`, `variant` (`full`, `half`), and children for the middle                                                                                                               |
| `FunnelChart`     | `variant` (`bars`, `flow`), `series`, `stepHeight`, `color`, `showConversion`, `onStepClick`                                                                                                                        |
| `WaterfallChart`  | `index`, `category`, `totalKey`, `showTotal`, `totalLabel`, `colors`, `showValues`, `showLegend`, the axis props, `onStepClick`, `loading`                                                                          |
| `SankeyChart`     | `nodeWidth`, `nodePadding`, `showValues`                                                                                                                                                                            |
| `ScatterChart`    | `x`, `y`, `size`, `groupBy`, `groups`, `label`, `xFormatter`, `sizeFormatter`, the axis props, `sizeTitle`, `pointRadius`, `sizeRange`, `showLegend`, `renderTooltip`, `onPointClick`, `loading`                    |
| `RadarChart`      | `index`, `series`, `maxValue`, `levels`, `grid` (`polygon`, `circle`), `fill`, `showLegend`, `showTooltip`, `onAxisClick`, `loading`                                                                                |
| `BarList`         | `sortOrder`, `color`, `renderName`, `onSelect`, `selected`, `labels`, `limit`, `maxValue`, `showPercent`                                                                                                            |
| `Heatmap`         | `x`, `y`, `value`, `xDomain`, `yDomain`, `levels`, `color`, `cellHeight`, `xFormatter`, `yFormatter`, `showValues`, `valueLabel`, `onCellClick`                                                                     |
| `CalendarHeatmap` | `index`, `value`, `end`, `weeks`, `levels`, `weekStart`, `color`, `cellSize`, `gap`, `unit`, `showLegend`, `onCellClick`                                                                                            |
| `Tracker`         | `onItemClick`                                                                                                                                                                                                       |
| `Sparkline`       | `category`, `type` (`line`, `area`, `bar`), `color`, `curve`, `autoMinValue`                                                                                                                                        |
| `Delta`           | `current`, `previous`, `invert`, `digits`                                                                                                                                                                           |

`index` and `category` are the columns with the name and the value. Where they have a default, it is `name` and `value`.
A treemap shows 150 tiles (`maxTiles`) in 8 groups (`maxGroups`), a scatter chart 8 groups, and what is over goes into
one called "Other". A bubble has a radius of 4 to 22 pixels (`sizeRange`). A `CalendarHeatmap` shows 53 weeks, and
scrolls to the latest where they do not fit.

`ScatterChart`, `RadarChart` and `Delta` have no `radius`. In `BarList` and `FunnelChart` it is `md`.

### Parts for a chart of your own

`ChartRegion` (the frame that takes the keyboard), `ChartTooltip`, `TooltipContent`, `ChartLegend`, `ChartEmpty`,
`ChartSkeleton`, `useElementWidth` and `useReveal`, from `/react`. Use `MARK_RADII` for corners that match.

### Functions

| For     | Functions                                                                                                                          |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Data    | `fillTimeSeries`, `pivot`, `groupOther`, `toCsv`, `toNumber`, `parseDate`, `bucketKey`, `bucketStart`                              |
| Formats | `formatCompact`, `formatNumber`, `formatPercent`, `formatCurrency`, `formatDelta`, `delta`, `currencyFormatter`, `dateFormatter`   |
| Shapes  | `linePath`, `areaPath`, `arcPath`, `barPath`, `pointPath`, `linearScale`, `bandLayout`, `pointLayout`, `niceTicks`, `nearestIndex` |
| Colours | `chartColor`, `toneColor`, `resolveColor`, `CHART_CHROME`                                                                          |
| Samples | `sampleIndices`, `spreadIndices`                                                                                                   |

`formatPercent` takes a share: `0.125` is 12.5%.

### What happens to a lot of data

A chart draws what its pixels can show. It never averages: you see real rows or exact sums, and every spike stays.

| Chart                                             | With many rows                                                  |
| ------------------------------------------------- | --------------------------------------------------------------- |
| Line, area, bar, combo, `Sparkline`, `RadarChart` | Draws the first, last, lowest and highest value of each pixel   |
| `ScatterChart`                                    | Leaves out a point on a spot that its group already covers      |
| `TreemapChart`                                    | Keeps the 150 largest, and adds up the rest of each group       |
| `WaterfallChart`                                  | Adds up runs of changes, with a thin line for how far they went |
| `DonutChart`, `CategoryBar`                       | Adds up the smallest after eight                                |
| `BarList`                                         | Shows 100 rows, and says how many are not shown                 |

The tooltip still reads every row. Keep `series` arrays and formatters outside the component or in `useMemo`, or the
chart works everything out again on each render.

### Keyboard and screen readers

Tab goes to the chart, the arrow keys, Home and End go through its values, and Escape leaves. Each value is read out.
Names of series are buttons, and every series has a name or a shape beside its colour. Behind the drawing is a hidden
table with the numbers, 500 rows at most.

## Limits

- More than eight colours cannot be told apart, so there are eight.
- On a chart that draws only some rows, `dots="all"` and `showValues` show the last one only.
- `CalendarHeatmap` counts days in UTC.
