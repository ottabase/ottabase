import { beforeEach, describe, expect, it, vi } from 'vitest';

// The real Actor base needs the Workers runtime; RealtimeActor only uses its constructor.
vi.mock('@cloudflare/actors', () => ({
    Actor: class {
        constructor(..._args: unknown[]) {}
    },
}));

const { RealtimeActor } = await import('../server/RealtimeActor');

function createState() {
    let alarm: number | null = null;
    const store = new Map<string, unknown>();
    return {
        storage: {
            get: vi.fn(async (key: string) => store.get(key)),
            put: vi.fn(async (key: string, value: unknown) => void store.set(key, value)),
            getAlarm: vi.fn(async () => alarm),
            setAlarm: vi.fn(async (time: number) => void (alarm = time)),
        },
    };
}

function createActor() {
    const state = createState();
    const actor = new RealtimeActor(state as never, {}) as any;
    return { actor, state };
}

function addClient(actor: any, clientId: string, channels: string[] = []) {
    const sent: any[] = [];
    actor.connections.set(clientId, { readyState: 1, send: (m: string) => sent.push(JSON.parse(m)) });
    actor.clientInfo.set(clientId, { clientId, channels: new Set(channels), connectedAt: 0, lastSeenAt: 0 });
    return sent;
}

function broadcast(actor: any, body: Record<string, unknown>) {
    return actor.fetch(
        new Request('https://actor/broadcast', {
            method: 'POST',
            body: JSON.stringify({ type: 'broadcast', event: 'e', data: {}, ...body }),
        }),
    );
}

describe('RealtimeActor', () => {
    beforeEach(() => {
        vi.stubGlobal('WebSocket', { OPEN: 1 });
    });

    it('arms the first cleanup alarm when an offline message is queued', async () => {
        const { actor, state } = createActor();
        addClient(actor, 'c1', ['news']);

        await broadcast(actor, { channels: ['news'], persistForOffline: true });

        expect(state.storage.setAlarm).toHaveBeenCalledTimes(1);
    });

    it('honours a per-broadcast ttl for offline messages', async () => {
        const { actor } = createActor();
        addClient(actor, 'c1', ['news']);
        const before = Date.now();

        await broadcast(actor, { channels: ['news'], persistForOffline: true, ttl: 60 });

        const [queued] = actor.offlineMessages.get('c1');
        expect(queued.expiresAt - before).toBeLessThanOrEqual(60_000 + 1_000);
    });

    it('enforces maxConnectionsPerChannel on subscribe', async () => {
        const { actor } = createActor();
        actor.config = { ...actor.config, maxConnectionsPerChannel: 1 };
        addClient(actor, 'c1', ['news']);
        const sent = addClient(actor, 'c2');

        await actor.handleSubscribe('c2', { type: 'subscribe', channel: 'news', timestamp: 0 });

        expect(actor.clientInfo.get('c2').channels.has('news')).toBe(false);
        expect(sent[0]).toMatchObject({ type: 'error' });
    });

    it('gives the live message the id its kept copy has, so whoever confirms it is not sent it again', async () => {
        const { actor } = createActor();
        const live = addClient(actor, 'c1', ['news']);
        await broadcast(actor, { channels: ['news'], persistForOffline: true });
        expect(live).toHaveLength(1);
        expect(live[0].id).toBeTruthy();
        expect(actor.offlineMessages.get('c1').map((kept: any) => kept.id)).toEqual([live[0].id]);

        await actor.handleAck('c1', { type: 'ack', messageId: live[0].id, channel: 'news', timestamp: 0 });
        await actor.handleSubscribe('c1', { type: 'subscribe', channel: 'news', timestamp: 0 });
        expect(live.filter((message) => message.type === 'message')).toHaveLength(1);
    });

    it('keeps no copy for whoever sent the message', async () => {
        const { actor } = createActor();
        addClient(actor, 'c1', ['news']);
        addClient(actor, 'c2', ['news']);
        actor.config.enablePersistence = true;
        await actor.handleMessage('c1', { type: 'message', channel: 'news', event: 'e', data: {}, requiresAck: true });
        expect(actor.offlineMessages.has('c1')).toBe(false);
        expect(actor.offlineMessages.get('c2')).toHaveLength(1);
    });

    it('hands a kept message over once, when its channel is subscribed again', async () => {
        const { actor } = createActor();
        addClient(actor, 'c1', ['news', 'sport']);
        await broadcast(actor, { channels: ['news', 'sport'], persistForOffline: true });

        // The line broke. The page comes back, and subscribes to one of the two.
        actor.handleDisconnect('c1');
        const back: any[] = [];
        vi.stubGlobal(
            'WebSocketPair',
            class {
                0 = {};
                1 = {
                    readyState: 1,
                    accept: () => {},
                    addEventListener: () => {},
                    send: (m: string) => back.push(JSON.parse(m)),
                };
            },
        );
        // Node has no Response with status 101: the socket is in place by then, and that is all this needs
        await actor.handleWebSocket(new Request('https://actor/'), 'c1').catch(() => undefined);
        await actor.handleSubscribe('c1', { type: 'subscribe', channel: 'news', timestamp: 0 });

        const messages = back.filter((message) => message.type === 'message');
        expect(messages.map((message) => message.channel)).toEqual(['news']);
        expect(messages[0].metadata.offline).toBe(true);

        // Confirmed, so not sent on the next subscribe
        await actor.handleAck('c1', { type: 'ack', messageId: messages[0].id, channel: 'news', timestamp: 0 });
        await actor.handleSubscribe('c1', { type: 'subscribe', channel: 'news', timestamp: 0 });
        expect(back.filter((message) => message.type === 'message')).toHaveLength(1);
    });

    it('stops re-arming the alarm once no offline messages remain', async () => {
        const { actor, state } = createActor();

        await actor.alarm();

        expect(state.storage.setAlarm).not.toHaveBeenCalled();
    });
});
