/**
 * A bell that is really wired up: the package's manager runs here, and its live channel is the realtime route the app has
 * for each signed-in person. Signed out there is no socket to a person, so the message stays in this tab.
 *
 * The two channels are written out here because the package's own (`@ottabase/notifications/channels`) belong to the
 * Worker: they take a Durable Object and a mail provider. The live one puts the same message on the same channel.
 */
import { api } from '@/lib/api';
import { useSession } from '@/lib/auth';
import { ConnectionState, RealtimeClient } from '@ottabase/cf-realtime';
import { NotificationManager } from '@ottabase/notifications/manager';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export type Priority = 'low' | 'normal' | 'high' | 'urgent';
export type Way = 'websocket' | 'email';

export interface Received {
    id: string;
    way: Way;
    title: string;
    message: string;
    priority: Priority;
    actionUrl?: string;
    actionText?: string;
    at: number;
    /** From being sent to being here. */
    ms: number;
    read: boolean;
}

export interface Draft {
    title: string;
    message: string;
    priority: Priority;
    way: Way;
}

/** What the package's live channel puts on the wire (`WebSocketChannel.send`). */
interface LiveMessage {
    id: string;
    title: string;
    message: string;
    actionUrl?: string;
    actionText?: string;
    metadata?: { priority?: Priority };
    timestamp: string;
}

export type Wire = 'tab' | 'connecting' | 'live' | 'lost';

const KEPT = 20;
export const ACTION = { actionUrl: '/profile', actionText: 'Open your profile' };

type Handler = Parameters<NotificationManager['registerChannel']>[0];
type Outgoing = Parameters<Handler['send']>[0];

const messageOf = ({ id, payload }: Outgoing): LiveMessage => ({
    id: id ?? crypto.randomUUID(),
    title: payload.title,
    message: payload.message,
    actionUrl: payload.actionUrl,
    actionText: payload.actionText,
    metadata: payload.metadata,
    timestamp: new Date().toISOString(),
});

export function useBell(onArrive: (received: Received) => void) {
    const { user, isAuthenticated, isInitialized } = useSession();
    const userId = isAuthenticated ? user?.id : undefined;
    const [received, setReceived] = useState<Received[]>([]);
    const [wire, setWire] = useState<Wire>('tab');
    const arrived = useRef(onArrive);
    arrived.current = onArrive;

    const receive = useCallback((way: Way, message: LiveMessage) => {
        const at = Date.now();
        const item: Received = {
            id: message.id,
            way,
            title: message.title,
            message: message.message,
            priority: message.metadata?.priority ?? 'normal',
            actionUrl: message.actionUrl,
            actionText: message.actionText,
            at,
            ms: Math.max(0, at - Date.parse(message.timestamp)),
            read: false,
        };
        setReceived((prev) => (prev.some((other) => other.id === item.id) ? prev : [item, ...prev].slice(0, KEPT)));
        arrived.current(item);
    }, []);

    useEffect(() => {
        if (!isInitialized || !userId) {
            setWire('tab');
            return;
        }
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const client = new RealtimeClient({
            url: `${protocol}//${window.location.host}/api/cloudflare/realtime/ws`,
            // Off: with it on, `disconnect()` is followed by a reconnect and leaves a socket behind
            autoReconnect: false,
        });
        const stop = client.onStateChange((state) => {
            if (state === ConnectionState.CONNECTED) setWire('live');
            else if (state === ConnectionState.FAILED) setWire('lost');
            else setWire('connecting');
        });
        client.subscribe(`notification:user:${userId}`, (event, data) => {
            if (event === 'notification') receive('websocket', data as LiveMessage);
        });
        void client.connect().catch(() => setWire('lost'));
        return () => {
            stop();
            client.disconnect();
        };
    }, [isInitialized, userId, receive]);

    const live = wire === 'live';
    const manager = useMemo(() => {
        const made = new NotificationManager({ defaultChannels: ['websocket'] });
        const channel = (name: Way, deliver: (outgoing: Outgoing) => Promise<void> | void): Handler => ({
            name,
            isAvailable: async () => true,
            send: async (outgoing) => {
                try {
                    await deliver(outgoing);
                    return { success: true, messageId: outgoing.id };
                } catch (error) {
                    return { success: false, error: error instanceof Error ? error.message : undefined };
                }
            },
        });
        made.registerChannel(
            channel('websocket', async (outgoing) => {
                const data = messageOf(outgoing);
                if (!live) return receive('websocket', data);
                await api('/api/cloudflare/realtime/broadcast', {
                    method: 'POST',
                    body: {
                        channels: [`notification:user:${outgoing.recipient.userId}`],
                        event: 'notification',
                        data,
                    },
                });
            }),
        );
        // Shown here as the person would read it; no mail leaves this page
        made.registerChannel(channel('email', (outgoing) => receive('email', messageOf(outgoing))));
        return made;
    }, [live, receive]);

    /** Resolves to what went wrong, or null. */
    const send = useCallback(
        async (draft: Draft): Promise<string | null> => {
            const [result] = await manager.notify({
                recipient: { userId: userId ?? 'you', email: user?.email ?? 'you@example.com' },
                payload: {
                    title: draft.title,
                    message: draft.message,
                    ...ACTION,
                    metadata: { priority: draft.priority },
                },
                options: { channels: [draft.way], priority: draft.priority },
            });
            return result?.success ? null : (result?.error ?? 'It was not sent. Try again.');
        },
        [manager, userId, user?.email],
    );

    const markRead = useCallback(
        (id?: string) =>
            setReceived((prev) => prev.map((item) => (id && item.id !== id ? item : { ...item, read: true }))),
        [],
    );

    return { received, send, markRead, wire };
}
