import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { api, isApiError } from '@/lib/api';
import type { PaginatedResponse } from '@/lib/api-types';
import { useApiQuery } from '@ottabase/ottaorm/client';
import {
    Button,
    ConfirmDialog,
    Empty,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    PageHeader,
    Pager,
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
    Sheet,
    SheetContent,
    SkeletonRows,
} from '@ottabase/ui';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ChartLine, Link2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { CLICK_DAYS, LinkClicks, useClickTotals } from './components/LinkClicks';
import { ShortlinkForm } from './components/ShortlinkForm';
import { ShortlinkItem } from './components/ShortlinkItem';
import { ShortlinkMaker } from './components/ShortlinkMaker';
import type { ShortlinkRow } from './links';

type ShortlinksResponse = PaginatedResponse<ShortlinkRow>;

const PAGE_SIZES = [5, 10, 15, 25, 50];

export function ShortlinksPage() {
    const queryClient = useQueryClient();
    const [page, setPage] = useState(1);
    const [perPage, setPerPage] = useState(15);
    // The link stays while the sheet slides away
    const [edited, setEdited] = useState<ShortlinkRow | null>(null);
    const [editing, setEditing] = useState(false);
    const [made, setMade] = useState<{ id: string; code: string; from: string } | null>(null);
    const [deleting, setDeleting] = useState<ShortlinkRow | null>(null);
    const [busy, setBusy] = useState(false);

    const { data, error, isLoading, refetch } = useApiQuery<ShortlinksResponse>({
        entity: 'shortlinks',
        queryKey: ['list', page, perPage],
        endpoint: `/api/shortlinks?page=${page}&per_page=${perPage}`,
        queryOptions: { placeholderData: (previous) => previous, meta: { errorPresentation: 'local' } },
    });
    const links = data?.data ?? [];
    const pagination = data?.pagination ?? null;
    const totals = useClickTotals();

    // The last link of the last page was deleted: go to where the links are.
    useEffect(() => {
        if (pagination && pagination.totalPages > 0 && page > pagination.totalPages) setPage(pagination.totalPages);
    }, [page, pagination]);

    const refresh = () => queryClient.invalidateQueries({ queryKey: ['shortlinks'] });

    // The app's redirect-only domain is on every row the API answers with; without one, links live under /s/.
    const branded = links.find((link) => link.shortUrl);
    const base = branded?.shortUrl
        ? branded.shortUrl.slice(0, -branded.shortCode.length)
        : `${window.location.origin}/s/`;
    const addressOf = (link: ShortlinkRow) => link.shortUrl ?? `${window.location.origin}/s/${link.shortCode}`;

    const remove = async () => {
        if (!deleting) return;
        setBusy(true);
        try {
            await api(`/api/shortlinks/${deleting.id}`, { method: 'DELETE' });
            if (made?.id === deleting.id) setMade(null);
            await refresh();
            toast.success(`Deleted /${deleting.shortCode}`);
            setDeleting(null);
        } catch (failure) {
            toast.error(isApiError(failure) ? failure.message : 'The link was not deleted. Try again in a moment.');
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="flex flex-col gap-8">
            <PageHeader
                title="Shortlinks"
                description="A short address for a long one. Change where it goes whenever you like; what you printed keeps working."
                actions={
                    <Button variant="outline" asChild>
                        <Link to="/admin/growth/analytics" search={{ tab: 'shortlinks' }}>
                            <ChartLine className="draw-line" />
                            See all clicks
                        </Link>
                    </Button>
                }
            />

            <ShortlinkMaker
                base={base}
                made={made && { url: `${base}${made.code}`, from: made.from }}
                onMade={async (link) => {
                    setMade({ id: link.id, code: link.shortCode, from: link.fullUrl });
                    setPage(1);
                    await refresh();
                }}
                onClear={() => setMade(null)}
            />

            {isLoading ? (
                <SkeletonRows label="Loading shortlinks" rows={5} />
            ) : error ? (
                <ApiErrorDisplay what="The links" error={error} onRetry={() => void refetch()} />
            ) : links.length === 0 ? (
                <Empty>
                    <EmptyIcon>
                        <Link2 />
                    </EmptyIcon>
                    <EmptyTitle>No links yet</EmptyTitle>
                    <EmptyDescription>
                        Paste an address above. It gets a short one, and this is where you change it later.
                    </EmptyDescription>
                </Empty>
            ) : (
                <section aria-label="Your links" className="flex flex-col gap-3">
                    <div className="flex items-baseline justify-between gap-4 text-sm text-muted-foreground">
                        <h2 className="text-lg font-semibold leading-snug tracking-[-0.025em] text-foreground">
                            {pagination?.total ?? links.length}{' '}
                            {(pagination?.total ?? links.length) === 1 ? 'link' : 'links'}
                        </h2>
                        {totals.notSetUp ? (
                            <Link to="/admin/growth/analytics" search={{ tab: 'shortlinks' }} className="link-line">
                                Connect analytics to see clicks here
                            </Link>
                        ) : (
                            totals.of('') !== null && <span>Clicks, last {CLICK_DAYS} days</span>
                        )}
                    </div>
                    <ul className="divide-y overflow-hidden rounded-xl border">
                        {links.map((link) => {
                            const total = totals.of(link.shortCode);
                            return (
                                <ShortlinkItem
                                    key={link.id}
                                    link={link}
                                    url={addressOf(link)}
                                    fresh={made?.id === link.id}
                                    onEdit={() => {
                                        setEdited(link);
                                        setEditing(true);
                                    }}
                                    onDelete={() => setDeleting(link)}
                                    clicks={total === null ? null : <LinkClicks code={link.shortCode} total={total} />}
                                />
                            );
                        })}
                    </ul>
                    {pagination && pagination.total > (PAGE_SIZES[0] ?? 0) && (
                        <Pager
                            page={pagination.page}
                            totalPages={pagination.totalPages}
                            total={pagination.total}
                            noun="links"
                            onPage={setPage}
                        >
                            <Select
                                value={String(perPage)}
                                onValueChange={(value) => {
                                    setPerPage(Number(value));
                                    setPage(1);
                                }}
                            >
                                <SelectTrigger aria-label="Links on a page" className="h-8 w-auto gap-2">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {PAGE_SIZES.map((size) => (
                                        <SelectItem key={size} value={String(size)}>
                                            {size} a page
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </Pager>
                    )}
                </section>
            )}

            <Sheet open={editing} onOpenChange={setEditing}>
                <SheetContent>
                    {edited && (
                        <ShortlinkForm
                            key={edited.id}
                            shortlink={edited}
                            base={addressOf(edited).slice(0, -edited.shortCode.length)}
                            onCancel={() => setEditing(false)}
                            onSaved={async () => {
                                await refresh();
                                setEditing(false);
                                toast.success('Link saved');
                            }}
                        />
                    )}
                </SheetContent>
            </Sheet>

            <ConfirmDialog
                open={deleting !== null}
                onOpenChange={(open) => !open && !busy && setDeleting(null)}
                tone="destructive"
                title={`Delete /${deleting?.shortCode ?? ''}?`}
                description="Anyone who opens it will be told the link does not exist. If it is only going to the wrong place, edit it instead."
                confirmLabel="Delete link"
                cancelLabel="Cancel"
                confirmProps={{ disabled: busy }}
                cancelProps={{ disabled: busy }}
                onConfirm={(event) => {
                    event.preventDefault();
                    void remove();
                }}
            />
        </div>
    );
}
