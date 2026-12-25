# @ottabase/notifications

Sends one message to one of your users by mail, on the open page, or both. Use it for "your report is ready" or
"somebody replied".

Two neighbours do other jobs: [`@ottabase/alerts`](../alerts/README.md) tells the people who run the app that something
broke, and [`@ottabase/email`](../email/README.md) sends a mail with a design of its own.

## Install

otta-web already has the package, but no route in it sends anything yet. In another app:

```bash
pnpm --filter ./apps/my-app add "@ottabase/notifications@workspace:*"
```

You need the tables only if you [keep a list](#keep-a-list-of-notifications).

## Quick example

Make a manager with the ways you want to use. This one mails through the app's own mail settings and reaches open pages
through [`@ottabase/cf-realtime`](../cf-realtime/README.md):

```typescript
import { RealtimeBroadcaster } from '@ottabase/cf-realtime/server';
import { NotificationManager } from '@ottabase/notifications';
import { createEmailChannel, createWebSocketChannel } from '@ottabase/notifications/channels';
import { resolveAppMailer } from '../lib/email-provider';

export async function notifications(env: CloudflareEnv, userId: string) {
    const manager = new NotificationManager({ defaultChannels: ['email', 'websocket'] });

    const { mailer, from } = await resolveAppMailer(env);
    if (mailer && from) manager.registerChannel(createEmailChannel({ mailer, from, brandName: 'My app' }));

    const broadcaster = new RealtimeBroadcaster(env.OBCF_REALTIME, `user:${userId}`);
    manager.registerChannel(createWebSocketChannel({ broadcaster }));
    return manager;
}
```

Then send:

```typescript
const manager = await notifications(env, userId);
const results = await manager.notify({
    recipient: { userId, email: 'person@example.com' },
    payload: {
        title: 'Your report is ready',
        message: 'It covers all of May.',
        actionUrl: 'https://app.example.com/reports/may',
        actionText: 'Open the report',
        category: 'reports',
    },
});
```

You get one result for each channel, `{ success, messageId, error }`. `notify` does not throw.

## Choose the channels

The first of these that is set counts: `options.channels`, then `recipient.channels`, then the manager's
`defaultChannels`. If you set none, it is `email`.

### Respect what people chose

The manager does not look at anybody's preferences. Ask for them, and pass what is left:

```typescript
import { NotificationPreference } from '@ottabase/notifications/models';

const wishes = await NotificationPreference.getOrCreate(userId);
if (wishes.isCategoryEnabled('reports')) {
    const channels = wishes.getEnabledChannels() as Array<'email' | 'websocket'>;
    await manager.notify({ recipient: { userId, email, channels }, payload });
}
```

`setCategoryPreference('reports', false)` turns a category off for that person. A category nobody touched is on.

## Show it on the page

The live channel sends the event `notification` on the channel `notification:user:<userId>`. In the browser:

```typescript
import { RealtimeClient } from '@ottabase/cf-realtime/client';

const client = new RealtimeClient({ url: 'wss://app.example.com/api/live' });
client.subscribe(`notification:user:${userId}`, (event, data) => {
    console.log(data.title, data.message, data.actionUrl);
});
await client.connect();
```

Both sides must use the same room. The one above is a room for each person.

## Send it in the background

Give the manager a dispatcher, and register the handler with your other [queue](../queue/README.md) jobs:

```typescript
import { definePackage } from '@ottabase/kernel';
import { createNotificationQueueHandler, type NotificationJob } from '@ottabase/notifications';
import type { JobHandler } from '@ottabase/queue';

const send: JobHandler<NotificationJob, CloudflareEnv> = async (job, { env }) => {
    const manager = await notifications(env, job.payload.notification.recipient.userId);
    await createNotificationQueueHandler(manager)(job);
};

export const appPackage = definePackage<CloudflareEnv>({
    key: 'app',
    name: 'My app',
    version: '1.0.0',
    queue: { notifications: send },
});
```

```typescript
import { createDispatcher } from '@ottabase/queue';

manager.setQueue(createDispatcher({ queue: env.OBCF_QUEUE }));
await manager.notify({ recipient, payload, options: { async: true } });
```

Each channel is a job of its own, so when one fails, only that one is sent again.

## Keep a list of notifications

`notify` stores nothing. For an inbox, add the two tables and the models to your app's [manifest](../kernel/README.md),
export the tables from `ottabase/db/schema.ts`, and
[run the migrations](../kernel/README.md#install-packages-in-an-app):

```typescript
import { definePackage } from '@ottabase/kernel';
import {
    NotificationModel,
    NotificationPreference,
    notificationPreferencesTable,
    notificationsTable,
} from '@ottabase/notifications/models';

export const appPackage = definePackage<CloudflareEnv>({
    key: 'app',
    name: 'My app',
    version: '1.0.0',
    tables: { notificationsTable, notificationPreferencesTable },
    models: [NotificationModel, NotificationPreference],
});
```

Then write a row beside each message, and read them back:

```typescript
import { NotificationModel } from '@ottabase/notifications/models';

const saved = await NotificationModel.create({
    userId,
    title: 'Your report is ready',
    message: 'It covers all of May.',
    channels: JSON.stringify(['email']),
});
await saved.markAsSent();

const unread = await NotificationModel.getUnread(userId);
await unread[0]?.markAsRead();
```

`getByCategory(userId, category)`, `markAsFailed(error)`, `isRead()` and `isExpired()` are there as well. To read them
through the generic API, add a [policy](../../docs/RBAC_MULTI_TENANT_GUIDE.md#row-level-security) that shows people only
their own.

## Reference

### Entry points

| Import                             | Holds                                                |
| ---------------------------------- | ---------------------------------------------------- |
| `@ottabase/notifications`          | Everything                                           |
| `@ottabase/notifications/manager`  | `NotificationManager`, safe to import in the browser |
| `@ottabase/notifications/channels` | `createEmailChannel`, `createWebSocketChannel`       |
| `@ottabase/notifications/models`   | The models and the tables                            |

### Options

| Function                 | Takes                                                                               |
| ------------------------ | ----------------------------------------------------------------------------------- |
| `NotificationManager`    | `defaultChannels`, `defaultPriority`, `queueName` (the job's type, `notifications`) |
| `createEmailChannel`     | `mailer`, `from`, `replyTo`, `brandName` (the name at the top of the mail)          |
| `createWebSocketChannel` | `broadcaster`, `channelPrefix` (`notification`)                                     |

Another way to send, such as push, is an object with `name`, `send(notification)` and `isAvailable()`.

### Tables

`notifications` and `notification_preferences`.

## Limits

- `priority` (`low`, `normal`, `high`, `urgent`) travels with the message for the page to use. It does not send anything
  sooner.
- `metadata` travels with a live message. A mail does not show it.
- A live message reports success when it was handed over, also when nobody was listening.
- With `async`, success means that the queue took the job.
- `scheduledAt` and `expiresAt` are columns for your own use. Nothing sends or deletes by them.
