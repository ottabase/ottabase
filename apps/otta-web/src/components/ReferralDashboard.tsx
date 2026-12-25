/**
 * ReferralDashboard Component
 *
 * A person's own referral link first, then what it brought: opened, signed up, counted.
 */

import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { RelativeTime } from '@/components/RelativeTime';
import { isApiError } from '@/lib/api';
import type { PaginatedResponse } from '@/lib/api-types';
import {
    buildReferralLink,
    clearStoredReferralCode,
    getReferralExpiryInfo,
    getStoredReferralCode,
} from '@/lib/referrals';
import { REFERRALS_CONFIG } from '@/ottabase/config';
import { useApiMutation, useApiQuery } from '@ottabase/ottaorm/client';
import { validateReferralUsername } from '@ottabase/referrals';
import {
    Button,
    cn,
    ConfirmDialog,
    CopyButton,
    Empty,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    FieldError,
    PageHeader,
    PageSection,
    Pager,
    RollingNumber,
    Skeleton,
    SkeletonRows,
    StatusChip,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@ottabase/ui';
import { formatShortDate } from '@ottabase/utils/timezone';
import { Pencil, Share2, UserPlus } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { toast } from 'sonner';

interface ReferralData {
    user: { id: string; name?: string; email?: string; referralUsername?: string | null; referredById?: string | null };
    stats: { total: number; completed: number; pending: number };
}

interface SignUp {
    id: string;
    referralCode: string;
    status: string;
    createdAt: string | number;
    conversionAt: string | number | null;
}

interface ReferralDashboardProps {
    userId: string;
}

const PER_PAGE = 10;
const rememberedDays = REFERRALS_CONFIG?.expiryDays || 90;

export function ReferralDashboard({ userId }: ReferralDashboardProps) {
    const [page, setPage] = useState(1);
    const path = useRef<PathHandle>(null);

    const { data, error, isLoading, refetch } = useApiQuery<ReferralData>({
        entity: 'referrals',
        queryKey: ['user', userId],
        endpoint: '/api/referrals/user',
        queryOptions: { meta: { errorPresentation: 'local' } },
    });
    const list = useApiQuery<PaginatedResponse<SignUp>>({
        entity: 'referrals',
        queryKey: ['tracking', userId, page],
        endpoint: `/api/referrals/tracking?page=${page}&perPage=${PER_PAGE}`,
        queryOptions: { placeholderData: (previous) => previous, meta: { errorPresentation: 'local' } },
    });

    const name = data?.user.referralUsername || null;

    return (
        <div className="flex flex-col gap-8">
            <PageHeader
                title="Referrals"
                description="Send someone your link. When they sign up through it, it counts for you."
            />

            {error ? (
                <ApiErrorDisplay what="Your link" error={error} onRetry={() => void refetch()} />
            ) : (
                <>
                    {isLoading || !data ? (
                        <Skeleton className="h-[4.5rem] w-full rounded-xl" />
                    ) : (
                        <YourLink name={name} onShared={() => path.current?.run()} />
                    )}
                    <Path
                        handle={path}
                        signedUp={data ? data.stats.completed : null}
                        waiting={data?.stats.pending ?? 0}
                    />
                </>
            )}

            <PageSection title="Who signed up" description="One row for each account made through your link.">
                {list.isLoading ? (
                    <SkeletonRows label="Loading sign-ups" rows={4} lines={1} />
                ) : list.error ? (
                    <ApiErrorDisplay what="The sign-ups" error={list.error} onRetry={() => void list.refetch()} />
                ) : !list.data?.data.length ? (
                    <Empty>
                        <EmptyIcon>
                            <UserPlus />
                        </EmptyIcon>
                        <EmptyTitle>Nobody yet</EmptyTitle>
                        <EmptyDescription>
                            The first person who signs up through your link is listed here, with the day they came.
                        </EmptyDescription>
                    </Empty>
                ) : (
                    <div className="flex flex-col gap-3">
                        <SignUps rows={list.data.data} />
                        <Pager
                            page={list.data.pagination.page}
                            totalPages={list.data.pagination.totalPages}
                            total={list.data.pagination.total}
                            noun="sign-ups"
                            onPage={setPage}
                        />
                    </div>
                )}
            </PageSection>

            <CameThrough />
        </div>
    );
}

/** The link, as large as it deserves. Its last part is the person's to change, right where it stands. */
function YourLink({ name, onShared }: { name: string | null; onShared: () => void }) {
    const [editing, setEditing] = useState(false);
    const open = editing || !name;
    const link = name ? buildReferralLink(name) : '';
    const base = buildReferralLink('').replace(/^https?:\/\//, '');
    const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

    const share = async () => {
        try {
            await navigator.share({ url: link });
            onShared();
        } catch {
            // They closed the share sheet.
        }
    };

    if (open) return <NameForm name={name} base={base} onDone={() => setEditing(false)} />;

    return (
        <section
            aria-label="Your link"
            className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border bg-card py-3.5 pl-5 pr-3.5"
        >
            <p className="min-w-0 max-w-full flex-1 basis-60 truncate font-mono text-lg sm:text-xl" title={link}>
                <span className="text-muted-foreground">{base}</span>
                <span className="font-medium">{name}</span>
            </p>
            <div className="flex flex-wrap items-center gap-2">
                <Button variant="ghost" onClick={() => setEditing(true)}>
                    <Pencil className="draw-line" />
                    Change name
                </Button>
                {canShare && (
                    <Button variant="outline" onClick={() => void share()}>
                        <Share2 className="draw-line" />
                        Share
                    </Button>
                )}
                <CopyButton
                    value={link}
                    label="referral link"
                    variant="default"
                    size="default"
                    className="max-sm:order-first max-sm:w-full [&_svg]:text-current!"
                    onCopied={(ok) => (ok ? onShared() : toast.error('The browser did not allow the copy'))}
                >
                    Copy link
                </CopyButton>
            </div>
        </section>
    );
}

function NameForm({ name, base, onDone }: { name: string | null; base: string; onDone: () => void }) {
    const [value, setValue] = useState(name ?? '');
    const [problem, setProblem] = useState<string | null>(null);
    const save = useApiMutation<unknown, { referralUsername: string }>({
        endpoint: '/api/referrals/username',
        method: 'PUT',
        invalidateEntities: ['referrals'],
        mutationOptions: {
            meta: { errorPresentation: 'local' },
            onSuccess: () => {
                toast.success('Your link has a new name');
                onDone();
            },
            onError: (error) =>
                setProblem(
                    isApiError(error) && error.code === 'USERNAME_TAKEN'
                        ? 'Someone has that name already. Try another one.'
                        : error.message || 'The name was not saved. Try again in a moment.',
                ),
        },
    });

    const submit = (event: FormEvent) => {
        event.preventDefault();
        const next = value.trim();
        if (next === name) return onDone();
        const check = validateReferralUsername(next);
        if (!check.valid) return setProblem('Use 3 to 20 letters, numbers or underscores.');
        save.mutate({ referralUsername: next });
    };

    return (
        <form
            onSubmit={submit}
            onKeyDown={(event) => event.key === 'Escape' && name && onDone()}
            className="flex flex-col gap-2"
        >
            <div
                className={cn(
                    'flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border bg-card py-3.5 pl-5 pr-3.5 focus-within:border-primary',
                    problem && 'border-destructive focus-within:border-destructive',
                )}
            >
                <label className="flex min-w-0 max-w-full flex-1 basis-60 items-baseline font-mono text-lg sm:text-xl">
                    <span className="min-w-0 truncate text-muted-foreground">{base}</span>
                    <input
                        autoFocus
                        aria-label="The name in your link"
                        aria-invalid={!!problem || undefined}
                        aria-describedby="referral-name-help"
                        className="min-w-24 flex-1 bg-transparent font-medium text-foreground outline-hidden placeholder:font-normal placeholder:text-faint-foreground"
                        placeholder="your_name"
                        value={value}
                        onChange={(event) => {
                            setValue(event.target.value);
                            setProblem(null);
                        }}
                        onFocus={(event) => event.target.select()}
                        maxLength={20}
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        disabled={save.isPending}
                    />
                </label>
                <div className="flex items-center gap-2">
                    {name && (
                        <Button type="button" variant="ghost" onClick={onDone} disabled={save.isPending}>
                            Cancel
                        </Button>
                    )}
                    <Button type="submit" loading={save.isPending} disabled={!value.trim()}>
                        {name ? 'Save name' : 'Use this name'}
                    </Button>
                </div>
            </div>
            <div id="referral-name-help" className="min-h-5 text-sm text-muted-foreground">
                {problem ? (
                    <FieldError>{problem}</FieldError>
                ) : name ? (
                    'The link you have shared so far stops working when you save. Sign-ups already counted stay.'
                ) : (
                    'Pick the name your link ends with. 3 to 20 letters, numbers or underscores.'
                )}
            </div>
        </form>
    );
}

interface PathHandle {
    run: () => void;
}

/** What happens to a link after it is sent. Sending it lets a point run down the line, the way a person would. */
function Path({
    handle,
    signedUp,
    waiting,
}: {
    handle: React.RefObject<PathHandle | null>;
    signedUp: number | null;
    waiting: number;
}) {
    const point = useRef<HTMLSpanElement>(null);

    useEffect(() => {
        handle.current = {
            run: () => {
                if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
                const upright = window.matchMedia('(max-width: 767px)').matches;
                const from = upright ? 'top' : 'left';
                point.current?.animate(
                    [
                        { [from]: '0%', opacity: 1, offset: 0 },
                        { [from]: '50%', opacity: 1, offset: 0.45 },
                        { [from]: '50%', opacity: 1, offset: 0.55 },
                        { [from]: '100%', opacity: 1, offset: 0.95 },
                        { [from]: '100%', opacity: 0, offset: 1 },
                    ],
                    { duration: 1800, easing: 'cubic-bezier(0.65, 0, 0.35, 1)' },
                );
            },
        };
        return () => {
            handle.current = null;
        };
    }, [handle]);

    return (
        <section aria-label="What happens next" className="relative">
            {/* One line through all three: across the page, or down it on a phone. */}
            <span
                aria-hidden="true"
                className="absolute bg-border max-md:bottom-[3.3rem] max-md:left-[5px] max-md:top-2 max-md:w-px md:left-0 md:right-[calc(33.333%-21px)] md:top-[5px] md:h-px"
            >
                <span
                    ref={point}
                    className="absolute left-0 top-0 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary opacity-0 max-md:left-1/2 md:top-1/2"
                />
            </span>
            <ol className="grid gap-x-8 gap-y-8 md:grid-cols-3">
                <Station title="They open your link">
                    Their browser remembers you for {rememberedDays} days, so they can take their time.
                </Station>
                <Station title="They sign up">
                    Making an account with an email address and a password counts. Google, GitHub and mailed links do
                    not yet.
                </Station>
                <Station title="It counts for you" lit={!!signedUp}>
                    {signedUp === null ? (
                        <Skeleton className="mt-1 h-9 w-14" />
                    ) : (
                        <span className="flex items-baseline gap-2">
                            <span className="font-heading text-4xl font-semibold leading-none tracking-[-0.04em] tabular-nums text-foreground">
                                <RollingNumber value={signedUp} />
                            </span>
                            <span>
                                {signedUp === 1 ? 'sign-up' : 'sign-ups'} so far
                                {waiting > 0 && `, ${waiting} waiting`}
                            </span>
                        </span>
                    )}
                </Station>
            </ol>
        </section>
    );
}

function Station({ title, lit = false, children }: { title: string; lit?: boolean; children: ReactNode }) {
    return (
        <li className="relative flex flex-col gap-1.5 max-md:pl-8 md:pt-7">
            <span
                aria-hidden="true"
                className={cn(
                    'absolute left-0 top-0 size-[11px] rounded-full border-2 bg-card max-md:top-1.5',
                    lit ? 'border-primary bg-primary' : 'border-input',
                )}
            />
            <h2 className="text-[0.9375rem] font-semibold tracking-[-0.015em]">{title}</h2>
            <div className="max-w-[36ch] text-pretty text-sm leading-relaxed text-muted-foreground">{children}</div>
        </li>
    );
}

const STATES: Record<string, { tone: 'green' | 'amber' | 'red'; label: string }> = {
    completed: { tone: 'green', label: 'Counted' },
    pending: { tone: 'amber', label: 'Waiting' },
    invalid: { tone: 'red', label: 'Not counted' },
};

function SignUps({ rows }: { rows: SignUp[] }) {
    return (
        <div className="overflow-hidden rounded-xl border">
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead>Signed up</TableHead>
                        <TableHead>Name in the link</TableHead>
                        <TableHead>State</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {rows.map((row) => {
                        const state = STATES[row.status];
                        return (
                            <TableRow key={row.id}>
                                <TableCell className="font-medium">
                                    <RelativeTime value={row.conversionAt ?? row.createdAt} />
                                </TableCell>
                                <TableCell className="font-mono text-[0.8125rem]">{row.referralCode}</TableCell>
                                <TableCell>
                                    <StatusChip tone={state?.tone ?? 'neutral'}>
                                        {state?.label ?? row.status}
                                    </StatusChip>
                                </TableCell>
                            </TableRow>
                        );
                    })}
                </TableBody>
            </Table>
        </div>
    );
}

/** This browser arrived through someone's link and still remembers it. */
function CameThrough() {
    const [code, setCode] = useState(getStoredReferralCode);
    if (!code) return null;
    const { expiresAt } = getReferralExpiryInfo();
    return (
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t pt-6 text-sm text-muted-foreground">
            <p className="max-w-[62ch]">
                This browser came through <span className="font-mono text-[0.8125rem] text-foreground">{code}</span>'s
                link{expiresAt && ` and remembers it until ${formatShortDate(expiresAt)}`}. An account made here counts
                for them.
            </p>
            <ConfirmDialog
                trigger={
                    <Button variant="outline" size="sm">
                        Forget it
                    </Button>
                }
                title={`Forget ${code}'s link?`}
                description="An account made in this browser will not count for them. Opening their link again brings it back."
                tone="destructive"
                cancelLabel="Cancel"
                confirmLabel="Forget it"
                onConfirm={() => {
                    clearStoredReferralCode();
                    setCode(null);
                }}
            />
        </div>
    );
}
