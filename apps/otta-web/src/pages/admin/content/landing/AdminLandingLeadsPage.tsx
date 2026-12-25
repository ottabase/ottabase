// /admin/content/landing/leads: the inbox of the landing site. What visitors sent through its
// contact and signup sections, listed on the left and read on the right: reply, mark, delete, export.

import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { RelativeTime } from '@/components/RelativeTime';
import { usePageName } from '@/hooks/usePageName';
import { getErrorMessage } from '@/lib/api';
import type { LeadData, LeadKind } from '@ottabase/ottalanding';
import {
    Button,
    ConfirmDialog,
    CopyButton,
    CountBadge,
    DataList,
    DataListItem,
    DataListLabel,
    DataListValue,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    PageHeader,
    SkeletonRows,
    ToggleGroup,
    ToggleGroupItem,
} from '@ottabase/ui';
import { formatDateForUser } from '@ottabase/utils/timezone';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ChevronLeft, Download, Inbox, Mail, MailOpen, Reply, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { toast } from 'sonner';
import { LEADS_QUERY_KEY, leadsApi, publicUrl, useLanding, useLeads } from './landingApi';

const FILTERS: { value: 'all' | LeadKind; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'contact', label: 'Messages' },
    { value: 'signup', label: 'Signups' },
];

const EMPTY = {
    all: 'Add a contact form or an email signup to a page. What people send lands here.',
    contact: 'No messages yet. They come from a contact form section on any page.',
    signup: 'No signups yet. They come from an email signup section on any page.',
};

