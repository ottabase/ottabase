import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RealtimeClient } from '../client/RealtimeClient';
import { ConnectionState } from '../types';

/** A socket whose events the test fires. As in a browser, `close()` answers later, not at once. */
class FakeSocket extends EventTarget {
    static OPEN = 1;
    static made: FakeSocket[] = [];
    readyState = 0;
    sent: string[] = [];
    constructor(readonly url: string) {
        super();
        FakeSocket.made.push(this);
    }
    send(data: string) {
        this.sent.push(data);
    }
    close() {
        setTimeout(() => this.drop(), 5);
    }
    open() {
        this.readyState = 1;
        this.dispatchEvent(new Event('open'));
    }
    drop() {
        this.readyState = 3;
        this.dispatchEvent(new Event('close'));
    }
}

const client = () => new RealtimeClient({ url: 'wss://example.com/ws', clientId: 'c1', reconnectInterval: 100 });

describe('RealtimeClient', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        FakeSocket.made = [];
        vi.stubGlobal('WebSocket', FakeSocket);
    });
    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('stays disconnected once told to', async () => {
        const realtime = client();
        await realtime.connect();
        FakeSocket.made[0].open();
        expect(realtime.getState()).toBe(ConnectionState.CONNECTED);
        realtime.disconnect();
        await vi.advanceTimersByTimeAsync(60_000);
        expect(FakeSocket.made).toHaveLength(1);
        expect(realtime.getState()).toBe(ConnectionState.DISCONNECTED);
    });

    it('comes back by itself when the connection drops, and subscribes again', async () => {
        const realtime = client();
        await realtime.connect();
        FakeSocket.made[0].open();
        realtime.subscribe('org-1', () => {});
        FakeSocket.made[0].drop();
        await vi.advanceTimersByTimeAsync(60_000);
        expect(FakeSocket.made.length).toBeGreaterThan(1);
        const next = FakeSocket.made[1];
        next.open();
        expect(next.sent.some((message) => message.includes('org-1'))).toBe(true);
        realtime.disconnect();
    });

    it('hands a repeated message on once, and confirms it each time', async () => {
        const realtime = client();
        await realtime.connect();
        const socket = FakeSocket.made[0];
        socket.open();
        const seen: unknown[] = [];
        realtime.subscribe('news', (_event, data) => seen.push(data));
        const arrive = (message: object) =>
            socket.dispatchEvent(
                new MessageEvent('message', {
                    data: JSON.stringify({
                        type: 'message',
                        channel: 'news',
                        event: 'e',
                        requiresAck: true,
                        ...message,
                    }),
                }),
            );

        arrive({ id: 'm1', data: 1 });
        // The confirmation was lost with the line, so the room sends it again
        arrive({ id: 'm1', data: 1, metadata: { offline: true } });
        arrive({ id: 'm2', data: 2 });
        // Without an id there is nothing to compare
        arrive({ data: 3 });
        arrive({ data: 3 });

        expect(seen).toEqual([1, 2, 3, 3]);
        const confirmed = socket.sent.map((text) => JSON.parse(text)).filter((message) => message.type === 'ack');
        expect(confirmed.map((message) => message.messageId)).toEqual(['m1', 'm1', 'm2']);
        realtime.disconnect();
    });

    it('opens one socket for two calls, and a fresh one after a disconnect', async () => {
        const realtime = client();
        await Promise.all([realtime.connect(), realtime.connect()]);
        expect(FakeSocket.made).toHaveLength(1);
        realtime.disconnect();
        await realtime.connect();
        FakeSocket.made[1].open();
        // The first socket's late goodbye does not touch the second
        await vi.advanceTimersByTimeAsync(50);
        expect(realtime.getState()).toBe(ConnectionState.CONNECTED);
        expect(FakeSocket.made).toHaveLength(2);
        realtime.disconnect();
    });
});
