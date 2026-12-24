import { describe, expect, it } from 'vitest';
import { createPaginatedResponse, pageLinks, parsePaginationParams } from '../pagination';

describe('parsePaginationParams', () => {
    it('gives the most rows a page may have to anyone who asks for more, however many more', () => {
        const perPage = (value: string) => parsePaginationParams(new URLSearchParams({ per_page: value })).perPage;
        expect([perPage('20'), perPage('200'), perPage('5000')]).toEqual([20, 100, 100]);
        expect(parsePaginationParams({ perPage: 5000 }).perPage).toBe(100);
    });

    it('falls back to the default on anything that is not a count', () => {
        for (const value of ['0', '-3', 'ten', '1.5', '']) {
            expect(parsePaginationParams(new URLSearchParams({ per_page: value, page: value }))).toMatchObject({
                page: 1,
                perPage: 15,
            });
        }
    });
});

describe('page links', () => {
    it('keep the search, the filter and the order', () => {
        const links = pageLinks('/api/users?search=ada&order=asc&page=2&perPage=10', {
            page: 2,
            perPage: 10,
            totalPages: 3,
        });
        expect(links.next).toBe('/api/users?search=ada&order=asc&page=3&per_page=10');
        expect(links.prev).toBe('/api/users?search=ada&order=asc&page=1&per_page=10');
    });

    it('lead back to the last page that has rows from past the end', () => {
        const { pagination } = createPaginatedResponse({
            data: [],
            total: 30,
            page: 9,
            perPage: 15,
            path: '/api/users',
        });
        expect(pagination).toMatchObject({ page: 9, totalPages: 2, next: null, prev: '/api/users?page=2&per_page=15' });
    });
});
