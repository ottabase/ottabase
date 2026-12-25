import { PersonAvatar, personName } from '@/components/Person';
import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { RelativeTime } from '@/components/RelativeTime';
import {
    useInviteMember,
    useOrganizationMembers,
    useRemoveMember,
    useUpdateMemberRole,
    useUpdateMemberStatus,
} from '@/hooks/useRBAC';
import { getErrorMessage } from '@/lib/api';
import type { MemberRole, OrganizationMemberRecord } from '@/types/rbac';
import {
    Button,
    ConfirmDialog,
    CopyButton,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    NativeSelect,
    NativeSelectOption,
    Pager,
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
    SkeletonRows,
    StatusChip,
    Switch,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
    toast,
} from '@ottabase/ui';
import { useParams } from '@tanstack/react-router';
import { Mail, RefreshCw, Trash2, UserPlus, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { InviteMemberForm, type InviteMemberFormData } from './components/InviteMemberForm';
import { OrganizationHeader, useCurrentOrganization } from './components/OrganizationHeader';

/**
 * /admin/access/organizations/:id/members: who is in, and who has been asked. An invitation is a row like any other
 * until its address signs up: it has no account yet, so its role and access wait, and it can be withdrawn.
 */
export function OrganizationMembersPage() {
    const { organizationId = '' } = useParams({ strict: false }) as { organizationId?: string };
    const [inviting, setInviting] = useState(false);
    const [removing, setRemoving] = useState<OrganizationMemberRecord | null>(null);
    const [page, setPage] = useState(1);
    const { data: response, isLoading, isRefetching, error, refetch } = useOrganizationMembers(organizationId, page);
    const members = response?.data ?? [];
    const pagination = response?.pagination;
    const invited = members.filter((member) => !member.userId).length;

    const inviteMutation = useInviteMember();
    const roleMutation = useUpdateMemberRole();
    const statusMutation = useUpdateMemberStatus();
    const removeMutation = useRemoveMember();
    const changing = roleMutation.isPending || statusMutation.isPending;

    useCurrentOrganization(organizationId);
    useEffect(() => setPage(1), [organizationId]);

    const changeRole = (member: OrganizationMemberRecord, role: MemberRole) => {
        if (!member.userId) return;
        roleMutation.mutate(
            { userId: member.userId, role, organizationId },
            {
                onSuccess: () => toast.success(`${personName(member.user ?? {})} is now ${role}`),
                onError: (err) => toast.error('Their place was not changed', { description: getErrorMessage(err) }),
            },
        );
    };

    const changeAccess = (member: OrganizationMemberRecord, on: boolean) => {
        if (!member.userId) return;
        statusMutation.mutate(
            { userId: member.userId, status: on ? 'active' : 'suspended', organizationId },
            {
                onSuccess: () => toast.success(on ? 'Their access is back on' : 'Their access is suspended'),
                onError: (err) => toast.error('Their access was not changed', { description: getErrorMessage(err) }),
            },
        );
    };

    const confirmRemove = () => {
        if (!removing) return;
        removeMutation.mutate(
            { memberId: removing.id, userId: removing.userId ?? undefined, organizationId },
            {
                onSuccess: () => {
                    toast.success(removing.userId ? 'Removed from the organization' : 'Invitation withdrawn');
                    setRemoving(null);
                },
                onError: (err) => toast.error('Not removed', { description: getErrorMessage(err) }),
            },
        );
    };

    const invite = async (data: InviteMemberFormData) => {
        try {
            await inviteMutation.mutateAsync({ ...data, organizationId });
        } catch (err) {
            throw new Error(getErrorMessage(err));
        }
        toast.success(data.email ? `Invited ${data.email}` : 'Added to the organization');
        setInviting(false);
    };

    const inviteButton = (
        <Button onClick={() => setInviting(true)}>
            <UserPlus className="draw-line" />
            Invite someone
        </Button>
    );

    return (
        <div className="flex flex-col gap-8">
            <OrganizationHeader
                organizationId={organizationId}
                actions={
                    <>
                        <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Refresh"
                            loading={isRefetching}
                            onClick={() => void refetch()}
                        >
                            <RefreshCw className="draw-line" />
                        </Button>
                        {inviteButton}
                    </>
                }
            />

            {error ? (
                <ApiErrorDisplay what="The members" error={error} onRetry={() => refetch()} />
            ) : isLoading ? (
                <SkeletonRows label="Loading members" />
            ) : members.length === 0 ? (
                <Empty>
                    <EmptyIcon>
                        <Users />
                    </EmptyIcon>
                    <EmptyTitle>Nobody is in yet</EmptyTitle>
                    <EmptyDescription>Invite the first member by their email address.</EmptyDescription>
                    <EmptyContent>{inviteButton}</EmptyContent>
                </Empty>
            ) : (
                <div className="flex flex-col gap-3">
                    <p className="self-end text-sm tabular-nums text-muted-foreground">
                        {(pagination?.total ?? members.length).toLocaleString()} in all
                        {invited > 0 &&
                            `, ${invited} still invited${(pagination?.totalPages ?? 1) > 1 ? ' on this page' : ''}`}
                    </p>
                    {/* On a phone everything a row can do fits beside the name, the way out of the team included */}
                    <div className="overflow-hidden rounded-xl border max-sm:[&_:is(td,th)]:px-2 max-sm:[&_:is(td,th):first-child]:pl-3">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Person</TableHead>
                                    <TableHead>
                                        Place<span className="max-lg:hidden"> on the team</span>
                                    </TableHead>
                                    <TableHead>Access</TableHead>
                                    <TableHead className="max-lg:hidden">Since</TableHead>
                                    <TableHead>
                                        <span className="sr-only">Actions</span>
                                    </TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {members.map((member) =>
                                    member.userId ? (
                                        <TableRow key={member.id}>
                                            <TableCell className="max-w-[20rem] py-2.5 max-lg:max-w-[12rem] max-sm:max-w-[7.25rem]">
                                                <div className="flex items-center gap-3">
                                                    <PersonAvatar
                                                        person={member.user ?? {}}
                                                        className="max-sm:hidden"
                                                    />
                                                    <div className="min-w-0">
                                                        <span className="block truncate font-medium">
                                                            {personName(member.user ?? {})}
                                                        </span>
                                                        <span className="flex items-center gap-1 text-[0.8125rem] text-muted-foreground">
                                                            <span className="truncate">
                                                                {member.user?.name
                                                                    ? member.user.email
                                                                    : 'No name given'}
                                                            </span>
                                                            <CopyButton
                                                                value={member.userId}
                                                                label="their user ID"
                                                                className="-my-2 size-7 max-lg:hidden"
                                                            />
                                                        </span>
                                                        {/* Where the row is narrow the switch stands alone, so the reason it is off goes here */}
                                                        {member.status !== 'active' && (
                                                            <StatusChip tone="amber" className="mt-1 lg:hidden">
                                                                {member.status === 'suspended'
                                                                    ? 'Suspended'
                                                                    : 'Invited'}
                                                            </StatusChip>
                                                        )}
                                                    </div>
                                                </div>
                                            </TableCell>
                                            <TableCell>
                                                <NativeSelect
                                                    size="sm"
                                                    wrapperClassName="min-w-[6.5rem]"
                                                    aria-label={`Place of ${personName(member.user ?? {})}`}
                                                    value={member.role}
                                                    disabled={changing}
                                                    onChange={(event) =>
                                                        changeRole(member, event.target.value as MemberRole)
                                                    }
                                                >
                                                    <NativeSelectOption value="owner">Owner</NativeSelectOption>
                                                    <NativeSelectOption value="admin">Admin</NativeSelectOption>
                                                    <NativeSelectOption value="member">Member</NativeSelectOption>
                                                </NativeSelect>
                                            </TableCell>
                                            <TableCell>
                                                <span className="flex items-center gap-2.5">
                                                    <Switch
                                                        checked={member.status === 'active'}
                                                        disabled={changing}
                                                        aria-label={`Access of ${personName(member.user ?? {})}`}
                                                        onCheckedChange={(on) => changeAccess(member, on)}
                                                    />
                                                    {member.status === 'active' ? (
                                                        <span className="text-muted-foreground max-lg:sr-only">On</span>
                                                    ) : (
                                                        <StatusChip tone="amber" className="max-lg:hidden">
                                                            {member.status === 'suspended' ? 'Suspended' : 'Invited'}
                                                        </StatusChip>
                                                    )}
                                                </span>
                                            </TableCell>
                                            <TableCell className="text-muted-foreground max-lg:hidden">
                                                <RelativeTime
                                                    value={member.joinedAt ?? member.invitedAt}
                                                    fallback="Unknown"
                                                />
                                            </TableCell>
                                            <TableCell className="w-px">
                                                <Button
                                                    variant="ghost"
                                                    size="icon-sm"
                                                    aria-label={`Remove ${personName(member.user ?? {})}`}
                                                    onClick={() => setRemoving(member)}
                                                >
                                                    <Trash2 className="draw-line" />
                                                </Button>
                                            </TableCell>
                                        </TableRow>
                                    ) : (
                                        <TableRow key={member.id}>
                                            <TableCell className="max-w-[20rem] py-2.5 max-lg:max-w-[12rem] max-sm:max-w-[7.25rem]">
                                                <div className="flex items-center gap-3">
                                                    {/* Not a person yet: an envelope in a dashed place */}
                                                    <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-dashed max-sm:hidden border-input text-muted-foreground">
                                                        <Mail className="size-4" aria-hidden="true" />
                                                    </span>
                                                    <div className="min-w-0">
                                                        <span className="block truncate font-medium">
                                                            {member.invitedEmail || 'No address'}
                                                        </span>
                                                        <span className="block truncate text-[0.8125rem] text-muted-foreground">
                                                            Joins when they sign up with this address
                                                        </span>
                                                    </div>
                                                </div>
                                            </TableCell>
                                            <TableCell className="pl-6 capitalize text-muted-foreground">
                                                {member.role}
                                            </TableCell>
                                            <TableCell>
                                                <StatusChip tone="amber">Invited</StatusChip>
                                            </TableCell>
                                            <TableCell className="text-muted-foreground max-lg:hidden">
                                                Asked <RelativeTime value={member.invitedAt} fallback="earlier" />
                                            </TableCell>
                                            <TableCell className="w-px">
                                                <Button
                                                    variant="ghost"
                                                    size="icon-sm"
                                                    aria-label={`Withdraw the invitation to ${member.invitedEmail ?? 'this address'}`}
                                                    onClick={() => setRemoving(member)}
                                                >
                                                    <Trash2 className="draw-line" />
                                                </Button>
                                            </TableCell>
                                        </TableRow>
                                    ),
                                )}
                            </TableBody>
                        </Table>
                    </div>
                    {pagination && (
                        <Pager
                            page={pagination.page}
                            totalPages={pagination.totalPages}
                            total={pagination.total}
                            noun="members"
                            onPage={setPage}
                        />
                    )}
                </div>
            )}

            <Sheet open={inviting} onOpenChange={setInviting}>
                <SheetContent>
                    <SheetHeader>
                        <SheetTitle>Invite someone</SheetTitle>
                        <SheetDescription>They get access to this organization and to no other.</SheetDescription>
                    </SheetHeader>
                    <InviteMemberForm onSubmit={invite} onCancel={() => setInviting(false)} />
                </SheetContent>
            </Sheet>

            <ConfirmDialog
                open={removing !== null}
                onOpenChange={(open) => !open && setRemoving(null)}
                title={
                    removing?.userId
                        ? `Remove ${personName(removing.user ?? {})}?`
                        : `Withdraw the invitation to ${removing?.invitedEmail ?? 'this address'}?`
                }
                description={
                    removing?.userId
                        ? 'They lose access to this organization right away. Their account stays.'
                        : 'If they sign up with this address later, they are not added.'
                }
                tone="destructive"
                secondaryActionText="Cancel"
                primaryActionText={removing?.userId ? 'Remove' : 'Withdraw'}
                onConfirm={confirmRemove}
                confirmProps={{ disabled: removeMutation.isPending }}
                cancelProps={{ disabled: removeMutation.isPending }}
            />
        </div>
    );
}
