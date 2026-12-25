// useServerTable against the answer /api/ottaorm gives: { data, pagination: { total, page, perPage, totalPages } }.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { useServerTable, type UseServerTableOptions } from '../src';

type Row = { id: string; [key: string]: unknown };
const ROWS: Row[] = Array.from({ length: 25 }, (_, index) => ({ id: `r${index + 1}` }));

/** The route: it refuses limit/offset next to page/perPage, and its total is only there under `pagination`. */
const route = () =>
    vi.fn(async (url: string, _options?: { signal?: AbortSignal }) => {
        const query = new URL(url, 'http://localhost').searchParams;
        const page = Number(query.get('page'));
        const perPage = Number(query.get('perPage'));
        const rows = query.get('search') ? ROWS.slice(0, 3) : ROWS;
        return {
            data: rows.slice((page - 1) * perPage, page * perPage),
            pagination: { page, perPage, total: rows.length, totalPages: Math.ceil(rows.length / perPage) },
        };
    });

function open(options: Partial<UseServerTableOptions<Row>> = {}) {
    const fetcher = route();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const hook = renderHook(
        () => useServerTable<Row>({ entityName: 'todos', columns: [{ id: 'id' }], perPage: 10, fetcher, ...options }),
        {
            wrapper: ({ children }: { children: ReactNode }) => (
                <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
            ),
        },
    );
    const ids = () => hook.result.current.table.getRowModel().rows.map((row) => row.id);
    return { ...hook, fetcher, queryClient, ids };
}

describe('useServerTable', () => {
    it('turns the page, and keeps the rows and the total on screen until the next ones are here', async () => {
        const { result, fetcher, ids } = open();
        await waitFor(() => expect(result.current.pagination.total).toBe(25));
        expect(result.current.table.getPageCount()).toBe(3);
        expect(result.current.table.getCanNextPage()).toBe(true);
        expect(fetcher.mock.calls[0]![0]).toBe('/api/ottaorm/todos?page=1&perPage=10');

        act(() => result.current.table.nextPage());
        expect(result.current).toMatchObject({ isLoading: false, isFetching: true });
        expect(result.current.pagination).toEqual({ page: 2, perPage: 10, total: 25 });
        await waitFor(() => expect(ids()[0]).toBe('r11'));

        act(() => result.current.table.nextPage());
        await waitFor(() => expect(ids()).toEqual(['r21', 'r22', 'r23', 'r24', 'r25']));
        expect(result.current.table.getCanNextPage()).toBe(false);
    });

    it('starts at page one for a search and for a new order', async () => {
        const { result, fetcher } = open({ defaultSort: 'createdAt', defaultSortDirection: 'desc' });
        await waitFor(() => expect(result.current.pagination.total).toBe(25));
        act(() => result.current.table.nextPage());
        act(() => result.current.setSearchQuery('milk'));
        await waitFor(() => expect(result.current.pagination).toEqual({ page: 1, perPage: 10, total: 3 }));
        expect(fetcher.mock.lastCall![0]).toBe(
            '/api/ottaorm/todos?page=1&perPage=10&orderBy=createdAt&orderDirection=desc&search=milk',
        );

        act(() => result.current.setSearchQuery(''));
        await waitFor(() => expect(result.current.pagination.total).toBe(25));
        act(() => result.current.table.nextPage());
        act(() => result.current.table.setSorting([{ id: 'id', desc: false }]));
        await waitFor(() => expect(result.current.pagination.page).toBe(1));
        expect(fetcher.mock.lastCall![0]).toContain('page=1&perPage=10&orderBy=id&orderDirection=asc');
    });

    it('steps back when the rows of its last page are gone', async () => {
        let left = ROWS;
        const fetcher = vi.fn(async (url: string) => {
            const page = Number(new URL(url, 'http://localhost').searchParams.get('page'));
            return { data: left.slice((page - 1) * 10, page * 10), pagination: { total: left.length } };
        });
        const { result, ids, queryClient } = open({ fetcher });
        await waitFor(() => expect(result.current.pagination.total).toBe(25));
        act(() => result.current.table.setPageIndex(2));
        await waitFor(() => expect(ids()[0]).toBe('r21'));

        left = ROWS.slice(0, 20);
        await act(() => queryClient.invalidateQueries({ queryKey: ['todos'] }));
        await waitFor(() => expect(ids()[0]).toBe('r11'));
        expect(result.current.pagination).toEqual({ page: 2, perPage: 10, total: 20 });

        left = [];
        await act(() => queryClient.invalidateQueries({ queryKey: ['todos'] }));
        await waitFor(() => expect(result.current.pagination).toEqual({ page: 1, perPage: 10, total: 0 }));
    });

    it("asks through the app's own client, which can cancel, and follows its invalidations", async () => {
        const { result, fetcher, queryClient } = open({ apiPath: '/api/mine' });
        await waitFor(() => expect(result.current.pagination.total).toBe(25));
        expect(fetcher).toHaveBeenCalledWith('/api/mine?page=1&perPage=10', { signal: expect.any(AbortSignal) });

        // What the model hooks do after a create, an update or a delete
        await act(() => queryClient.invalidateQueries({ queryKey: ['todos'] }));
        expect(fetcher).toHaveBeenCalledTimes(2);
    });

    it('reports what the client threw', async () => {
        const { result } = open({ fetcher: vi.fn().mockRejectedValue(new Error('Forbidden')) });
        await waitFor(() => expect(result.current.error?.message).toBe('Forbidden'));
    });
});
