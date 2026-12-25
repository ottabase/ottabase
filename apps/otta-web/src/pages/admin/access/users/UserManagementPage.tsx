import { PersonAvatar, personName } from '@/components/Person';
import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { RelativeTime } from '@/components/RelativeTime';
import { useApiQuery } from '@ottabase/ottaorm/client';
import {
    CopyButton,
    Empty,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    PageHeader,
    Pager,
    SearchField,
    SkeletonRows,
    StatusChip,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
    Tag,
    useDebouncedCallback,
} from '@ottabase/ui';
import type { PaginatedResponse } from '@ottabase/utils/pagination';
import { Link, useNavigate } from '@tanstack/react-router';
import { UserRound } from 'lucide-react';
import { useMemo, useState } from 'react';

const PER_PAGE = 25;

interface User {
    id: string;
    name: string | null;
    email: string | null;
    emailVerified: string | null;
    image: string | null;
    createdAt: string;
    /** Roles held over the whole platform. Most people have none; a role in an organization is not among them. */
    systemRoles: string[];
    platformAdmin: boolean;
}

/** /admin/access/users: everyone with an account, searched on the server. A row opens what the person can do. */
export function UserManagementPage() {
    const navigate = useNavigate();
    const [searchTerm, setSearchTerm] = useState('');
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);
    // Debounced, so the API is not asked on every keystroke
    const applySearch = useDebouncedCallback((term: string) => {
        setSearch(term.trim());
        setPage(1);
    }, 300);

    const queryParams = useMemo(() => {
        const params = new URLSearchParams();
        params.set('page', String(page));
        params.set('per_page', String(PER_PAGE));
        if (search) params.set('search', search);
        return params.toString();
    }, [page, search]);

    const {
        data: response,
        isLoading,
        error,
        refetch,
    } = useApiQuery<PaginatedResponse<User>>({
        entity: 'users',
        queryKey: ['admin-users', queryParams],
        endpoint: `/api/admin/users?${queryParams}`,
        // The last page stays on screen while the next one loads: no flash under someone who is typing
        queryOptions: {
            staleTime: 2 * 60 * 1000,
            placeholderData: (previous) => previous,
            meta: { errorPresentation: 'inline' },
        },
    });

    const users = response?.data ?? [];
    const pagination = response?.pagination;
    const open = (user: User) =>
        void navigate({ to: '/admin/access/users/$userId/rbac', params: { userId: user.id } as never });

    return (
        <div className="flex flex-col gap-8">
            <PageHeader
                title="Users"
                description="Everyone with an account. Open one to see what they can do and where it comes from."
            />

            <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <SearchField
                        label="Search by name or email"
                        value={searchTerm}
                        onChange={(value) => {
                            setSearchTerm(value);
                            applySearch(value);
                        }}
                    />
                    {pagination && (
                        <span className="text-sm tabular-nums text-muted-foreground" aria-live="polite">
                            {pagination.total.toLocaleString()} {pagination.total === 1 ? 'person' : 'people'}
                            {search && ' found'}
                        </span>
                    )}
                </div>

                {error ? (
                    <ApiErrorDisplay what="The users" error={error} onRetry={() => refetch()} />
                ) : isLoading ? (
                    <SkeletonRows label="Loading users" rows={8} />
                ) : users.length === 0 ? (
                    <Empty>
                        <EmptyIcon>
                            <UserRound />
                        </EmptyIcon>
                        <EmptyTitle>{search ? `Nobody matches "${search}"` : 'Nobody has signed up yet'}</EmptyTitle>
                        <EmptyDescription>
                            {search
                                ? 'Names and email addresses are searched. Try part of either.'
                                : 'People show up here as soon as they create an account.'}
                        </EmptyDescription>
                    </Empty>
                ) : (
                    <div className="overflow-hidden rounded-xl border">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Person</TableHead>
                                    <TableHead className="max-sm:hidden">Email address</TableHead>
                                    <TableHead className="max-lg:hidden">Joined</TableHead>
                                    <TableHead className="max-lg:hidden">User ID</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {users.map((user) => (
                                    <TableRow key={user.id} interactive onClick={() => open(user)}>
                                        <TableCell className="max-w-[24rem] py-2.5 max-sm:max-w-[calc(100vw-4rem)]">
                                            <div className="flex items-center gap-3">
                                                <PersonAvatar person={user} />
                                                <div className="min-w-0">
                                                    {/* The name is the row's link, for the keyboard and a new tab */}
                                                    <span className="flex min-w-0 items-center gap-2">
                                                        <Link
                                                            to="/admin/access/users/$userId/rbac"
                                                            params={{ userId: user.id }}
                                                            onClick={(event) => event.stopPropagation()}
                                                            className="truncate rounded-sm font-medium"
                                                        >
                                                            {personName(user)}
                                                        </Link>
                                                        {user.platformAdmin ? (
                                                            <Tag className="shrink-0">Platform admin</Tag>
                                                        ) : (
                                                            user.systemRoles?.map((role) => (
                                                                <Tag key={role} mono className="shrink-0">
                                                                    {role}
                                                                </Tag>
                                                            ))
                                                        )}
                                                    </span>
                                                    <span className="block truncate text-[0.8125rem] text-muted-foreground">
                                                        {user.name ? user.email : 'No name given'}
                                                    </span>
                                                    {!user.emailVerified && (
                                                        <StatusChip tone="amber" className="mt-1.5 sm:hidden">
                                                            Not verified
                                                        </StatusChip>
                                                    )}
                                                </div>
                                            </div>
                                        </TableCell>
                                        <TableCell className="max-sm:hidden">
                                            {user.emailVerified ? (
                                                <span className="text-muted-foreground">Verified</span>
                                            ) : (
                                                <StatusChip tone="amber">Not verified</StatusChip>
                                            )}
                                        </TableCell>
                                        <TableCell className="text-muted-foreground max-lg:hidden">
                                            <RelativeTime value={user.createdAt} fallback="Unknown" />
                                        </TableCell>
                                        <TableCell
                                            className="max-lg:hidden"
                                            onClick={(event) => event.stopPropagation()}
                                        >
                                            <span className="inline-flex items-center gap-1 font-mono text-xs text-muted-foreground">
                                                <span title={user.id}>{user.id.slice(0, 8)}</span>
                                                <CopyButton value={user.id} label={`the ID of ${personName(user)}`} />
                                            </span>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </div>
                )}

                {pagination && (
                    <Pager
                        page={pagination.page}
                        totalPages={pagination.totalPages}
                        total={pagination.total}
                        noun="people"
                        onPage={setPage}
                    />
                )}
            </div>
        </div>
    );
}
