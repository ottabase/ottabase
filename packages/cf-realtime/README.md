# @ottabase/cf-realtime

Pushes messages from your Worker to open pages, and between them, over WebSockets and a Durable Object. Use it for a
live counter, a chat, or a page that should change when somebody else does something.

To tell a person something that must reach them, use [`@ottabase/notifications`](../notifications/README.md).

## Install

otta-web already has it: the Durable Object is exported from `cloudflare-worker.ts` and bound as `OBCF_REALTIME`.
Another app needs the package, the export and the binding:

```bash
pnpm --filter ./apps/my-app add "@ottabase/cf-realtime@workspace:*"
```

```typescript
// apps/my-app/cloudflare-worker.ts
export { RealtimeActor } from '@ottabase/cf-realtime/server';
```

```jsonc
{
    "durable_objects": {
        "bindings": [{ "name": "OBCF_REALTIME", "class_name": "RealtimeActor" }],
    },
    "migrations": [{ "tag": "v1", "new_sqlite_classes": ["RealtimeActor"] }],
}
```

## Quick example

People connect to a **room**, which is one Durable Object, and subscribe to **channels** in it. This route gives each
organization its own room:

```typescript
import { getRequestContext } from '@ottabase/rbac/request-context';
import { errorResponse } from '@ottabase/utils/http-errors';
import { getAuthOptions } from '../lib/auth-utils';

export async function handleLive(request: Request, env: CloudflareEnv) {
    const caller = await getRequestContext(request, env, { getAuthOptions, appId: 'my-app' });
    if (!caller.organizationId) return errorResponse('Forbidden', 403);

    const room = env.OBCF_REALTIME.idFromName(`org:${caller.organizationId}`);
    return env.OBCF_REALTIME.get(room).fetch(request);
}
```

The page connects and listens:

```typescript
import { RealtimeClient } from '@ottabase/cf-realtime/client';

const client = new RealtimeClient({ url: 'wss://app.example.com/api/live' });
client.subscribe('orders', (event, data) => console.log(event, data));
await client.connect();
```

And any code in the Worker sends:

```typescript
import { RealtimeBroadcaster } from '@ottabase/cf-realtime/server';

const room = new RealtimeBroadcaster(env.OBCF_REALTIME, `org:${organizationId}`);
await room.send('orders', 'paid', { orderId: '1042' });
```

## Decide who may listen

> [!WARNING]
>
> The room does not check anybody. Whoever gets into it can subscribe to every channel there, and send to them too.

So the check belongs in your route, before `fetch`, and the room is the border:

- Give each group that may share everything its own room: one for an organization, one for a person.
- Do not use one room for the whole app. That is what `RealtimeBroadcaster` does when you leave the name out (`global`).
- If a page may only listen and never send, do not trust messages from it. Have pages post to a route, and send from
  there.
- Set `clientId` in your route when it matters who is who. The page sends it as `?clientId=`, and can write anything.

## Use it in a page

`connect()` starts it, and it comes back by itself after a broken connection, with its channels. `disconnect()` ends it
for good.

```typescript
import { RealtimeClient } from '@ottabase/cf-realtime/client';

const client = new RealtimeClient({ url: 'wss://app.example.com/api/live' });
const stop = client.subscribe('orders', (event, data, metadata) => {});
client.onStateChange((state) => console.log(state));
client.onError((error) => console.error(error.message));

await client.connect();
stop();
client.disconnect();
```

The state is `connecting`, `connected`, `disconnected`, `reconnecting` or `failed`. `connect()` returns before the
connection is open, so watch the state.

## Send to several channels

```typescript
import { RealtimeBroadcaster } from '@ottabase/cf-realtime/server';

const room = new RealtimeBroadcaster(env.OBCF_REALTIME, `org:${organizationId}`);
const sent = await room.broadcast({
    channels: ['orders', 'dashboard'],
    event: 'refunded',
    data: { orderId: '1042' },
    metadata: { by: userId },
});
if (!sent.success) console.warn(sent.error);
```

`send(channel, event, data, options)` is the same for one channel. `getStats()` gives the connections and the
subscribers of each channel, `health()` a short answer. None of them throws.

### Repeat a message after a lost connection

With `persistForOffline: true`, the room keeps a copy for each person who is subscribed at that moment, until their page
confirms it. The client does that by itself. If the connection broke first and they come back with the same `clientId`,
they get the copy, with `metadata.offline` set to `true`. A copy lasts a day, or `ttl` seconds.

This does not reach somebody who was not connected when you sent it. Save what must arrive in a table, and have the page
load it when it opens.

## Reference

### Entry points

| Import                         | Holds                                                           |
| ------------------------------ | --------------------------------------------------------------- |
| `@ottabase/cf-realtime`        | The client and all types                                        |
| `@ottabase/cf-realtime/client` | The client                                                      |
| `@ottabase/cf-realtime/server` | `RealtimeActor`, `RealtimeBroadcaster`, `DEFAULT_SERVER_CONFIG` |

### Options of the client

| Option                 | Meaning                                           | Default      |
| ---------------------- | ------------------------------------------------- | ------------ |
| `url`                  | Your route, starting with `wss://`                | Required     |
| `clientId`             | A name for this connection                        | A random one |
| `autoReconnect`        | Connect again after a break                       | `true`       |
| `reconnectInterval`    | Milliseconds before the first try. It grows after | 3000         |
| `maxReconnectAttempts` | Tries before the state is `failed`                | 10           |
| `pingInterval`         | Milliseconds between two signs of life            | 30000        |
| `debug`                | Writes what happens to the console                | `false`      |

### Options of the room

Make a class of your own and export that instead:

```typescript
import { DEFAULT_SERVER_CONFIG, RealtimeActor } from '@ottabase/cf-realtime/server';

export class MyRoom extends RealtimeActor {
    protected config = { ...DEFAULT_SERVER_CONFIG, maxConnectionsPerChannel: 50 };
}
```

| Option                     | Meaning                                             | Default |
| -------------------------- | --------------------------------------------------- | ------- |
| `maxConnectionsPerChannel` | Subscribers a channel takes. The next gets an error | 1000    |
| `maxOfflineMessages`       | Copies kept for one person                          | 100     |
| `offlineMessageTTL`        | Seconds a copy lasts                                | 86400   |
| `enablePersistence`        | Keep copies at all                                  | `true`  |

## Limits

- Two connections with the same `clientId` in one room replace each other. Use one for each tab.
- A room is one Durable Object, in one place, and it stays in memory while somebody is connected. Many small rooms work
  better than a big one.
- Messages are not stored. Who subscribes later does not see earlier ones.
