// ============================================================
// @ottabase/notifications - Queue Integration
// ============================================================

import type { NotificationManager } from './manager';
import type { Notification, NotificationChannel, NotificationJob, NotificationQueue } from './types';

export type { NotificationJob };

/**
 * Create a notification queue handler
 *
 * @example
 * ```typescript
 * import { createNotificationQueueHandler } from "@ottabase/notifications";
 * import { createRegistry } from "@ottabase/queue/processor";
 *
 * const registry = createRegistry();
 * const handler = createNotificationQueueHandler(notificationManager);
 *
 * registry.register("notifications", handler);
 * ```
 */
export function createNotificationQueueHandler(manager: NotificationManager) {
    return async (job: { payload: NotificationJob }) => {
        const { notification, channel } = job.payload;
        const [result] = await manager.sendViaChannels(notification, [channel]);
        // Thrown so that the queue runs this job again
        if (!result?.success) throw new Error(`Notification not sent over ${channel}: ${result?.error}`);
    };
}

/** The queue refused some channels. The others are on their way: a retry should name only `channels`. */
export class NotificationDispatchError extends Error {
    readonly channels: NotificationChannel[];

    constructor(refused: { channel: NotificationChannel; error: Error }[]) {
        const channels = refused.map(({ channel }) => channel);
        super(`The queue refused ${channels.join(', ')}: ${refused[0].error.message}`, { cause: refused[0].error });
        this.name = 'NotificationDispatchError';
        this.channels = channels;
    }
}

/**
 * Dispatch a notification to the queue, as one job for each channel. Every channel is tried; when the queue refuses
 * some, it throws a `NotificationDispatchError` that names them.
 *
 * @example
 * ```typescript
 * import { dispatchNotification } from "@ottabase/notifications";
 * import { Dispatcher } from "@ottabase/queue/job";
 *
 * const dispatcher = new Dispatcher({ queue: env.QUEUE });
 *
 * await dispatchNotification(dispatcher, {
 *   notification: {
 *     recipient: { userId: "123", email: "user@example.com" },
 *     payload: { title: "Hello", message: "World" }
 *   },
 *   channels: ["email", "websocket"]
 * });
 * ```
 */
export async function dispatchNotification(
    dispatcher: NotificationQueue,
    job: { notification: Notification; channels: NotificationChannel[] },
    options?: Parameters<NotificationQueue['dispatch']>[2],
): Promise<void> {
    const refused: { channel: NotificationChannel; error: Error }[] = [];
    for (const channel of job.channels) {
        const result = await dispatcher.dispatch('notifications', { notification: job.notification, channel }, options);
        if (!result.success) refused.push({ channel, error: result.error });
    }
    if (refused.length === 0) return;
    throw new NotificationDispatchError(refused);
}
