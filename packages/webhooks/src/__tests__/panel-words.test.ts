import { describe, expect, it } from 'vitest';
import { answered, endpointHealth, listensTo } from '../react/words';

const now = Date.parse('2026-12-01T12:00:00Z');
const endpoint = {
    enabled: true,
    lastStatus: 'success' as string | null,
    lastStatusCode: 200 as number | null,
    lastDeliveryAt: now - 3_600_000,
    consecutiveFailures: 0,
};
const health = (over: Partial<typeof endpoint>) => endpointHealth({ ...endpoint, ...over } as never, now);

describe('what the webhooks panel says', () => {
    it('says how an endpoint is doing', () => {
        expect(health({})).toEqual({ tone: 'green', label: 'Answered 200, 1 hour ago' });
        expect(health({ lastStatus: null })).toEqual({ tone: 'neutral', label: 'Nothing sent yet' });
        expect(health({ lastStatus: 'failed', lastStatusCode: null, consecutiveFailures: 3 })).toEqual({
            tone: 'red',
            label: 'No answer, 1 hour ago. 3 failed in a row',
        });
        // A paused endpoint is paused, whatever happened last
        expect(health({ enabled: false, lastStatus: 'failed' }).tone).toBe('neutral');
    });

    it('says what a delivery got back', () => {
        expect(answered({ status: 'success', statusCode: 204, error: null })).toBe('Answered 204');
        expect(answered({ status: 'failed', statusCode: 500, error: 'HTTP 500' })).toBe('Answered 500');
        expect(answered({ status: 'failed', statusCode: null, error: 'request failed' })).toBe('Request failed');
        expect(answered({ status: 'failed', statusCode: null, error: null })).toBe('No answer');
    });

    it('tells every event from a list of them', () => {
        expect(listensTo(['*'])).toBeNull();
        expect(listensTo([])).toBeNull();
        expect(listensTo(['post.published'])).toEqual(['post.published']);
    });
});
