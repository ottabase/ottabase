# @ottabase/meter

Gives each customer a number of credits and takes them away as they use something, such as calls to an AI model, exports
or minutes of video. Reach for it when use costs you money and you want to stop at a limit.

For yes-or-no features and simple ceilings, use [`@ottabase/flags`](../flags/README.md).

## Install

```bash
pnpm otta add meter my-app
```

[`otta add`](../cli/README.md#add-a-package-to-an-app) writes the composition `ottabase/packages/meter.ts` and the line
in the package list. Then [run the migrations](../kernel/README.md#install-packages-in-an-app) to create its tables.
otta-web and the `saas` preset already have it.

## Quick example

Ask before the work, and take after it:

```typescript
import { errorResponse } from '@ottabase/utils/http-errors';
import { resolvePackageCaller } from '../../ottabase/packages/caller';
import { meter } from '../../ottabase/packages/meter';

const caller = await resolvePackageCaller(request, env);
if (!caller) return errorResponse('Sign in first', 401);

const denied = await meter.requireCredits(env, caller, 'ai.tokens', 500);
if (denied) return denied;

const { text, tokens } = await askTheModel();
await meter.consume(env, caller, 'ai.tokens', tokens);
return Response.json({ text });
```

`requireCredits` only looks. It gives a 402 to send back when there is not enough, with a link to `/billing`.

`consume` takes the credits in one step, so two requests cannot both have the last one. A **meter** is any name you
choose.

## Give credits

Nobody has any until you give them. Do it when somebody signs up or pays:

```typescript
import { meter } from '../../ottabase/packages/meter';

const customer = { appId: 'my-app', organizationId, userId };
const nextMonth = Date.now() + 30 * 86_400_000;

await meter.grant(env, customer, 'ai.tokens', { credits: 100_000, periodEnd: nextMonth });
await meter.topUp(env, customer, 'ai.tokens', 50_000);
await meter.reset(env, customer, 'ai.tokens', { periodEnd: nextMonth });
```

| Function | When                                                                                                   |
| -------- | ------------------------------------------------------------------------------------------------------ |
| `grant`  | A plan begins or changes. Sets the credits, and what is used goes back to zero. `null` means no limit  |
| `topUp`  | Somebody buys more                                                                                     |
| `reset`  | A new month begins. What is used goes back to zero, and the credits to `resetCredits`, or as they were |

Give all three ids the same way each time. Credits for `{ organizationId, userId: null }` belong to the whole
organization, and are not found when you ask for one of its members.

## Take them first when the work is cheap to refuse

```typescript
import { meter } from '../../ottabase/packages/meter';

const customer = { appId: 'my-app', organizationId, userId };
const taken = await meter.consume(env, customer, 'exports', 1, { ref: 'invoice-1042' });
if (!taken.ok) return meter.deniedResponse('exports', taken);

try {
    await makeTheExport();
} catch (error) {
    await meter.refund(env, customer, 'exports', 1);
    throw error;
}
```

`taken.reason` says why not: `INSUFFICIENT`, `PERIOD_ENDED` when the month is over and nobody called `reset`, or
`NO_BALANCE` when they never had any. The `ref` is kept with the entry in the ledger.

## Reference

### Entry points

| Import                   | Holds                                          |
| ------------------------ | ---------------------------------------------- |
| `@ottabase/meter`        | `createMeter`, `createMeterPackage`, the types |
| `@ottabase/meter/schema` | The tables                                     |

### Options

| Option               | Of                   | Meaning                           | Default                 |
| -------------------- | -------------------- | --------------------------------- | ----------------------- |
| `driver`             | `createMeter`        | The database                      | The app's               |
| `upgradeHref`        | `createMeter`        | Where the 402 sends people        | None                    |
| `meter`              | `createMeterPackage` | The one from above                | Required                |
| `resolveCaller`      | `createMeterPackage` | Who is asking, from the session   | Required                |
| `appId`              | `createMeterPackage` | Whose ledger to trim              | Required                |
| `usageRetentionDays` | `createMeterPackage` | How long the ledger is kept       | 90                      |
| `requireAdmin`       | `createMeterPackage` | Who may give credits over the API | Platform administrators |

### Tables

`meter_balances` has one row for each customer and meter. `meter_usage` is the ledger, one row for each time.

### Routes

Under `/api/meter`:

| Route                                   | For                     | Does                                                                          |
| --------------------------------------- | ----------------------- | ----------------------------------------------------------------------------- |
| `GET /me`                               | Anybody signed in       | Their credits, and those their organization shares (`organizationWide: true`) |
| `GET /me/:meter`                        | Anybody signed in       | One meter, with their last 50 entries. A shared one comes without entries     |
| `GET /balances?organizationId=&userId=` | Platform administrators | A customer's credits                                                          |
| `POST /grant`, `/top-up`, `/reset`      | Platform administrators | As above, with `organizationId`, `userId`, `meter`                            |

### Scheduled tasks

`meter:prune-usage`, daily at 03:41, trims the ledger.

## Limits

- Amounts are whole numbers. Count in the smallest unit.
- When a ledger row cannot be written, the credits are taken all the same, and the log says so.
- Nothing resets by itself at the end of a period. Your billing code does it.
