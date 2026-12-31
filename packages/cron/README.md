# @ottabase/cron

Runs work on a schedule: clean up every night, send a digest every Monday. Each task is a row in the database, so an
admin can pause it, change its time or run it now without a deploy.

For work that starts because somebody did something, use [`@ottabase/queue`](../queue/README.md).

## Install

Apps made from the `web` and `worker` templates have it, and `wrangler.jsonc` already wakes the Worker once a minute:

```jsonc
{ "triggers": { "crons": ["* * * * *"] } }
```

To use it in a package of your own, add `"@ottabase/cron": "workspace:*"` to its dependencies.

## Quick example

Add the handler to a [manifest](../kernel/README.md), your app's own (`ottabase/packages/app.ts`) or a package's:

```typescript
import { definePackage } from '@ottabase/kernel';
import { VerificationToken } from '@ottabase/ottaorm/models';

export const appPackage = definePackage<CloudflareEnv>({
    key: 'app',
    name: 'My app',
    version: '1.0.0',
    cron: {
        'app:expired-links': {
            description: 'Delete sign-in links that have expired.',
            schedule: '0 3 * * *',
            handler: async () => {
                await VerificationToken.deleteExpired();
            },
        },
    },
});
```

[Run the migrations](../kernel/README.md#install-packages-in-an-app) once. The task is now in Admin > Infrastructure >
Scheduled tasks and runs every night at 03:00 UTC.

- `schedule` is the first schedule only. Later it belongs to the admin: a task that was paused or moved stays that way.
- Leave `schedule` out and nothing runs until an admin creates a task for the handler.
- `payload` is the first task's payload, an object.

## Write a handler

A handler gets `{ env, payload, taskId, taskName, schedule }`. An admin can edit the payload, so check it.

```typescript
import type { TaskHandler } from '@ottabase/cron';
import { dispatch } from '@ottabase/queue';

export const sendReports: TaskHandler<CloudflareEnv, { team?: string }> = async ({ env, payload }) => {
    if (!payload?.team) throw new Error('payload.team is missing');
    const sent = await dispatch(env.OBCF_QUEUE, 'generate-report', { team: payload.team });
    if (!sent.success) throw sent.error;
};
```

- **Failing.** Throw. The error is saved on the task, the admin sees it, [an alert](../alerts/README.md) goes out if
  that package is installed, and the task runs again at its next time. It is not retried sooner. For retries, dispatch a
  queue job as above.
- **Being stopped.** A run that goes over a CPU, memory or time limit cannot say so. One that has not reported back
  after 16 minutes counts as lost: the next tick saves it as failed, `onError` and the alert go out once, and the task
  waits for its next time. Cloudflare stops every run after 15 minutes, so a slow run that still works is never called
  lost.
- **Running twice.** Two Workers never start the same run. A lost run may still be going when the next one starts, so
  write handlers that can repeat without harm. When it finishes late, the task keeps what was saved since. If it fails
  late, `onError` hears of that too, because only then is the real error known.

## Create a task from code

```typescript
import { ScheduledTask } from '@ottabase/ottaorm/models';

await ScheduledTask.createRegistered(
    {
        appId: 'my-app',
        name: 'monday-report',
        schedule: '0 9 * * 1',
        task: 'app:send-reports',
        payload: JSON.stringify({ team: 'sales' }),
    },
    ['app:send-reports'],
);
```

The second argument lists the handlers that exist. A wrong schedule, a payload that is not JSON or an unknown handler
throws a `ValidationError`. To find tasks, use `ScheduledTask.findByName(appId, name)`, `.active(appId)` and
`.due(appId)`. `task.toggle()` pauses or resumes one. Leave the status, the counters and the run times to the scheduler.

## Use one trigger for each job

An app without a database can tie a function to a Cron Trigger. Nothing is stored, and there is no admin page.

```typescript
import { createCronHandler } from '@ottabase/cron';

const cron = createCronHandler<CloudflareEnv>({
    onError: (error, { cron }) => console.error(`${cron} failed: ${error.message}`),
})
    .on('0 0 * * *', async ({ env }) => {})
    .on('0 * * * *', async ({ env, scheduledTime }) => {});

export default { scheduled: cron.handler };
```

Each expression must also be in `triggers.crons`, written the same way: the match is on the text. Without `onError`, a
failing job fails the whole event. `onBeforeJob` and `onAfterJob` run around each job.

## Put the scheduler together yourself

otta-web and otta-worker have done this. Read on if you build an app from nothing; `apps/otta-worker/worker/cron.ts` is
the shorter one to copy.

`createScheduler({ enqueue })` holds the handlers. `tick(env, repository)` runs what is due, and your Worker's
`scheduled` calls it. `createTaskRepository(model, driver)` reads and locks the tasks. Its `model` is a small object
that passes your `appId` to `ScheduledTask`, not `ScheduledTask` itself.

### One invocation for each run

Without `enqueue`, all due tasks share one invocation and its limits (1,000 database queries, one share of CPU time).
With it, the tick sends one queue message for each task:

```typescript
import { CRON_JOB_TYPE, createScheduler } from '@ottabase/cron';
import { dispatchBatch } from '@ottabase/queue';

export const scheduler = createScheduler<CloudflareEnv>({
    enqueue: async (env, runs) => {
        if (!env.OBCF_QUEUE) return false;
        const messages = runs.map((payload) => ({ type: CRON_JOB_TYPE, payload }));
        const sent = await dispatchBatch(env.OBCF_QUEUE, messages);
        if (!sent.success) throw sent.error;
        return true;
    },
});
```

Return `false` to run the tasks here. If it throws, the tasks stay due for the next minute. The queue's handler for
`CRON_JOB_TYPE` calls `scheduler.runQueued(job.payload, env, repository)`. Set the consumer's `max_batch_size` to `1`,
or several runs share an invocation again.

## Reference

### Schedules

Five fields: minute, hour, day of the month, month, day of the week (0 is Sunday). `*`, lists, ranges and steps work.
When both day fields are set, either one is enough, as in standard cron.

| Export                        | What it gives                                                                      |
| ----------------------------- | ---------------------------------------------------------------------------------- |
| `getNextRun(schedule, after)` | The next time, as a `Date`. Throws when there is none within eight years           |
| `matchesCron(schedule, date)` | Whether this minute matches                                                        |
| `parseCron(schedule)`         | The numbers in each field. Throws when the schedule is wrong                       |
| `CronPresets`                 | `HOURLY`, `DAILY`, `DAILY_AT_9AM`, `WEEKLY`, `MONTHLY`, `EVERY_5_MINUTES` and more |

### The scheduler

| Method                              | Returns                                                                            |
| ----------------------------------- | ---------------------------------------------------------------------------------- |
| `handler(name, fn, description)`    | The scheduler. `registerHandlers({ name: { handler, description } })` adds several |
| `getHandlers()`, `hasHandler(name)` | What is registered                                                                 |
| `tick(env, repository)`             | `{ executed, failed, skipped, queued }`                                            |
| `runTask(id, env, repository)`      | `{ taskId, status, error? }`, whatever the schedule says                           |
| `runQueued(run, env, repository)`   | The same, for one queue message                                                    |

A `status` is `completed`, `failed`, `queued`, `not_found`, `locked` (not due any more, or running elsewhere) or
`superseded` (it finished after it had been called lost).

Options of `createScheduler`: `enqueue`, `onBeforeTask`, `onAfterTask`, `onError` and `logger`. `createTaskRepository`
takes `{ lockTimeoutMs }` as its third argument: how old a run must be to count as lost, 16 minutes unless you say
otherwise. Keep it above the longest a job of yours takes.

### Tables

`scheduled_tasks`, a core table of [`@ottabase/ottaorm`](../ottaorm/README.md).

## Limits

- All times are UTC. A task cannot have a time zone.
- The smallest step is one minute.
- One tick takes at most 100 tasks. The others wait for the next minute.
- Names of days and months (`MON`, `JAN`), `7` for Sunday, and `@daily` are not understood.
- A lost run of a paused task, or one started by hand, is noticed at the task's next time or its next manual run.
- A task that is turned off while it is due does not run. A task whose schedule can no longer be read is turned off.
