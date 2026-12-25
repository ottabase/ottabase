/**
 * Every row of a small list. The API hands out pages (15 rows unless asked for more, 100 at most), so a plain list read
 * showed the first 15 tags of 57 and a post's picker could not name the rest.
 */
import type { createModelHooks } from '@ottabase/ottaorm/client';
import { useEffect, useMemo } from 'react';

const PAGE = 100;

type Hooks<T extends { id: string }> = Pick<ReturnType<typeof createModelHooks<T>>, 'useInfiniteList'>;

export function useEveryRow<T extends { id: string }>(
    hooks: Hooks<T>,
    options?: Parameters<Hooks<T>['useInfiniteList']>[0],
    { enabled = true }: { enabled?: boolean } = {},
) {
    const { data, isLoading, error, refetch, hasNextPage, isFetchingNextPage, isError, fetchNextPage } =
        // The page that asked says when it fails
        hooks.useInfiniteList(options, PAGE, { enabled, meta: { errorPresentation: 'inline' } });

    useEffect(() => {
        if (hasNextPage && !isFetchingNextPage && !isError) void fetchNextPage();
    }, [hasNextPage, isFetchingNextPage, isError, fetchNextPage]);

    const rows = useMemo(() => data?.pages.flatMap((page) => page.data) ?? [], [data]);
    return {
        rows,
        isLoading,
        error,
        refetch,
        /** All of them are here. Until then a comparison with the list would be wrong. */
        loaded: data !== undefined && !hasNextPage,
    };
}
