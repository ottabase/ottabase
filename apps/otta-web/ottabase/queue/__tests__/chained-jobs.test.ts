// A job sent with `then`: the jobs under it go out on the app's own queue once the first one is done.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { packages } from '../../packages';
import { createAppQueueHandler } from '../index';

describe('chained jobs', () => {
    afterEach(() => vi.restoreAllMocks());

    it('are sent to the queue of the app', async () => {
        vi.spyOn(packages, 'queue').mockReturnValue({ 'shop:charge': async () => undefined });
        vi.spyOn(console, 'log').mockImplementation(() => {});
        const send = vi.fn(async () => undefined);
        const message = {
            id: 'm1',
            body: {
                type: 'shop:charge',
                payload: { orderId: '1042' },
                meta: { id: 'j1', attempts: 0, chain: [{ type: 'shop:send-receipt', payload: { orderId: '1042' } }] },
            },
            attempts: 1,
            ack: vi.fn(),
            retry: vi.fn(),
        };

        await createAppQueueHandler()(
            { queue: 'jobs', messages: [message] } as never,
            { OBCF_QUEUE: { send } } as never,
        );

        expect(send).toHaveBeenCalledWith(
            expect.objectContaining({ type: 'shop:send-receipt', payload: { orderId: '1042' } }),
            expect.anything(),
        );
        expect(message.ack).toHaveBeenCalled();
    });
});
