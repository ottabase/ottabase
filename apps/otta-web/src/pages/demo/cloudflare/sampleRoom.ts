import { ConnectionState, type RealtimeClient } from '@ottabase/cf-realtime';

export interface Broadcast {
    channels: string[];
    event: string;
    data: unknown;
    persistForOffline: boolean;
}

export interface RoomStats {
    totalConnections: number;
    channels: { channel: string; subscriberCount: number }[];
    offlineMessagesQueued: number;
}

/** The part of a realtime client the page uses, so a window works the same against the real room and this one. */
export type RoomClient = Pick<
    RealtimeClient,
    'connect' | 'disconnect' | 'subscribe' | 'unsubscribe' | 'onStateChange' | 'onError'
>;

type Handler = Parameters<RealtimeClient['subscribe']>[1];
type Letter = { channel: string; event: string; data: unknown };

/**
 * A room that lives in the page, for a deployment without the Durable Object behind the real one. It keeps the same
 * promises: everybody on a channel hears it, and a kept copy is handed over again to a line that broke and came back.
 */
export class SampleRoom {
    private members = new Set<{ connected: boolean; heard: Map<string, Handler>; kept: Letter[] }>();

    join(): RoomClient {
        const member = { connected: false, heard: new Map<string, Handler>(), kept: [] as Letter[] };
        const watching = new Set<(state: ConnectionState) => void>();
        this.members.add(member);
        const to = (state: ConnectionState) => watching.forEach((tell) => tell(state));
        return {
            connect: async () => {
                to(ConnectionState.CONNECTING);
                await new Promise((resolve) => setTimeout(resolve, 250));
                member.connected = true;
                to(ConnectionState.CONNECTED);
                member.kept
                    .splice(0)
                    .forEach(({ channel, event, data }) => member.heard.get(channel)?.(event, data, { offline: true }));
            },
            disconnect: () => {
                member.connected = false;
                to(ConnectionState.DISCONNECTED);
            },
            subscribe: (channel, handler) => {
                member.heard.set(channel, handler);
                return () => member.heard.delete(channel);
            },
            unsubscribe: (channel) => void member.heard.delete(channel),
            onStateChange: (handler) => {
                watching.add(handler);
                return () => watching.delete(handler);
            },
            onError: () => () => {},
        };
    }

    async broadcast({ channels, event, data, persistForOffline }: Broadcast): Promise<void> {
        await new Promise((resolve) => setTimeout(resolve, 40));
        for (const channel of channels)
            for (const member of this.members) {
                if (!member.heard.has(channel)) continue;
                if (!member.connected) continue;
                member.heard.get(channel)?.(event, data);
                if (persistForOffline) member.kept.push({ channel, event, data });
            }
    }

    stats(): RoomStats {
        const here = [...this.members].filter((member) => member.connected);
        const channels = new Map<string, number>();
        for (const member of here)
            for (const channel of member.heard.keys()) channels.set(channel, (channels.get(channel) ?? 0) + 1);
        return {
            totalConnections: here.length,
            channels: [...channels].map(([channel, subscriberCount]) => ({ channel, subscriberCount })),
            offlineMessagesQueued: [...this.members].reduce((sum, member) => sum + member.kept.length, 0),
        };
    }
}
