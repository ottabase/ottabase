import { afterEach, describe, expect, it, vi } from 'vitest';
import { createOttablogPackage, OTTABLOG_PUBLISH_HANDLER } from '../manifest';
import { Post, PostTranslation } from '../ottaorm-models';

afterEach(() => vi.restoreAllMocks());

const run = () => createOttablogPackage().cron![OTTABLOG_PUBLISH_HANDLER].handler({ env: {} } as never);

describe('the scheduled publishing task', () => {
    it('comes with the package, every minute, beside the tasks an app adds', () => {
        const extra = { description: 'Mine', handler: async () => {} };
        const { cron } = createOttablogPackage({ cron: { 'app:mine': extra } });
        expect(Object.keys(cron!)).toEqual([OTTABLOG_PUBLISH_HANDLER, 'app:mine']);
        expect(cron![OTTABLOG_PUBLISH_HANDLER].schedule).toBe('* * * * *');
    });

    it('publishes posts and translations until nothing is due', async () => {
        const posts = vi
            .spyOn(Post, 'publishScheduled')
            .mockResolvedValueOnce({ posts: [], hasMore: true } as never)
            .mockResolvedValueOnce({ posts: [], hasMore: false } as never);
        const translations = vi
            .spyOn(PostTranslation, 'publishScheduled')
            .mockResolvedValue({ translations: [], hasMore: false } as never);
        await run();
        expect(posts).toHaveBeenCalledTimes(2);
        expect(translations).toHaveBeenCalledOnce();
    });

    it('stops after a few batches, so one run cannot use up its time', async () => {
        const posts = vi.spyOn(Post, 'publishScheduled').mockResolvedValue({ posts: [], hasMore: true } as never);
        vi.spyOn(PostTranslation, 'publishScheduled').mockResolvedValue({ translations: [], hasMore: false } as never);
        await run();
        expect(posts).toHaveBeenCalledTimes(5);
    });
});
