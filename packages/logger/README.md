# @ottabase/logger

Writes log lines with a level, a time and extra fields, and sends them to the console, a file or a server. The same code
runs in the browser, in a Worker and in Node.

For things you have to be able to show later, use the [audit log](../audit/README.md). To be told when something breaks,
use [alerts](../alerts/README.md).

## Install

```bash
pnpm --filter ./apps/my-app add "@ottabase/logger@workspace:*"
```

otta-web already has it, and a logger that is set up: `import { logger } from '@/ottabase/utils/logger'`. Its settings
are in `src/ottabase/config/log.config.ts`.

## Quick example

```typescript
import { createLogger } from '@ottabase/logger';

const logger = createLogger({ name: 'import' });

logger.info('Import started', { rows: 120 });
logger.error('Import failed', new Error('The file is empty'), { file: 'may.csv' });
```

This goes to the console. In a Worker that is `wrangler tail` and the logs in Cloudflare's dashboard.

## Choose what is written

A logger writes its level and everything above it. The levels are `DEBUG`, `INFO` (the default), `WARN`, `ERROR` and
`SILENT`.

```typescript
import { createLogger, LogLevelEnum } from '@ottabase/logger';

const logger = createLogger({ level: LogLevelEnum.WARN });
logger.setLevel(LogLevelEnum.DEBUG);
```

## Add the same fields to many lines

```typescript
import { createLogger } from '@ottabase/logger';

const logger = createLogger({ context: { service: 'api' } });
const forRequest = logger.child({ requestId: crypto.randomUUID() });
forRequest.info('Order saved', { orderId: '1042' });
```

The line has `service`, `requestId` and `orderId`.

## Write JSON

Colours suit a terminal. A log that a machine reads should be JSON:

```typescript
import { ConsoleTransport, createLogger, jsonFormatter } from '@ottabase/logger';

export const logger = createLogger({
    transports: [new ConsoleTransport({ formatter: jsonFormatter })],
});
```

`prettyFormatter` is the default, `simpleFormatter` has no colours, and `createFormatter((entry) => '…')` makes your
own.

## Send the lines somewhere else

Give the logger one or more transports:

| Transport           | Where the lines go                                                                    |
| ------------------- | ------------------------------------------------------------------------------------- |
| `ConsoleTransport`  | The console                                                                           |
| `HttpTransport`     | A server, as one `POST` with a JSON object on each line, every 100 lines or 5 seconds |
| `FileTransport`     | A file, with older ones kept: 10 MB each, five of them. Node only                     |
| `SentryTransport`   | Sentry, errors only. Node only, with `@sentry/node` installed                         |
| `BufferedTransport` | Your own function, in groups                                                          |
| `FilterTransport`   | Another transport, if your function says yes                                          |
| `MultiTransport`    | Several at once                                                                       |
| `MemoryTransport`   | Memory. Read them with `getLogs()` in a test                                          |

```typescript
import { ConsoleTransport, createLogger, FilterTransport, HttpTransport, LogLevelEnum } from '@ottabase/logger';

const remote = new HttpTransport({ url: 'https://logs.example.com/ingest' });
const logger = createLogger({
    transports: [new ConsoleTransport(), new FilterTransport(remote, (entry) => entry.level >= LogLevelEnum.WARN)],
});

await logger.flush();
```

Call `flush()` before a request or a program ends, or the last lines are lost. In a Worker, make an `HttpTransport`
while you handle a request, not at the top of a file: it starts a timer, and Cloudflare does not allow that there.

A transport of your own is an object with a `log(entry)` method, and `flush()` and `close()` if it needs them.

## Set it up for several places

One configuration can describe the server, the browser and the Worker:

```typescript
import { createLoggerFromConfig, LogLevelEnum, type LogConfig } from '@ottabase/logger';

const config: LogConfig = {
    level: LogLevelEnum.INFO,
    context: { app: 'my-app' },
    client: { console: { enabled: true } },
    worker: { level: LogLevelEnum.WARN, console: { enabled: true } },
};

export const logger = createLoggerFromConfig(config, 'worker');
```

`createAutoLogger(config)` finds out where it runs. For any transport other than the console, both also need a function
that makes it, as their last argument: `{ file: () => new FileTransport({ path: './app.log' }) }`.

## Reference

### Entry points

| Import                        | Holds                                                |
| ----------------------------- | ---------------------------------------------------- |
| `@ottabase/logger`            | Everything, and a ready logger as the default export |
| `@ottabase/logger/transports` | The transports                                       |
| `@ottabase/logger/formatters` | The formatters                                       |
| `@ottabase/logger/config`     | `createLoggerFromConfig`, `createAutoLogger`         |

### A logger

`debug`, `info` and `warn` take a message and fields. `error` takes a message, an `Error` and fields. The rest is
`child(fields)`, `setLevel(level)`, `getLevel()`, `addTransport(transport)`, `removeTransport(transport)`, `flush()` and
`close()`.

## Limits

- Nothing is removed from the lines. Do not log tokens, request bodies or a raw error from the Worker. Pass errors
  through `redactErrorForLog` from `@ottabase/utils/http-errors` first.
- A group of lines that `HttpTransport` could not send is dropped, with a line in the console.
- `AuditDbTransport`, from `@ottabase/logger/audit-transport`, writes to the audit log from Node only. In a Worker use
  [`@ottabase/audit`](../audit/README.md).
