import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { RelativeTime } from '@/components/RelativeTime';
import type { OrganizationRecord } from '@/types/rbac';
import { useApiQuery } from '@ottabase/ottaorm/client';
import {
    Button,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    PageHeader,
    Pager,
    SearchField,
    SkeletonRows,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
    useDebouncedCallback,
} from '@ottabase/ui';
import type { PaginatedResponse } from '@ottabase/utils/pagination';
import { Link, useNavigate } from '@tanstack/react-router';
import { Building2, Plus, Settings } from 'lucide-react';
import { useState } from 'react';
import { OrganizationStatusChip, planName } from './components/organization-words';

const PER_PAGE = 25;

/**
 * /admin/access/organizations: the organizations the caller may see (a platform owner sees all of them), searched and
 * paged on the server. A row opens its members, the button beside it its settings, and that is where one is deleted.
 */
export function OrganizationsPage() {
    const navigate = useNavigate();
    const [searchTerm, setSearchTerm] = useState('');
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);
    const applySearch = useDebouncedCallback((term: string) => {
        setSearch(term.trim());
        setPage(1);
    }, 300);

    const params = new URLSearchParams({
        page: String(page),
        perPage: String(PER_PAGE),
        orderBy: 'createdAt',
        orderDirection: 'desc',
        ...(search && { search }),
    }).toString();
    const { data, isLoading, error, refetch } = useApiQuery<PaginatedResponse<OrganizationRecord>>({
        entity: 'organizations',
        // Under the model hooks' ['organizations', 'list'], so creating or deleting one refreshes this too
        queryKey: ['list', params],
        endpoint: `/api/ottaorm/organizations?${params}`,
        queryOptions: { placeholderData: (previous) => previous, meta: { errorPresentation: 'inline' } },
    });

    const organizations = data?.data ?? [];
    const pagination = data?.pagination;

    // Truly empty: the empty state has the button, and there is nothing to search or count
    const none = !isLoading && !error && organizations.length === 0 && !search;

    const newButton = (
        <Button asChild>
            <Link to="/admin/access/organizations/new">
                <Plus className="draw-line" />
                New organization
            </Link>
        </Button>
    );

    return (
        <div className="flex flex-col gap-8">
            <PageHeader
                title="Organizations"
                description="Each one is a tenant: its own members, its own data. Nothing crosses from one to another."
                actions={!none && newButton}
            />

            <div className="flex flex-col gap-3">
                {!none && (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <SearchField
                            label="Search by name or slug"
                            value={searchTerm}
                            onChange={(value) => {
                                setSearchTerm(value);
                                applySearch(value);
                            }}
                        />
                        {pagination && (
                            <span className="text-sm tabular-nums text-muted-foreground" aria-live="polite">
                                {pagination.total.toLocaleString()}{' '}
                                {pagination.total === 1 ? 'organization' : 'organizations'}
                                {search && ' found'}
                            </span>
                        )}
                    </div>
                )}

                {error ? (
                    <ApiErrorDisplay what="The organizations" error={error} onRetry={() => refetch()} />
                ) : isLoading ? (
                    <SkeletonRows label="Loading organizations" rows={8} />
                ) : organizations.length === 0 ? (
                    <Empty>
                        <EmptyIcon>
                            <Building2 />
                        </EmptyIcon>
                        <EmptyTitle>
                            {search ? `No organization matches "${search}"` : 'No organizations yet'}
                        </EmptyTitle>
                        <EmptyDescription>
                            {search
                                ? 'Names and slugs are searched. Try part of either.'
                                : 'Create the first one, then invite its members.'}
                        </EmptyDescription>
                        {!search && <EmptyContent>{newButton}</EmptyContent>}
                    </Empty>
                ) : (
                    <div className="overflow-hidden rounded-xl border">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Organization</TableHead>
                                    <TableHead className="max-lg:hidden">Plan</TableHead>
                                    <TableHead className="max-sm:hidden">State</TableHead>
                                    <TableHead className="max-lg:hidden">Created</TableHead>
                                    <TableHead>
                                        <span className="sr-only">Actions</span>
                                    </TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {organizations.map((org) => (
                                    <TableRow
                                        key={org.id}
                                        interactive
                                        onClick={() =>
                                            void navigate({
                                                to: '/admin/access/organizations/$organizationId/members',
                                                params: { organizationId: org.id } as never,
                                            })
                                        }
                                    >
                                        <TableCell className="max-w-[22rem] py-2.5">
                                            <Link
                                                to="/admin/access/organizations/$organizationId/members"
                                                params={{ organizationId: org.id }}
                                                onClick={(event) => event.stopPropagation()}
                                                className="block truncate rounded-sm font-medium"
                                            >
                                                {org.name}
                                            </Link>
                                            <span className="block truncate font-mono text-xs text-muted-foreground">
                                                {org.slug}
                                            </span>
                                        </TableCell>
                                        <TableCell className="max-lg:hidden">{planName(org.plan)}</TableCell>
                                        <TableCell className="max-sm:hidden">
                                            {org.status === 'active' ? (
                                                <span className="text-muted-foreground">Active</span>
                                            ) : (
                                                <OrganizationStatusChip status={org.status} />
                                            )}
                                        </TableCell>
                                        <TableCell className="text-muted-foreground max-lg:hidden">
                                            <RelativeTime value={org.createdAt} fallback="Unknown" />
                                        </TableCell>
                                        <TableCell className="w-px" onClick={(event) => event.stopPropagation()}>
                                            <Button variant="ghost" size="icon-sm" asChild>
                                                <Link
                                                    to="/admin/access/organizations/$organizationId/settings"
                                                    params={{ organizationId: org.id }}
                                                    aria-label={`Settings of ${org.name}`}
                                                >
                                                    <Settings className="draw-line" />
                                                </Link>
                                            </Button>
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
                        noun="organizations"
                        onPage={setPage}
                    />
                )}
            </div>
        </div>
    );
}
