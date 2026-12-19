import { describe, expect, it } from 'vitest';
import { isLivePostStatus, offersPostStatus } from '../blogStatuses';

describe('offersPostStatus', () => {
    const statuses = ['draft', 'published', 'archived', 'scheduled'];

    it('offers every status to someone who may publish', () => {
        expect(statuses.filter((s) => offersPostStatus(s, true))).toEqual(statuses);
    });

    it('offers only draft and archived to someone who may not publish', () => {
        expect(statuses.filter((s) => offersPostStatus(s, false, 'draft'))).toEqual(['draft', 'archived']);
    });

    it('keeps the live status an item already has, so the select can still show it', () => {
        expect(statuses.filter((s) => offersPostStatus(s, false, 'published'))).toEqual([
            'draft',
            'published',
            'archived',
        ]);
    });

    it('treats published and scheduled as live', () => {
        expect(statuses.filter(isLivePostStatus)).toEqual(['published', 'scheduled']);
    });
});
