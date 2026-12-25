// ============================================================
// @ottabase/notifications - WebSocket/Realtime Channel
// ============================================================

import type { Notification, NotificationChannelHandler, SendResult } from '../types';

/**
 * What the channel needs to send: `RealtimeBroadcaster` from `@ottabase/cf-realtime/server`, or anything shaped like it.
 * Named here so that importing the channels does not bring the Worker's types along.
 */
export interface NotificationBroadcaster {
    broadcast(message: {
        channels: string[];
        event: string;
        data: unknown;
    }): Promise<{ success: boolean; error?: string }>;
}

/**
 * WebSocket channel configuration
 */
export interface WebSocketChannelConfig {
    /** Realtime broadcaster instance */
    broadcaster: NotificationBroadcaster;
    /** Default channel prefix */
    channelPrefix?: string;
}

/**
 * WebSocket/Realtime notification channel handler
 *
 * @example
 * ```typescript
 * import { RealtimeBroadcaster } from "@ottabase/cf-realtime/server";
 * import { WebSocketChannel } from "@ottabase/notifications/channels";
 *
 * const broadcaster = new RealtimeBroadcaster(env);
 * const wsChannel = new WebSocketChannel({ broadcaster });
 *
 * await wsChannel.send(notification);
 * ```
 */
export class WebSocketChannel implements NotificationChannelHandler {
    name = 'websocket' as const;
    private config: WebSocketChannelConfig;

    constructor(config: WebSocketChannelConfig) {
        this.config = config;
    }

    async send(notification: Notification): Promise<SendResult> {
        try {
            const { recipient, payload } = notification;
            const prefix = this.config.channelPrefix || 'notification';
            const channel = `${prefix}:user:${recipient.userId}`;

            // Build notification message
            const message = {
                id: notification.id,
                type: 'notification',
                title: payload.title,
                message: payload.message,
                category: payload.category,
                priority: notification.options?.priority,
                actionUrl: payload.actionUrl,
                actionText: payload.actionText,
                metadata: payload.metadata,
                timestamp: new Date().toISOString(),
            };

            // Broadcast to user's channel
            const sent = await this.config.broadcaster.broadcast({
                channels: [channel],
                event: 'notification',
                data: message,
            });
            if (!sent.success) return { success: false, error: sent.error ?? 'The live message was not sent' };

            return {
                success: true,
                messageId: notification.id,
                metadata: {
                    channel,
                    provider: 'websocket',
                },
            };
        } catch (error) {
            return {
                success: false,
                error: error instanceof Error ? error.message : 'Unknown error',
            };
        }
    }

    async isAvailable(): Promise<boolean> {
        return !!this.config.broadcaster;
    }
}

/**
 * Create a websocket notification channel
 */
export function createWebSocketChannel(config: WebSocketChannelConfig): WebSocketChannel {
    return new WebSocketChannel(config);
}
