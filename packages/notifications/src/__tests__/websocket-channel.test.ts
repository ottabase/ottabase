import { describe, expect, it, vi } from 'vitest';
import { WebSocketChannel } from '../channels/websocket';

const notification = { id: 'n1', recipient: { userId: 'u1' }, payload: { title: 'T', message: 'M' } };

describe('WebSocketChannel', () => {
    it("reports what the room answered, on the person's own channel", async () => {
        const broadcast = vi.fn().mockResolvedValue({ success: true });
        const channel = new WebSocketChannel({ broadcaster: { broadcast } });
        expect(await channel.send(notification)).toMatchObject({ success: true, messageId: 'n1' });
        expect(broadcast.mock.calls[0][0]).toMatchObject({ channels: ['notification:user:u1'], event: 'notification' });

        // The broadcaster does not throw: it says so
        broadcast.mockResolvedValue({ success: false, error: 'Room is down' });
        expect(await channel.send(notification)).toEqual({ success: false, error: 'Room is down' });
        broadcast.mockResolvedValue({ success: false });
        expect(await channel.send(notification)).toEqual({ success: false, error: 'The live message was not sent' });
    });
});