export function AdminLandingLeadsPage() {
    usePageName('Inbox');
    const queryClient = useQueryClient();
    const [filter, setFilter] = useState<'all' | LeadKind>('all');
    const [openId, setOpenId] = useState<string | null>(null);
    const kind = filter === 'all' ? undefined : filter;
    const leads = useLeads(kind);
    const { data: landing } = useLanding();
    const first = leads.data?.pages[0];
    const items = leads.data?.pages.flatMap((p) => p.leads) ?? [];
    const open = items.find((l) => l.id === openId);

    const setRead = useMutation({
        mutationFn: ({ id, read }: { id: string; read: boolean }) => leadsApi.setRead(id, read),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: LEADS_QUERY_KEY }),
        onError: (err) => toast.error(getErrorMessage(err)),
    });
    const show = (lead: LeadData) => {
        setOpenId(lead.id);
        // Opening an entry reads it.
        if (!lead.read) setRead.mutate({ id: lead.id, read: true });
    };

    const exportCsv = useMutation({
        mutationFn: () => leadsApi.csv(kind),
        onSuccess: (blob) => {
            const a = Object.assign(document.createElement('a'), {
                href: URL.createObjectURL(blob),
                download: `inbox-${new Date().toISOString().slice(0, 10)}.csv`,
            });
            a.click();
            URL.revokeObjectURL(a.href);
        },
        onError: (err) => toast.error(getErrorMessage(err)),
    });

    return (
        <div className="flex flex-col gap-8">
            <PageHeader
                title={
                    <>
                        Inbox
                        {first?.unread ? (
                            <CountBadge className="font-sans tracking-normal">{first.unread} new</CountBadge>
                        ) : null}
                    </>
                }
                description={
                    landing && !landing.site.leadEmail ? (
                        <>
                            What people send through your landing site.{' '}
                            <Link
                                to="/admin/content/landing"
                                hash="settings"
                                className="font-medium text-foreground underline decoration-input underline-offset-4 transition hover:decoration-current"
                            >
                                Get it by email too
                            </Link>
                        </>
                    ) : (
                        'What people send through your landing site.'
                    )
                }
                actions={
                    <Button
                        variant="outline"
                        onClick={() => exportCsv.mutate()}
                        disabled={!first?.total}
                        loading={exportCsv.isPending}
                    >
                        <Download className="draw-line" aria-hidden />
                        Export CSV
                    </Button>
                }
            />

            <div className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
                    <ToggleGroup
                        type="single"
                        value={filter}
                        onValueChange={(v) => {
                            if (!v) return;
                            setFilter(v as typeof filter);
                            setOpenId(null);
                        }}
                        aria-label="Show"
                    >
                        {FILTERS.map((f) => (
                            <ToggleGroupItem key={f.value} value={f.value}>
                                {f.label}
                            </ToggleGroupItem>
                        ))}
                    </ToggleGroup>
                    {first && first.total > 0 && (
                        <p role="status" className="text-sm tabular-nums text-muted-foreground">
                            {first.total.toLocaleString()} {first.total === 1 ? 'entry' : 'entries'}
                        </p>
                    )}
                </div>

                {leads.isLoading ? (
                    <SkeletonRows rows={5} label="Loading the inbox" />
                ) : leads.error ? (
                    <ApiErrorDisplay what="The inbox" error={leads.error} onRetry={() => void leads.refetch()} />
                ) : items.length === 0 ? (
                    <Empty>
                        <EmptyIcon>
                            <Inbox aria-hidden />
                        </EmptyIcon>
                        <EmptyTitle>Nothing here yet</EmptyTitle>
                        <EmptyDescription>{EMPTY[filter]}</EmptyDescription>
                        <EmptyContent>
                            <Button asChild variant="outline">
                                <Link to="/admin/content/landing">See your pages</Link>
                            </Button>
                        </EmptyContent>
                    </Empty>
                ) : (
                    <div className="grid overflow-hidden rounded-xl border lg:h-[calc(100dvh-var(--header-h)-15rem)] lg:min-h-[26rem] lg:grid-cols-[22rem_minmax(0,1fr)]">
                        <div className={`min-h-0 lg:overflow-y-auto lg:border-r ${open ? 'max-lg:hidden' : ''}`}>
                            <ul className="divide-y" onKeyDown={arrowKeys}>
                                {items.map((lead) => (
                                    <li key={lead.id}>
                                        <LeadRow lead={lead} current={lead.id === openId} onOpen={() => show(lead)} />
                                    </li>
                                ))}
                            </ul>
                            {leads.hasNextPage && (
                                <div className="border-t p-3 text-center">
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => leads.fetchNextPage()}
                                        loading={leads.isFetchingNextPage}
                                    >
                                        Show older ones
                                    </Button>
                                </div>
                            )}
                        </div>
                        <div className={`min-h-0 min-w-0 lg:overflow-y-auto ${open ? '' : 'max-lg:hidden'}`}>
                            {open ? (
                                <LeadDetail
                                    key={open.id}
                                    lead={open}
                                    pageUrl={landing && publicUrl(landing.site, open.pagePath)}
                                    onClose={() => {
                                        setOpenId(null);
                                        // On a phone the list was gone: back to the row it was opened from.
                                        requestAnimationFrame(() =>
                                            document.getElementById(`lead-${open.id}`)?.focus(),
                                        );
                                    }}
                                    onToggleRead={() => {
                                        setRead.mutate({ id: open.id, read: !open.read });
                                        // Left open, a message marked unread would be read again at once.
                                        if (open.read) setOpenId(null);
                                    }}
                                    busy={setRead.isPending}
                                />
                            ) : (
                                <div className="flex h-full flex-col items-center justify-center gap-1 p-8 text-center text-sm text-muted-foreground">
                                    <MailOpen className="mb-2 size-5" aria-hidden />
                                    <p>Pick an entry to read it here.</p>
                                </div>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

/** Up and down move through the list, as in a mail program. Enter opens. */
function arrowKeys(e: KeyboardEvent<HTMLUListElement>) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const rows = [...e.currentTarget.querySelectorAll('button')];
    const at = rows.indexOf(document.activeElement as HTMLButtonElement);
    const next = rows[at + (e.key === 'ArrowDown' ? 1 : -1)];
    if (at < 0 || !next) return;
    e.preventDefault();
    next.focus();
}

const senderOf = (lead: LeadData) => (lead.kind === 'signup' ? lead.email : lead.name || lead.email);

function LeadRow({ lead, current, onOpen }: { lead: LeadData; current: boolean; onOpen: () => void }) {
    return (
        <button
            type="button"
            id={`lead-${lead.id}`}
            onClick={onOpen}
            aria-current={current || undefined}
            className="grid w-full grid-cols-[0.5rem_minmax(0,1fr)] gap-x-3 px-4 py-3.5 text-left -outline-offset-2 transition duration-fast hover:bg-muted/60 aria-[current]:bg-accent"
        >
            <span
                aria-hidden
                className={`mt-1.5 size-2 rounded-full transition duration-normal ${lead.read ? 'scale-0' : 'bg-primary'}`}
            />
            <span className="min-w-0">
                <span className="flex items-baseline justify-between gap-3">
                    <span className={`truncate text-sm ${lead.read ? 'font-medium' : 'font-semibold'}`}>
                        {senderOf(lead)}
                        {!lead.read && <span className="sr-only"> (new)</span>}
                    </span>
                    <RelativeTime value={lead.createdAt} className="shrink-0 text-xs text-muted-foreground" />
                </span>
                <span
                    className={`mt-0.5 block truncate text-sm ${lead.read ? 'text-muted-foreground' : 'text-subtle-foreground'}`}
                >
                    {lead.kind === 'signup' ? 'Signed up' : lead.message}
                </span>
            </span>
        </button>
    );
}

function LeadDetail({
    lead,
    pageUrl,
    onClose,
    onToggleRead,
    busy,
}: {
    lead: LeadData;
    pageUrl?: string;
    onClose: () => void;
    onToggleRead: () => void;
    busy: boolean;
}) {
    const queryClient = useQueryClient();
    const [confirming, setConfirming] = useState(false);
    const back = useRef<HTMLButtonElement>(null);
    // On a phone the message takes the list's place, so the focus has to come along. Where both are on
    // screen the button is not drawn, and the focus stays in the list for the arrow keys.
    useEffect(() => {
        if (back.current?.offsetParent) back.current.focus();
    }, []);
    const remove = useMutation({
        mutationFn: () => leadsApi.remove(lead.id),
        onSuccess: () => {
            toast.success('Entry deleted');
            onClose();
            queryClient.invalidateQueries({ queryKey: LEADS_QUERY_KEY });
        },
        onError: (err) => toast.error(getErrorMessage(err)),
    });
    const isSignup = lead.kind === 'signup';
    const reply = `mailto:${encodeURIComponent(lead.email)}${isSignup ? '' : `?subject=${encodeURIComponent('Re: your message')}`}`;

    return (
        <article className="flex flex-col gap-7 p-5 sm:p-8" aria-label={`From ${senderOf(lead)}`}>
            <Button ref={back} variant="ghost" size="sm" onClick={onClose} className="-ml-2 self-start lg:hidden">
                <ChevronLeft aria-hidden />
                All entries
            </Button>
            <header className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                    <h2 className="truncate text-xl font-semibold leading-tight tracking-[-0.025em]">
                        {senderOf(lead)}
                    </h2>
                    <p className="mt-1 flex min-w-0 items-center gap-1 text-sm text-muted-foreground">
                        <span className="truncate font-mono text-xs">{lead.email}</span>
                        <CopyButton value={lead.email} label="email address" size="icon-sm" variant="ghost" />
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                    <Button variant="ghost" size="sm" disabled={busy} onClick={onToggleRead}>
                        {lead.read ? <Mail aria-hidden /> : <MailOpen aria-hidden />}
                        {lead.read ? 'Mark unread' : 'Mark read'}
                    </Button>
                    <Button
                        variant="ghost"
                        size="icon-sm"
                        className="hover:text-destructive-text"
                        onClick={() => setConfirming(true)}
                        aria-label={`Delete the entry from ${lead.email}`}
                    >
                        <Trash2 className="draw-line" />
                    </Button>
                    <Button asChild size="sm" className="ml-1">
                        <a href={reply}>
                            <Reply className="draw-line" aria-hidden />
                            Reply
                        </a>
                    </Button>
                </div>
            </header>

            {isSignup ? (
                <p className="text-pretty text-[1.0625rem] leading-relaxed">Wants to hear from you at this address.</p>
            ) : (
                <p className="max-w-[62ch] whitespace-pre-wrap text-pretty text-[1.0625rem] leading-relaxed [overflow-wrap:anywhere]">
                    {lead.message}
                </p>
            )}

            <DataList className="border-t pt-5">
                <DataListItem>
                    <DataListLabel>Sent</DataListLabel>
                    <DataListValue>{formatDateForUser(lead.createdAt)}</DataListValue>
                </DataListItem>
                <DataListItem>
                    <DataListLabel>From</DataListLabel>
                    <DataListValue className="font-mono text-xs">
                        {pageUrl ? (
                            <a href={pageUrl} target="_blank" rel="noopener noreferrer" className="link-line">
                                {lead.pagePath}
                            </a>
                        ) : (
                            lead.pagePath
                        )}
                    </DataListValue>
                </DataListItem>
            </DataList>

            <ConfirmDialog
                open={confirming}
                onOpenChange={setConfirming}
                title="Delete this entry?"
                description={`The ${isSignup ? 'signup' : 'message'} from ${lead.email} goes for good.`}
                tone="destructive"
                secondaryActionText="Cancel"
                primaryActionText="Delete"
                onConfirm={() => {
                    remove.mutate();
                    setConfirming(false);
                }}
            />
        </article>
    );
}
