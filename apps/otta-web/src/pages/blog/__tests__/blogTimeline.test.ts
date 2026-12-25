import { describe, expect, it } from 'vitest';
import { arrangeFrontPage, matchesFilter, monthsOf, partitionBlogTimeline } from '../blogTimeline';

describe('partitionBlogTimeline', () => {
    it('keeps blurbs and ordinary photo journals interleaved in source chronology', () => {
        const ordered = [
            { id: 'article-new', contentType: 'blog' as const, isFeatured: false },
            { id: 'thought', contentType: 'blurb' as const, isFeatured: true },
            { id: 'travel-log', contentType: 'photo' as const, isFeatured: false },
            { id: 'article-featured', contentType: 'blog' as const, isFeatured: true },
            { id: 'photo-featured', contentType: 'photo' as const, isFeatured: true },
            { id: 'article-old', contentType: 'news' as const, isFeatured: false },
        ];

        const result = partitionBlogTimeline(ordered);

        expect(result.featuredPosts.map((post) => post.id)).toEqual(['article-featured', 'photo-featured']);
        expect(result.timelinePosts.map((post) => post.id)).toEqual([
            'article-new',
            'thought',
            'travel-log',
            'article-old',
        ]);
    });
});

describe('arrangeFrontPage', () => {
    const post = (id: string, isFeatured = false, contentType: 'blog' | 'blurb' | 'photo' = 'blog') => ({
        id,
        isFeatured,
        contentType,
    });
    const ids = ({ lead, pair, rest }: ReturnType<typeof arrangeFrontPage<ReturnType<typeof post>>>) => [
        lead?.id ?? null,
        pair.map((p) => p.id),
        rest.map((p) => p.id),
    ];

    it('leads with the newest featured post, pairs the next two, and keeps the rest in order', () => {
        const posts = [
            post('a'),
            post('b', true),
            post('c'),
            post('d', true, 'photo'),
            post('e', true),
            post('f', true),
        ];
        expect(ids(arrangeFrontPage(posts))).toEqual(['b', ['d', 'e'], ['a', 'c', 'f']]);
    });

    it('returns a lone second feature to its place in time', () => {
        expect(ids(arrangeFrontPage([post('a', true), post('b'), post('c', true)]))).toEqual(['a', [], ['b', 'c']]);
    });

    it('leads with the newest real post when nothing is featured, and with nothing when there are only thoughts', () => {
        expect(ids(arrangeFrontPage([post('t', true, 'blurb'), post('a'), post('b')]))).toEqual(['a', [], ['t', 'b']]);
        expect(ids(arrangeFrontPage([post('t', false, 'blurb')]))).toEqual([null, [], ['t']]);
        expect(ids(arrangeFrontPage([]))).toEqual([null, [], []]);
    });
});

describe('monthsOf', () => {
    it('groups by UTC month in the order given, and keeps posts without a date', () => {
        const months = monthsOf([
            { id: 'a', publishedAt: '2026-12-31T23:59:00Z' },
            { id: 'b', publishedAt: Date.parse('2026-12-01T00:00:00Z') },
            { id: 'c', publishedAt: '2026-11-30T23:59:00Z' },
            { id: 'd', publishedAt: null },
        ]);
        expect(months.map((month) => [month.key, month.posts.map((post) => post.id)])).toEqual([
            ['2026-12', ['a', 'b']],
            ['2026-11', ['c']],
            ['undated', ['d']],
        ]);
        expect(months[0].date?.toISOString()).toBe('2026-12-01T00:00:00.000Z');
        expect(months[2].date).toBeNull();
    });
});

describe('matchesFilter', () => {
    const thought = { contentType: 'blurb' as const, seriesId: null, title: 'A line', blurbText: 'Burned the toast' };
    const none = { contentType: '' as const, seriesId: '', search: '' };

    it('answers for type, series and words at once', () => {
        expect(matchesFilter(thought, none)).toBe(true);
        expect(matchesFilter(thought, { ...none, contentType: 'blog' })).toBe(false);
        expect(matchesFilter(thought, { ...none, seriesId: 's1' })).toBe(false);
        expect(matchesFilter(thought, { ...none, search: '  TOAST ' })).toBe(true);
        expect(matchesFilter(thought, { ...none, contentType: 'blurb', search: 'bread' })).toBe(false);
    });
});
