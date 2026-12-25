import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { PersonAvatar, personName, type PersonLike } from '@/components/Person';
import { RelativeTime } from '@/components/RelativeTime';
import { useOrganizations } from '@/hooks/useRBAC';
import { api, getErrorMessage } from '@/lib/api';
import { auditNobody, auditSentence, type AuditRun } from '@/lib/auditSentence';
import { isPlatformAdmin, useSession } from '@/lib/auth';
import type { AuditLogRecord } from '@/types/rbac';
import { toCsv } from '@ottabase/charts';
import { useApiQuery } from '@ottabase/ottaorm/client';
import {
    Button,
    cn,
    CopyButton,
    DataList,
    DataListItem,
    DataListLabel,
    DataListValue,
    DiffView,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    Field,
    FieldGroup,
    FieldLabel,
    Input,
    NativeSelect,
    NativeSelectOptGroup,
    NativeSelectOption,
    PageHeader,
    Pager,
    Popover,
    PopoverContent,
    PopoverTrigger,
    SearchField,
    Sheet,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
    SkeletonRows,
    StatusChip,
    toast,
    useDebouncedCallback,
} from '@ottabase/ui';
import { JsonEditor, type JsonValue } from '@ottabase/ui/json-editor';
import type { PaginatedResponse } from '@ottabase/utils/pagination';
import { formatDateForUser } from '@ottabase/utils/timezone';
import { Link } from '@tanstack/react-router';
import { ChevronRight, Cog, Download, RefreshCw, ScrollText, SlidersHorizontal, UserRoundX, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { DayLine } from '../../DayLine';
import { some } from '../../words';
import {
    EVENT_GROUPS,
    eventFromKey,
    eventKey,
    eventLabel,
    labelOf,
    otherEvents,
    type AuditEvent,
} from './audit-events';
import { byDay, changesAsBeforeAfter, entryDetail, parseObject, type AuditDay } from './audit-entries';

const EXPORT_LIMIT = 1000;

/** What GET /api/audit/logs filters by, under its own parameter names. */
const FILTERS = {
    action: 'What happened',
    entityType: 'What happened',
    userId: 'Person',
    organizationId: 'Organization',
} as const;
type FilterKey = keyof typeof FILTERS;
type Filters = Partial<Record<FilterKey, string>>;

/** Filters from the address, so another page can link to "everything this person did". */
function filtersFromUrl(): Filters {
    const params = new URLSearchParams(window.location.search);
    return Object.fromEntries(
        (Object.keys(FILTERS) as FilterKey[]).flatMap((key) => {
            const value = params.get(key);
            return value ? [[key, value]] : [];
        }),
    );
}

type Account = PersonLike & { id: string };
/** The person an entry is about, as far as this page knows them; null when nobody was signed in. */
type WhoOf = (entry: AuditLogRecord) => PersonLike | null;

/**
 * Names and pictures for the addresses the log keeps. Only platform admins may read the list of people; everyone else,
 * and an account that is gone or older than the newest hundred, goes by the address in the entry.
 */
function useWho(): WhoOf {
    const { user } = useSession();
    const { data } = useApiQuery<PaginatedResponse<Account>, Account[]>({
        entity: 'users',
        queryKey: ['audit-names'],
        endpoint: '/api/admin/users?page=1&per_page=100',
        select: (response) => response.data,
        queryOptions: {
            enabled: isPlatformAdmin(user),
            staleTime: 5 * 60_000,
            // The address is there to fall back on
            meta: { errorPresentation: 'silent' },
        },
    });
    return useMemo(() => {
        const known = new Map([...(data ?? []), ...(user ? [user as Account] : [])].map((one) => [one.id, one]));
        return (entry) =>
            (entry.user_id && known.get(entry.user_id)) ||
            (entry.user_email || entry.user_id
                ? { email: entry.user_email || `Account ${entry.user_id?.slice(0, 8)}` }
                : null);
    }, [data, user]);
}

/** /admin/security/audit: what was recorded, newest first, by day. A row opens the whole entry. */
export function AuditLogViewerPage() {
    const [searchTerm, setSearchTerm] = useState('');
    const [search, setSearch] = useState('');
    const [filters, setFilters] = useState<Filters>(filtersFromUrl);
    const [page, setPage] = useState(1);
    const [perPage, setPerPage] = useState(50);
    const [open, setOpen] = useState<AuditLogRecord | null>(null);
    const [exporting, setExporting] = useState(false);
    const applySearch = useDebouncedCallback((term: string) => {
        setSearch(term.trim());
        setPage(1);
    }, 300);

    const query = useMemo(() => ({ ...filters, ...(search && { search }) }), [filters, search]);
    const params = new URLSearchParams({ ...query, page: String(page), per_page: String(perPage) }).toString();
    const { data, isLoading, isFetching, error, refetch } = useApiQuery<PaginatedResponse<AuditLogRecord>>({
        entity: 'audit_logs',
        queryKey: ['list', params],
        endpoint: `/api/audit/logs?${params}`,
        // The last rows stay while the next ones load: no flash on every filter
        queryOptions: {
            staleTime: 60_000,
            placeholderData: (previous) => previous,
            meta: { errorPresentation: 'inline' },
        },
    });
    const who = useWho();
    const { data: organizations } = useOrganizations();
    const entries = useMemo(() => data?.data ?? [], [data]);
    const pagination = data?.pagination;
    const days = useMemo(() => byDay(entries), [entries]);
    const event: AuditEvent = { action: filters.action, entityType: filters.entityType };
    const hasEvent = Boolean(event.action || event.entityType);
    const others = otherEvents(entries, event);
    const organizationName = (id: string) => organizations?.find((one) => one.id === id)?.name;
    const nameOf = (userId: string) => {
        const theirs = entries.find((entry) => entry.user_id === userId);
        const person = theirs && who(theirs);
        return person ? personName(person) : `${userId.slice(0, 8)}…`;
    };
    const filtered = Object.keys(filters).length > 0 || search !== '';

    const filterBy = (key: FilterKey, value: string | undefined) => {
        setFilters(({ [key]: _old, ...rest }) => (value ? { ...rest, [key]: value } : rest));
        setPage(1);
    };
    const filterByEvent = (next: AuditEvent) => {
        setFilters(({ action: _action, entityType: _entityType, ...rest }) => ({ ...rest, ...next }));
        setPage(1);
    };
    const clear = () => {
        setFilters({});
        setSearchTerm('');
        setSearch('');
        setPage(1);
    };

    /** The rows that match the filters as a CSV file: page after page from the same endpoint, up to a limit it states. */
    const exportCsv = async () => {
        setExporting(true);
        try {
            const rows: AuditLogRecord[] = [];
            let total = 0;
            for (let next = 1; rows.length < EXPORT_LIMIT; next++) {
                const batch = await api<PaginatedResponse<AuditLogRecord>>(
                    `/api/audit/logs?${new URLSearchParams({ ...query, page: String(next), per_page: '100' })}`,
                );
                rows.push(...batch.data);
                total = batch.pagination.total;
                if (batch.data.length === 0 || next >= batch.pagination.totalPages) break;
            }
            const csv = toCsv(
                rows.map((row) => ({ ...row, time: new Date(row.created_at).toISOString() })),
                [
                    'time',
                    'status',
                    'action',
                    'resource_type',
                    'resource_id',
                    'user_email',
                    'user_id',
                    'organization_id',
                    'error_message',
                    'changes',
                    'metadata',
                    'ip_address',
                    'user_agent',
                    'id',
                ].map((key) => ({ key })),
            );
            const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
            const link = document.createElement('a');
            link.href = url;
            link.download = `audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            toast.success(`Exported ${rows.length.toLocaleString()} entries`, {
                description:
                    total > rows.length
                        ? `The newest of ${total.toLocaleString()}. Filter to reach the rest.`
                        : undefined,
            });
        } catch (err) {
            toast.error('Nothing was exported', { description: getErrorMessage(err) });
        } finally {
            setExporting(false);
        }
    };

    return (
        <div className="flex flex-col gap-8">
            <PageHeader
                title="Audit log"
                description="Who did what, newest first, in the organizations you run and on the platform itself."
                actions={
                    <>
                        <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Refresh"
                            loading={isFetching && !isLoading}
                            onClick={() => void refetch()}
                        >
                            <RefreshCw className="draw-line" />
                        </Button>
                        <Button
                            variant="outline"
                            loading={exporting}
                            disabled={entries.length === 0}
                            onClick={() => void exportCsv()}
                        >
                            <Download className="draw-line" />
                            Export CSV
                        </Button>
                    </>
                }
            />

            <div className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center gap-2">
                    <SearchField
                        label="Search people, actions, records"
                        value={searchTerm}
                        onChange={(value) => {
                            setSearchTerm(value);
                            applySearch(value);
                        }}
                    />
                    <NativeSelect
                        aria-label="What happened"
                        value={hasEvent ? eventKey(event) : ''}
                        onChange={(change) => filterByEvent(eventFromKey(change.target.value))}
                        wrapperClassName="w-72 max-sm:min-w-0 max-sm:flex-1"
                        className={cn(!hasEvent && 'text-muted-foreground')}
                    >
                        <NativeSelectOption value="">Anything that happened</NativeSelectOption>
                        {EVENT_GROUPS.map((group) => (
                            <NativeSelectOptGroup key={group.title} label={group.title}>
                                {group.events.map((option) => (
                                    <NativeSelectOption key={eventKey(option)} value={eventKey(option)}>
                                        {option.label}
                                    </NativeSelectOption>
                                ))}
                            </NativeSelectOptGroup>
                        ))}
                        {others.length > 0 && (
                            <NativeSelectOptGroup label="Also in this log">
                                {others.map((option) => (
                                    <NativeSelectOption key={eventKey(option)} value={eventKey(option)}>
                                        {eventLabel(option)}
                                    </NativeSelectOption>
                                ))}
                            </NativeSelectOptGroup>
                        )}
                    </NativeSelect>
                    <IdFilters filters={filters} onFilter={filterBy} />
                    {pagination && (
                        <span
                            className={cn(
                                'ml-auto text-sm tabular-nums text-muted-foreground',
                                // A phone has no room beside the filters, and the foot of the list says the total
                                !filtered && 'max-sm:hidden',
                            )}
                            aria-live="polite"
                        >
                            {filtered
                                ? `${pagination.total.toLocaleString()} found`
                                : some(pagination.total, 'entry', 'entries')}
                        </span>
                    )}
                </div>

                {filtered && (
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                        {hasEvent && <FilterChip text={labelOf(event)} onRemove={() => filterByEvent({})} />}
                        {filters.userId && (
                            <FilterChip
                                // The rows carry the person's name; the ID alone says little
                                text={`By ${nameOf(filters.userId)}`}
                                onRemove={() => filterBy('userId', undefined)}
                            />
                        )}
                        {filters.organizationId && (
                            <FilterChip
                                text={`In ${organizationName(filters.organizationId) ?? `organization ${filters.organizationId.slice(0, 8)}…`}`}
                                onRemove={() => filterBy('organizationId', undefined)}
                            />
                        )}
                        <Button variant="link" size="sm" className="px-1" onClick={clear}>
                            Clear all
                        </Button>
                    </div>
                )}

                {error ? (
                    <ApiErrorDisplay what="The audit log" error={error} onRetry={() => refetch()} />
                ) : isLoading ? (
                    <SkeletonRows label="Loading the audit log" rows={10} lines={1} />
                ) : entries.length === 0 ? (
                    <Empty>
                        <EmptyIcon>
                            <ScrollText />
                        </EmptyIcon>
                        <EmptyTitle>
                            {filtered ? 'Nothing matches these filters' : 'Nothing is recorded yet'}
                        </EmptyTitle>
                        <EmptyDescription>
                            {filtered
                                ? 'Take one off, or search for part of an email address.'
                                : 'Entries show up here as the app writes them.'}
                        </EmptyDescription>
                        {filtered && (
                            <EmptyContent>
                                <Button variant="outline" onClick={clear}>
                                    Clear the filters
                                </Button>
                            </EmptyContent>
                        )}
                    </Empty>
                ) : (
                    <div className="flex flex-col gap-10 pt-2">
                        {days.map((day, index) => (
                            <Day
                                key={day.from}
                                day={day}
                                // The page can start or end in the middle of a day, and then its counts are not the day's
                                cut={
                                    (index === 0 && page > 1) ||
                                    (index === days.length - 1 && page < (pagination?.totalPages ?? 1))
                                }
                                who={who}
                                onOpen={setOpen}
                            />
                        ))}
                        {pagination && (
                            <Pager
                                page={pagination.page}
                                totalPages={pagination.totalPages}
                                total={pagination.total}
                                noun="entries"
                                onPage={setPage}
                            >
                                <NativeSelect
                                    size="sm"
                                    aria-label="Entries on a page"
                                    value={String(perPage)}
                                    onChange={(event) => {
                                        setPerPage(Number(event.target.value));
                                        setPage(1);
                                    }}
                                >
                                    {[10, 25, 50, 100].map((count) => (
                                        <NativeSelectOption key={count} value={count}>
                                            {count} a page
                                        </NativeSelectOption>
                                    ))}
                                </NativeSelect>
                            </Pager>
                        )}
                    </div>
                )}
            </div>

            <Sheet open={open !== null} onOpenChange={(next) => !next && setOpen(null)}>
                <SheetContent>
                    {open && (
                        <EntryDetails
                            entry={open}
                            person={who(open)}
                            organization={open.organization_id ? organizationName(open.organization_id) : undefined}
                            onPerson={() => {
                                filterBy('userId', open.user_id);
                                setOpen(null);
                            }}
                            onEvent={() => {
                                filterByEvent({ action: open.action, entityType: open.resource_type });
                                setOpen(null);
                            }}
                        />
                    )}
                </SheetContent>
            </Sheet>
        </div>
    );
}

/** A filter that is on, and its way off. */
function FilterChip({ text, onRemove }: { text: string; onRemove: () => void }) {
    return (
        <button
            type="button"
            aria-label={`Remove the filter: ${text}`}
            onClick={onRemove}
            className="inline-flex h-8 max-w-full items-center gap-2 rounded-full border border-accent-line bg-accent pl-3 pr-2 font-medium text-accent-foreground transition duration-fast ease-theme hover:border-primary"
        >
            <span className="truncate">{text}</span>
            <X className="draw-line size-3.5 shrink-0" aria-hidden="true" />
        </button>
    );
}

/** Filters that need an ID typed or pasted: rare, so behind a button. */
function IdFilters({ filters, onFilter }: { filters: Filters; onFilter: (key: FilterKey, value: string) => void }) {
    const [open, setOpen] = useState(false);
    const [userId, setUserId] = useState('');
    const [organizationId, setOrganizationId] = useState('');
    return (
        <Popover
            open={open}
            onOpenChange={(next) => {
                setOpen(next);
                setUserId(filters.userId ?? '');
                setOrganizationId(filters.organizationId ?? '');
            }}
        >
            <PopoverTrigger asChild>
                <Button variant="ghost">
                    <SlidersHorizontal className="draw-line" />
                    By ID
                </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-80">
                <form
                    onSubmit={(event) => {
                        event.preventDefault();
                        onFilter('userId', userId.trim());
                        onFilter('organizationId', organizationId.trim());
                        setOpen(false);
                    }}
                >
                    <FieldGroup className="gap-4">
                        <Field>
                            <FieldLabel htmlFor="audit-user">User ID</FieldLabel>
                            <Input
                                id="audit-user"
                                className="font-mono"
                                value={userId}
                                onChange={(event) => setUserId(event.target.value)}
                            />
                        </Field>
                        <Field>
                            <FieldLabel htmlFor="audit-organization">Organization ID</FieldLabel>
                            <Input
                                id="audit-organization"
                                className="font-mono"
                                value={organizationId}
                                onChange={(event) => setOrganizationId(event.target.value)}
                            />
                        </Field>
                        <Button type="submit" className="self-end">
                            Filter
                        </Button>
                    </FieldGroup>
                </form>
            </PopoverContent>
        </Popover>
    );
}

/** What a stroke or a row stands for: the entry itself, so a folded run lights as one. */
const runId = (run: AuditRun<AuditLogRecord>) => run.entry.id;
/** Someone going by an address and someone unknown are not the same person twice. */
const actor = ({ user_id, user_email, action }: AuditLogRecord) => user_id ?? user_email ?? auditNobody({ action });

/**
 * One day: its line, midnight to midnight, with a stroke for each entry, then the entries in words. Pointing at a row
 * lights its strokes and pointing at a stroke lights its row, so when it happened and what it was are one thing. What was
 * refused is the only colour.
 */
function Day({
    day,
    cut,
    who,
    onOpen,
}: {
    day: AuditDay;
    cut: boolean;
    who: WhoOf;
    onOpen: (entry: AuditLogRecord) => void;
}) {
    const [aimed, setAimed] = useState<string | null>(null);
    const { runs, entries } = day;
    // Refused, or tried and broken: either way it did not happen, and the row says which
    const undone = entries.filter((entry) => entry.status !== 'success').length;
    const marks = useMemo(
        () =>
            runs
                .flatMap((run) =>
                    run.entries.map((entry) => ({
                        id: runId(run),
                        at: entry.created_at,
                        bad: entry.status !== 'success',
                    })),
                )
                // Drawn last, so a crowd of ordinary strokes does not cover a refusal
                .sort((a, b) => Number(a.bad) - Number(b.bad)),
        [runs],
    );
    return (
        <section aria-label={day.day}>
            {/* It stays while its entries scroll by: a row far down still has its place on the line */}
            <div className="z-10 bg-card pb-3 md:sticky md:top-[var(--page-top)] md:pt-3">
                <div className="flex items-baseline justify-between gap-4">
                    <h2 className="text-lg font-semibold tracking-[-0.025em]">{day.day}</h2>
                    <p className="text-right text-sm tabular-nums text-muted-foreground">
                        {some(entries.length, 'entry', 'entries')}
                        {cut && ' on this page'}
                        {undone > 0 && (
                            <>
                                , <span className="text-destructive-text">{undone} did not go through</span>
                            </>
                        )}
                    </p>
                </div>
                <DayLine
                    from={day.from}
                    to={day.to}
                    marks={marks}
                    hours={day.hours.map((hour, index) => ({ ...hour, minor: index % 2 === 1 }))}
                    aimed={aimed}
                    onAim={(mark) => setAimed(mark?.id ?? null)}
                    onPick={(mark) => {
                        const entry = runs
                            .find((run) => runId(run) === mark.id)
                            ?.entries.find((one) => one.created_at === mark.at);
                        if (entry) onOpen(entry);
                    }}
                />
            </div>
            <ol className="flex flex-col">
                {runs.map((run, index) => {
                    const person = actor(run.entry);
                    return (
                        <RunRow
                            key={runId(run)}
                            run={run}
                            person={who(run.entry)}
                            first={index === 0 || actor(runs[index - 1].entry) !== person}
                            last={index === runs.length - 1 || actor(runs[index + 1].entry) !== person}
                            lit={aimed === runId(run)}
                            onAim={(on) => setAimed(on ? runId(run) : null)}
                            onOpen={onOpen}
                        />
                    );
                })}
            </ol>
        </section>
    );
}

/** The picture of whoever did it. Nobody signed in has none, so what stands there says which nobody it was. */
function WhoMark({ entry, person }: { entry: AuditLogRecord; person: PersonLike | null }) {
    if (person) return <PersonAvatar person={person} className="size-7" />;
    const Mark = entry.action === 'security_violation' ? UserRoundX : Cog;
    return (
        <span className="flex size-7 items-center justify-center rounded-full border bg-card text-muted-foreground">
            <Mark className="size-3.5" />
        </span>
    );
}

const ROW =
    'grid w-full grid-cols-[4.75rem_1.75rem_minmax(0,1fr)_1rem] items-center gap-x-3 rounded-md pr-2 text-left text-sm transition duration-fast ease-theme hover:bg-muted max-sm:grid-cols-[1.75rem_minmax(0,1fr)_1rem]';

/**
 * One line of a day. Whoever did several things in a row is named once, and a thread runs down from their picture past
 * the rest. Neighbours that read the same are one line with a count, which opens to each of them.
 */
function RunRow({
    run,
    person,
    first,
    last,
    lit,
    onAim,
    onOpen,
}: {
    run: AuditRun<AuditLogRecord>;
    person: PersonLike | null;
    first: boolean;
    last: boolean;
    lit: boolean;
    onAim: (on: boolean) => void;
    onOpen: (entry: AuditLogRecord) => void;
}) {
    const [unfolded, setUnfolded] = useState(false);
    const { entry, times, entries } = run;
    const failed = entry.status !== 'success';
    const detail = entryDetail(entry);
    const many = times > 1;
    const threadDown = !last || (many && unfolded);
    const name = person ? personName(person) : auditNobody(entry);
    const time = (at: number) => formatDateForUser(at, 'time');
    const since = time(entries[times - 1].created_at);
    return (
        <li
            className="relative"
            onPointerEnter={() => onAim(true)}
            onPointerLeave={() => onAim(false)}
            onFocus={() => onAim(true)}
            onBlur={() => onAim(false)}
        >
            {/* The thread from their picture down, or the piece of it that passes this row */}
            {(threadDown || !first) && (
                <span
                    aria-hidden="true"
                    className={cn(
                        'pointer-events-none absolute left-[6.375rem] w-px bg-input max-sm:left-[0.875rem]',
                        first ? 'top-9' : 'top-0',
                        threadDown ? 'bottom-0' : 'h-[1.125rem]',
                    )}
                />
            )}
            <button
                type="button"
                aria-expanded={many ? unfolded : undefined}
                onClick={() => (many ? setUnfolded((is) => !is) : onOpen(entry))}
                className={cn(ROW, first ? 'min-h-11 py-1.5' : 'min-h-9 py-1', lit && 'bg-muted')}
            >
                <time
                    dateTime={new Date(entry.created_at).toISOString()}
                    className="whitespace-nowrap pl-2 text-[0.8125rem] tabular-nums text-muted-foreground max-sm:hidden"
                >
                    {time(entry.created_at)}
                </time>
                <span aria-hidden="true" className="relative flex justify-center max-sm:self-start">
                    {first ? (
                        <WhoMark entry={entry} person={person} />
                    ) : (
                        <span
                            className={cn(
                                'size-[7px] rounded-full ring-4 ring-card transition duration-fast ease-theme max-sm:mt-1.5',
                                failed ? 'bg-destructive' : 'bg-faint-foreground',
                                lit && 'scale-125 ring-muted',
                            )}
                        />
                    )}
                </span>
                <span className="flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-0.5 lg:flex-nowrap">
                    <span className="min-w-0 max-w-full truncate max-sm:whitespace-normal">
                        <span className={first ? 'font-medium' : 'sr-only'}>{name}</span>{' '}
                        <span className={failed ? 'text-destructive-text' : undefined}>{auditSentence(entry)}</span>
                        {many && (
                            <span className="tabular-nums text-muted-foreground">
                                , {times} times{since !== time(entry.created_at) && ` since ${since}`}
                            </span>
                        )}
                    </span>
                    <span className="w-full text-[0.8125rem] text-muted-foreground sm:hidden">
                        {time(entry.created_at)}
                    </span>
                    {detail && (
                        <span
                            className={cn(
                                'min-w-0 truncate text-[0.8125rem]',
                                failed ? 'text-destructive-text' : 'text-muted-foreground',
                            )}
                        >
                            {detail}
                        </span>
                    )}
                </span>
                <ChevronRight
                    aria-hidden="true"
                    className={cn(
                        'size-4 text-faint-foreground transition duration-fast ease-theme',
                        many ? unfolded && 'rotate-90' : !lit && 'opacity-0',
                    )}
                />
            </button>
            {many && unfolded && (
                <ol
                    aria-label="Each of them"
                    className="flex flex-col pb-2 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1"
                >
                    {entries.map((one) => (
                        <li key={one.id}>
                            <button type="button" onClick={() => onOpen(one)} className={cn(ROW, 'group/one min-h-8')}>
                                <span className="max-sm:hidden" />
                                <span />
                                <span className="flex min-w-0 items-baseline gap-4 text-[0.8125rem] text-muted-foreground">
                                    <time
                                        dateTime={new Date(one.created_at).toISOString()}
                                        className="shrink-0 tabular-nums text-foreground"
                                    >
                                        {time(one.created_at)}
                                    </time>
                                    {/* What tells it from the ones above and below */}
                                    {one.resource_id && (
                                        <span className="truncate font-mono text-xs">{one.resource_id}</span>
                                    )}
                                </span>
                                <ChevronRight
                                    aria-hidden="true"
                                    className="size-4 text-faint-foreground opacity-0 transition duration-fast ease-theme group-hover/one:opacity-100 group-focus-visible/one:opacity-100"
                                />
                            </button>
                        </li>
                    ))}
                </ol>
            )}
        </li>
    );
}

function IdValue({ value, label }: { value: string; label: string }) {
    return (
        <DataListValue className="flex items-center gap-1 font-mono text-[0.8125rem]">
            <span className="min-w-0 break-all">{value}</span>
            <CopyButton value={value} label={label} className="-my-1.5" />
        </DataListValue>
    );
}

function EntryDetails({
    entry,
    person,
    organization,
    onPerson,
    onEvent,
}: {
    entry: AuditLogRecord;
    person: PersonLike | null;
    /** Its name, when this person can see the organization. */
    organization?: string;
    onPerson: () => void;
    onEvent: () => void;
}) {
    const changes = parseObject(entry.changes);
    const diff = changes && changesAsBeforeAfter(changes);
    const metadata = parseObject(entry.metadata);
    const failed = entry.status !== 'success';
    const { user } = useSession();
    return (
        <>
            <SheetHeader>
                <SheetTitle className="break-words">
                    {person ? personName(person) : auditNobody(entry)} {auditSentence(entry)}
                </SheetTitle>
                <SheetDescription>
                    {formatDateForUser(entry.created_at, 'long')}, <RelativeTime value={entry.created_at} />
                </SheetDescription>
            </SheetHeader>

            {changes && Object.keys(changes).length > 0 && (
                <section className="flex flex-col gap-2">
                    <h3 className="text-sm font-semibold">What changed</h3>
                    {diff ? (
                        <DiffView before={diff.before} after={diff.after} className="rounded-lg border p-3" />
                    ) : (
                        <JsonEditor readOnly value={changes as JsonValue} collapseAtDepth={2} />
                    )}
                </section>
            )}

            <DataList className="gap-y-2.5">
                {person && (
                    <DataListItem>
                        <DataListLabel>Person</DataListLabel>
                        <DataListValue className="flex min-w-0 items-center gap-2">
                            <PersonAvatar
                                person={person}
                                className="size-6 [&_[data-slot=avatar-fallback]]:text-[0.625rem]"
                            />
                            {entry.user_id && isPlatformAdmin(user) ? (
                                <Link
                                    to="/admin/access/users/$userId/rbac"
                                    params={{ userId: entry.user_id } as never}
                                    className="link-line min-w-0 truncate font-medium"
                                >
                                    {personName(person)}
                                </Link>
                            ) : (
                                <span className="min-w-0 truncate">{personName(person)}</span>
                            )}
                        </DataListValue>
                    </DataListItem>
                )}
                {organization && (
                    <DataListItem>
                        <DataListLabel>Organization</DataListLabel>
                        <DataListValue>{organization}</DataListValue>
                    </DataListItem>
                )}
                <DataListItem>
                    <DataListLabel>Outcome</DataListLabel>
                    <DataListValue className="flex flex-wrap items-center gap-2">
                        {failed ? (
                            <StatusChip tone="red">{entry.status === 'error' ? 'Error' : 'Refused'}</StatusChip>
                        ) : (
                            'Done'
                        )}
                        {entry.error_message}
                    </DataListValue>
                </DataListItem>
                <DataListItem>
                    <DataListLabel>Action</DataListLabel>
                    <DataListValue className="font-mono text-[0.8125rem]">{entry.action}</DataListValue>
                </DataListItem>
                <DataListItem>
                    <DataListLabel>Record</DataListLabel>
                    <DataListValue className="font-mono text-[0.8125rem]">{entry.resource_type}</DataListValue>
                </DataListItem>
                {[
                    { label: 'Record ID', value: entry.resource_id },
                    { label: 'User ID', value: entry.user_id },
                    { label: 'Organization ID', value: entry.organization_id },
                    { label: 'App', value: entry.app_id },
                    { label: 'Entry ID', value: entry.id },
                ].map(
                    ({ label, value }) =>
                        value && (
                            <DataListItem key={label}>
                                <DataListLabel>{label}</DataListLabel>
                                <IdValue value={value} label={label.toLowerCase()} />
                            </DataListItem>
                        ),
                )}
                {entry.ip_address && (
                    <DataListItem>
                        <DataListLabel>IP address</DataListLabel>
                        <DataListValue className="font-mono text-[0.8125rem]">{entry.ip_address}</DataListValue>
                    </DataListItem>
                )}
                {entry.user_agent && (
                    <DataListItem>
                        <DataListLabel>Browser</DataListLabel>
                        <DataListValue className="break-words text-muted-foreground">{entry.user_agent}</DataListValue>
                    </DataListItem>
                )}
            </DataList>

            {metadata && Object.keys(metadata).length > 0 && (
                <section className="flex flex-col gap-2">
                    <h3 className="text-sm font-semibold">Recorded with it</h3>
                    <JsonEditor readOnly value={metadata as JsonValue} collapseAtDepth={2} />
                </section>
            )}

            <SheetFooter>
                {entry.user_id && (
                    <Button variant="outline" onClick={onPerson}>
                        More by this person
                    </Button>
                )}
                <Button variant="outline" onClick={onEvent}>
                    More like this
                </Button>
            </SheetFooter>
        </>
    );
}
