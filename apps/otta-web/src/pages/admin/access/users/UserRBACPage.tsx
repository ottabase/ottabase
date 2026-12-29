/**
 * /admin/access/users/:id/rbac: what one person can do, and where it comes from.
 *
 * Memberships come from GET /api/admin/users/:id, which returns only the organizations the caller is in too; the page
 * says so instead of claiming a complete list. Changes go through /api/admin/organizations/:orgId/members/*, which
 * guards the last owner. A platform admin can also clear the person's two-factor sign-in here, for a lost device or a
 * factor that is not theirs (POST /api/admin/users/:id/two-factor/reset).
 */
import { usePageName } from '@/hooks/usePageName';
import { PersonAvatar, personName } from '@/components/Person';
import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { RelativeTime } from '@/components/RelativeTime';
import { useInviteMember, useRemoveMember, useRoles, useUpdateMemberRole } from '@/hooks/useRBAC';
import { api, getErrorMessage } from '@/lib/api';
import { getCsrfToken } from '@/lib/auth-api';
import type { MemberRole, OrganizationMemberRecord, OrganizationRecord } from '@/types/rbac';
import { useApiQuery } from '@ottabase/ottaorm/client';
import { OttaSelect, type OttaSelectItem } from '@ottabase/ottaselect';
import {
    Button,
    cn,
    ConfirmDialog,
    CopyButton,
    DataList,
    DataListItem,
    DataListLabel,
    DataListValue,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    Field,
    FieldGroup,
    FieldTitle,
    NativeSelect,
    NativeSelectOption,
    PageHeader,
    PageSection,
    Sheet,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
    Skeleton,
    SkeletonRows,
    Tag,
    toast,
} from '@ottabase/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from '@tanstack/react-router';
import { Building2, ChevronDown, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { permissionWords, sortPermissions } from '../permissions';
import { SheetError } from '../../SheetError';
import { RoleChoice } from '../RoleChoice';
import { AccessQuestion } from './AccessQuestion';

interface UserDetail {
    id: string;
    name: string | null;
    email: string | null;
    image: string | null;
    emailVerified?: string | number | null;
    createdAt?: string | number | null;
    /** The person's formatting preferences, shown read-only (they change them on /profile). */
    timezone?: string | null;
    locale?: string | null;
    memberships?: OrganizationMemberRecord[];
    /** Roles held over the whole platform, on top of whatever an organization gives. */
    systemRoles?: string[];
    platformAdmin?: boolean;
    /** What they need besides their password to sign in. Null when it could not be read. */
    twoFactor?: { app: boolean; passkeys: number } | null;
}

/** "an authenticator app and 2 passkeys", or null when two-factor is off. */
function twoFactorWords(twoFactor: UserDetail['twoFactor']): string | null {
    const parts = [
        twoFactor?.app && 'an authenticator app',
        twoFactor?.passkeys && (twoFactor.passkeys === 1 ? '1 passkey' : `${twoFactor.passkeys} passkeys`),
    ].filter(Boolean);
    return parts.length ? parts.join(' and ') : null;
}

interface Membership {
    id: string;
    organizationId: string;
    /** Null while the names are on their way. */
    organizationName: string | null;
    /** The place on the team. */
    role: MemberRole;
    /** The roles that carry permissions. */
    grantedRoles: string[];
    joinedAt: number | null;
}

/**
 * Membership timestamps come from BaseModel.toJson(), which writes dates as epoch-ms numbers, and some callers send
 * them as digit strings. `new Date('1780639598433')` is an invalid date, so digits are read as a number first.
 */
function toMs(value: string | number | null | undefined): number | null {
    if (value === null || value === undefined || value === '') return null;
    const ms = typeof value === 'number' ? value : /^-?\d+$/.test(value.trim()) ? Number(value) : Date.parse(value);
    return Number.isNaN(ms) ? null : ms;
}

/** Organizations by name, for the picker: searched on the server, so it finds any of them and not the first page. */
async function searchOrganizations(query: string): Promise<OttaSelectItem[]> {
    const { data } = await api<{ data: OrganizationRecord[] }>('/api/ottaorm/organizations', {
        params: { perPage: 20, orderBy: 'name', orderDirection: 'asc', ...(query.trim() && { search: query.trim() }) },
    });
    return data.map((org) => ({ id: org.id, name: org.name }));
}

export function UserRBACPage() {
    const { userId } = useParams({ strict: false }) as { userId: string };
    const queryClient = useQueryClient();
    const { data: roles = [] } = useRoles();

    const [adding, setAdding] = useState(false);
    const [selectedOrg, setSelectedOrg] = useState<OttaSelectItem | null>(null);
    const [selectedRole, setSelectedRole] = useState<MemberRole>('member');
    const [removing, setRemoving] = useState<Membership | null>(null);
    const [clearing, setClearing] = useState(false);

    const {
        data: user,
        isLoading,
        error,
        refetch,
    } = useApiQuery<{ data: UserDetail }, UserDetail>({
        entity: 'users',
        queryKey: ['admin', userId],
        endpoint: `/api/admin/users/${userId}`,
        select: (response) => response.data,
        queryOptions: { enabled: !!userId, meta: { errorPresentation: 'inline' } },
    });

    const raw = user?.memberships ?? [];
    const organizationIds = raw.map((membership) => membership.organizationId).sort();
    // The names of exactly these organizations: the plain list stops at its first page
    const { data: organizations, isLoading: namesLoading } = useApiQuery<
        { data: OrganizationRecord[] },
        OrganizationRecord[]
    >({
        entity: 'organizations',
        queryKey: ['list', 'by-id', organizationIds],
        endpoint: `/api/ottaorm/organizations?${new URLSearchParams({
            where: JSON.stringify({ id: { $in: organizationIds } }),
            perPage: '100',
        })}`,
        select: (response) => response.data,
        // Without the names the page still stands: it says so in their place
        queryOptions: { enabled: organizationIds.length > 0, meta: { errorPresentation: 'inline' } },
    });
    const memberships: Membership[] = raw.map((membership) => ({
        id: membership.id,
        organizationId: membership.organizationId,
        organizationName:
            organizations?.find((org) => org.id === membership.organizationId)?.name ??
            (namesLoading ? null : 'Unnamed organization'),
        role: membership.role,
        grantedRoles: membership.grantedRoles ?? [],
        joinedAt: toMs(membership.joinedAt),
    }));

    const inviteMutation = useInviteMember();
    const removeMutation = useRemoveMember();
    const updateRoleMutation = useUpdateMemberRole();
    const refreshUser = () => void queryClient.invalidateQueries({ queryKey: ['users', 'admin', userId] });
    const clearTwoFactor = useMutation({
        mutationFn: async () =>
            api(`/api/admin/users/${userId}/two-factor/reset`, {
                method: 'POST',
                body: { csrfToken: await getCsrfToken() },
            }),
        meta: { errorPresentation: 'inline' },
        onSuccess: () => {
            toast.success('Two-factor sign-in cleared', {
                description: 'They are signed out everywhere, and sign in again without it.',
            });
            setClearing(false);
            refreshUser();
        },
        onError: (err) => {
            setClearing(false);
            toast.error('Two-factor sign-in was not cleared', { description: getErrorMessage(err) });
        },
    });

    const add = (event: React.FormEvent) => {
        event.preventDefault();
        if (!selectedOrg) return;
        inviteMutation.mutate(
            { organizationId: String(selectedOrg.id), userId, role: selectedRole, status: 'active' },
            {
                onSuccess: () => {
                    toast.success(`Added to ${selectedOrg.name}`);
                    setAdding(false);
                    setSelectedOrg(null);
                    setSelectedRole('member');
                    refreshUser();
                },
            },
        );
    };

    const changeRole = (membership: Membership, role: MemberRole) =>
        updateRoleMutation.mutate(
            { userId, role, organizationId: membership.organizationId },
            {
                onSuccess: () => {
                    toast.success(`Now ${role} in ${membership.organizationName ?? 'the organization'}`);
                    refreshUser();
                },
                onError: (err) => toast.error('Their place was not changed', { description: getErrorMessage(err) }),
            },
        );

    const remove = () => {
        if (!removing) return;
        removeMutation.mutate(
            { memberId: removing.id, userId, organizationId: removing.organizationId },
            {
                onSuccess: () => {
                    toast.success(`Removed from ${removing.organizationName ?? 'the organization'}`);
                    setRemoving(null);
                    refreshUser();
                },
                onError: (err) => toast.error('Not removed', { description: getErrorMessage(err) }),
            },
        );
    };

    usePageName(user && personName(user));
    if (error) return <ApiErrorDisplay level={1} what="This user" error={error} onRetry={() => refetch()} />;
    if (isLoading || !user) return <SkeletonRows label="Loading the user" rows={4} />;

    const name = personName(user);
    const systemRoles = user.systemRoles ?? [];
    const twoFactor = twoFactorWords(user.twoFactor);
    const addButton = (
        <Button
            onClick={() => {
                // Yesterday's refusal does not greet today's try
                inviteMutation.reset();
                setAdding(true);
            }}
        >
            <Plus className="draw-line" />
            Add to an organization
        </Button>
    );

    return (
        <div className="flex flex-col gap-8">
            <div className="flex items-start gap-4 sm:items-center">
                <PersonAvatar person={user} className="size-14 text-lg" />
                <PageHeader
                    className="min-w-0 flex-1"
                    title={<span className="min-w-0 break-words">{name}</span>}
                    description={user.name ? user.email : 'No name given'}
                    actions={
                        <>
                            <Button variant="outline" asChild>
                                <Link to="/admin/security/audit" search={{ userId: user.id } as never}>
                                    What they did
                                </Link>
                            </Button>
                            {memberships.length > 0 && addButton}
                        </>
                    }
                />
            </div>

            {memberships.length > 0 && (
                <AccessQuestion
                    userId={user.id}
                    person={user}
                    name={name}
                    organizations={memberships}
                    roles={roles}
                    systemRoles={systemRoles}
                />
            )}

            {systemRoles.length > 0 && (
                <PageSection
                    split
                    title="Over the whole platform"
                    description={
                        user.platformAdmin
                            ? 'A platform admin runs this app: every page here, and settings no organization owns.'
                            : 'These count everywhere, on top of what an organization gives.'
                    }
                >
                    <ul className="flex flex-col divide-y rounded-xl border">
                        {systemRoles.map((role) => (
                            <li key={role} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5 text-sm">
                                <span className="font-mono text-[0.8125rem] font-medium">{role}</span>
                                <span className="flex flex-wrap gap-1.5">
                                    {sortPermissions(
                                        roles.find((record) => record.name === role)?.permissions ?? [],
                                    ).map((permission) => (
                                        <Tag key={permission} mono title={permissionWords(permission)}>
                                            {permission}
                                        </Tag>
                                    ))}
                                </span>
                            </li>
                        ))}
                    </ul>
                </PageSection>
            )}

            <PageSection
                title="In organizations"
                description="Their place on the team, and what the roles they hold there let them do. Only the organizations you are in too are listed."
            >
                {memberships.length === 0 ? (
                    <Empty>
                        <EmptyIcon>
                            <Building2 />
                        </EmptyIcon>
                        <EmptyTitle>You share no organization with them</EmptyTitle>
                        <EmptyDescription>
                            They may belong to others. Add them to one of yours to give them access there.
                        </EmptyDescription>
                        <EmptyContent>{addButton}</EmptyContent>
                    </Empty>
                ) : (
                    <ul className="flex flex-col divide-y rounded-xl border">
                        {memberships.map((membership) => (
                            <MembershipRow
                                key={membership.organizationId}
                                membership={membership}
                                permissions={[
                                    ...new Set(
                                        membership.grantedRoles.flatMap(
                                            (name) => roles.find((role) => role.name === name)?.permissions ?? [],
                                        ),
                                    ),
                                ]}
                                startOpen={memberships.length === 1}
                                busy={updateRoleMutation.isPending || removeMutation.isPending}
                                onRole={(role) => changeRole(membership, role)}
                                onRemove={() => setRemoving(membership)}
                            />
                        ))}
                    </ul>
                )}
            </PageSection>

            <PageSection
                split
                title="Account"
                description="They set their own time zone and language on their profile."
            >
                <DataList className="gap-y-3">
                    <DataListItem>
                        <DataListLabel>User ID</DataListLabel>
                        <DataListValue className="flex items-center gap-1 font-mono text-[0.8125rem]">
                            <span className="min-w-0 break-all">{user.id}</span>
                            <CopyButton value={user.id} label="user ID" className="-my-1.5" />
                        </DataListValue>
                    </DataListItem>
                    <DataListItem>
                        <DataListLabel>Email address</DataListLabel>
                        <DataListValue>{user.emailVerified ? 'Verified' : 'Not verified'}</DataListValue>
                    </DataListItem>
                    <DataListItem>
                        <DataListLabel>Two-factor sign-in</DataListLabel>
                        <DataListValue className="flex flex-wrap items-center gap-x-3 gap-y-1">
                            {twoFactor ? `On, with ${twoFactor}` : user.twoFactor ? 'Off' : 'Could not be read'}
                            {twoFactor && (
                                <Button variant="outline" size="sm" onClick={() => setClearing(true)}>
                                    Clear two-factor
                                </Button>
                            )}
                        </DataListValue>
                    </DataListItem>
                    <DataListItem>
                        <DataListLabel>Joined</DataListLabel>
                        <DataListValue>
                            <RelativeTime value={toMs(user.createdAt)} fallback="Unknown" />
                        </DataListValue>
                    </DataListItem>
                    <DataListItem>
                        <DataListLabel>Time zone</DataListLabel>
                        <DataListValue>{user.timezone || 'Not set'}</DataListValue>
                    </DataListItem>
                    <DataListItem>
                        <DataListLabel>Language</DataListLabel>
                        <DataListValue>{user.locale || 'Not set'}</DataListValue>
                    </DataListItem>
                </DataList>
            </PageSection>

            <Sheet open={adding} onOpenChange={setAdding}>
                <SheetContent>
                    <SheetHeader>
                        <SheetTitle>Add {name} to an organization</SheetTitle>
                        <SheetDescription>
                            They join the team right away. This sets who may manage the team, not what they can do in
                            the app.
                        </SheetDescription>
                    </SheetHeader>
                    <form onSubmit={add} className="flex flex-1 flex-col gap-6">
                        <FieldGroup>
                            <Field>
                                <FieldTitle>Organization</FieldTitle>
                                <OttaSelect
                                    mode="single"
                                    value={selectedOrg}
                                    onChange={(value) => setSelectedOrg(value as OttaSelectItem | null)}
                                    fetchCollection={async (query) =>
                                        (await searchOrganizations(query)).filter(
                                            (org) => !organizationIds.includes(String(org.id)),
                                        )
                                    }
                                    placeholder="Choose an organization"
                                    searchPlaceholder="Search by name"
                                    loadingMessage="Searching"
                                    emptyMessage="No other organization matches"
                                    className="w-full"
                                />
                            </Field>
                            <RoleChoice value={selectedRole} onChange={setSelectedRole} />
                        </FieldGroup>
                        {inviteMutation.isError && (
                            <SheetError title="They were not added" reason={getErrorMessage(inviteMutation.error)} />
                        )}
                        <SheetFooter>
                            <Button type="button" variant="ghost" onClick={() => setAdding(false)}>
                                Cancel
                            </Button>
                            <Button type="submit" loading={inviteMutation.isPending} disabled={!selectedOrg}>
                                Add to organization
                            </Button>
                        </SheetFooter>
                    </form>
                </SheetContent>
            </Sheet>

            <ConfirmDialog
                open={removing !== null}
                onOpenChange={(open) => !open && setRemoving(null)}
                title={`Remove ${name} from ${removing?.organizationName ?? 'the organization'}?`}
                description="They lose access to everything in it right away. Their account stays."
                tone="destructive"
                secondaryActionText="Cancel"
                primaryActionText="Remove"
                onConfirm={remove}
                confirmProps={{ disabled: removeMutation.isPending }}
                cancelProps={{ disabled: removeMutation.isPending }}
            />

            <ConfirmDialog
                open={clearing}
                onOpenChange={(open) => !open && setClearing(false)}
                title={`Clear two-factor sign-in for ${name}?`}
                description="Their authenticator app, passkeys and recovery codes stop working, and they are signed out everywhere. They sign in again without a second step. Use it when they lost their device, or when a factor on the account is not theirs. They get an email about it."
                tone="destructive"
                secondaryActionText="Cancel"
                primaryActionText="Clear two-factor"
                onConfirm={() => clearTwoFactor.mutate()}
                confirmProps={{ disabled: clearTwoFactor.isPending }}
                cancelProps={{ disabled: clearTwoFactor.isPending }}
            />
        </div>
    );
}

/** One organization: the role in it, and the permissions hanging from that role. */
function MembershipRow({
    membership,
    permissions,
    startOpen,
    busy,
    onRole,
    onRemove,
}: {
    membership: Membership;
    permissions: string[];
    startOpen: boolean;
    busy: boolean;
    onRole: (role: MemberRole) => void;
    onRemove: () => void;
}) {
    const [open, setOpen] = useState(startOpen);
    const where = membership.organizationName ?? 'this organization';
    const listId = `grants-${membership.organizationId}`;
    return (
        <li className="flex flex-col">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3">
                <div className="min-w-0 flex-1 basis-48">
                    <Link
                        to="/admin/access/organizations/$organizationId/members"
                        params={{ organizationId: membership.organizationId }}
                        className="link-line font-medium"
                    >
                        {membership.organizationName ?? <Skeleton className="h-4 w-40" />}
                    </Link>
                    <span className="block text-[0.8125rem] text-muted-foreground">
                        Joined <RelativeTime value={membership.joinedAt} fallback="on an unknown date" />
                        {membership.grantedRoles.length > 0
                            ? `, holds the ${membership.grantedRoles.join(' and ')} role`
                            : ', no permissions yet'}
                    </span>
                </div>
                <div className="flex items-center gap-1">
                    <NativeSelect
                        aria-label={`Place on the team of ${where}`}
                        value={membership.role}
                        disabled={busy}
                        onChange={(event) => onRole(event.target.value as MemberRole)}
                        wrapperClassName="mr-1"
                    >
                        <NativeSelectOption value="owner">Owner</NativeSelectOption>
                        <NativeSelectOption value="admin">Admin</NativeSelectOption>
                        <NativeSelectOption value="member">Member</NativeSelectOption>
                    </NativeSelect>
                    <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Remove from ${where}`}
                        disabled={busy}
                        onClick={onRemove}
                    >
                        <Trash2 className="draw-line" />
                    </Button>
                    <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-expanded={open}
                        aria-controls={listId}
                        aria-label={`What they can do in ${where}`}
                        onClick={() => setOpen((value) => !value)}
                    >
                        <ChevronDown
                            className={cn('transition duration-normal ease-theme', open && 'rotate-180')}
                            aria-hidden="true"
                        />
                    </Button>
                </div>
            </div>
            <div
                id={listId}
                inert={!open}
                className={cn(
                    'grid transition-[grid-template-rows] duration-slow ease-theme',
                    open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
                )}
            >
                <div className="min-h-0 overflow-hidden">
                    {permissions.length === 0 ? (
                        <p className="max-w-prose px-4 pb-4 text-sm text-muted-foreground">
                            They can sign in to it and see their own things. Everything that asks for a permission is
                            refused until someone grants them a role.
                        </p>
                    ) : (
                        // The permissions hang from the role on one thread
                        <ul className="mx-4 mb-4 grid gap-x-8 border-l border-input sm:grid-cols-2">
                            {sortPermissions(permissions).map((permission) => (
                                <li
                                    key={permission}
                                    className="relative flex items-baseline justify-between gap-3 py-1.5 pl-5 text-sm before:absolute before:left-0 before:top-1/2 before:h-px before:w-3 before:bg-input sm:even:before:hidden"
                                >
                                    <span>{permissionWords(permission)}</span>
                                    <code className="shrink-0 font-mono text-xs text-muted-foreground">
                                        {permission}
                                    </code>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            </div>
        </li>
    );
}
