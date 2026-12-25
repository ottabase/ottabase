import { RelativeTime } from '@/components/RelativeTime';
import { createModelHooks } from '@ottabase/ottaorm/client';
import { Button, Skeleton, Spinner, cn } from '@ottabase/ui';
import { ChevronDown } from 'lucide-react';
import { useId, useState } from 'react';

interface Post {
    id: string;
    title: string;
    excerpt: string | null;
    createdAt: number;
}

const postHooks = createModelHooks<Post>({ entityName: 'posts' });
const PER_PAGE = 4;

/** What opens under a title. Pointing at the title fetched it, so by the time it opens there is nothing to wait for. */
function Excerpt({ id }: { id: string }) {
    const [arrived] = useState(() => performance.now());
    const { data, isPending, dataUpdatedAt } = postHooks.useDetail(id, { meta: { errorPresentation: 'local' } });
    // Compare on one clock: when the data came in, and when this was opened
    const early = Math.round((performance.timeOrigin + arrived - dataUpdatedAt) / 100) / 10;
    if (isPending) return <Skeleton className="h-10" />;
    return (
        <>
            <p className="line-clamp-3 max-w-[62ch] text-sm leading-relaxed text-muted-foreground">
                {data?.excerpt || 'This one has no excerpt.'}
            </p>
            {early > 0 && (
                <p className="pt-2 text-[0.8125rem] text-success-text">Was here {early} s before you opened it</p>
            )}
        </>
    );
}

export function PostPages() {
    const id = useId();
    const [open, setOpen] = useState<string | null>(null);
    const { prefetchDetail } = postHooks.usePrefetch();
    const { data, error, hasNextPage, isFetchingNextPage, fetchNextPage, isPending, refetch } =
        postHooks.useInfiniteList({ orderBy: 'createdAt', orderDirection: 'desc' }, PER_PAGE);
    const posts = data?.pages.flatMap((page) => page.data) ?? [];
    const total = data?.pages[0]?.total ?? 0;

    if (error) {
        return (
            <div className="flex flex-col items-start gap-3 p-5" role="alert">
                <p className="text-sm font-medium">The posts could not be read</p>
                <p className="text-sm text-muted-foreground">{error.message}</p>
                <Button size="sm" variant="outline" onClick={() => void refetch()}>
                    Try again
                </Button>
            </div>
        );
    }

    return (
        <div className="flex min-w-0 flex-col">
            <ul className="flex-1">
                {isPending &&
                    [58, 71, 46, 63].map((width) => (
                        <li key={width} className="flex h-12 items-center border-b px-5">
                            <Skeleton className="h-3.5" style={{ width: `${width}%` }} />
                        </li>
                    ))}
                {posts.map((post) => {
                    const isOpen = open === post.id;
                    return (
                        <li
                            key={post.id}
                            className="border-b duration-slow ease-theme motion-safe:animate-in motion-safe:fade-in-0"
                        >
                            <button
                                type="button"
                                aria-expanded={isOpen}
                                aria-controls={`${id}-${post.id}`}
                                onPointerEnter={() => void prefetchDetail(post.id)}
                                onFocus={() => void prefetchDetail(post.id)}
                                onClick={() => setOpen(isOpen ? null : post.id)}
                                className="flex min-h-12 w-full items-center gap-4 px-5 py-2 text-left text-sm transition-colors duration-fast ease-theme -outline-offset-2 hover:bg-muted"
                            >
                                <span className="min-w-0 flex-1 truncate font-medium">{post.title}</span>
                                <RelativeTime
                                    value={post.createdAt}
                                    className="shrink-0 text-[0.8125rem] text-muted-foreground max-sm:hidden"
                                />
                                <ChevronDown
                                    className={cn(
                                        'size-4 shrink-0 text-muted-foreground transition-transform duration-normal ease-theme',
                                        isOpen && 'rotate-180',
                                    )}
                                />
                            </button>
                            {isOpen && (
                                <div
                                    id={`${id}-${post.id}`}
                                    className="px-5 pb-4 pt-1 duration-normal ease-theme motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-1"
                                >
                                    <Excerpt id={post.id} />
                                </div>
                            )}
                        </li>
                    );
                })}
                {data && posts.length === 0 && (
                    <li className="px-5 py-10 text-center text-sm text-muted-foreground">
                        No posts yet. Write one in the blog admin and it shows here.
                    </li>
                )}
            </ul>
            <div className="flex min-h-14 items-center justify-between gap-4 px-5 text-sm">
                <span className="tabular-nums text-muted-foreground">
                    {data ? `${posts.length} of ${total}` : 'Reading'}
                </span>
                {hasNextPage && (
                    <Button
                        variant="outline"
                        size="sm"
                        disabled={isFetchingNextPage}
                        onClick={() => void fetchNextPage()}
                    >
                        {isFetchingNextPage && <Spinner />}
                        {total - posts.length < PER_PAGE
                            ? `Load the last ${total - posts.length}`
                            : `Load ${PER_PAGE} more`}
                    </Button>
                )}
            </div>
        </div>
    );
}
