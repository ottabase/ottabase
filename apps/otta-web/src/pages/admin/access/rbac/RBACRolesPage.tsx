import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { RelativeTime } from '@/components/RelativeTime';
import { useCreateRole, useDeleteRole, useRoles, useUpdateRole } from '@/hooks/useRBAC';
import { getErrorMessage } from '@/lib/api';
import type { RoleRecord } from '@/types/rbac';
import {
    Button,
    ConfirmDialog,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    Sheet,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
    SkeletonRows,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
    Tag,
    TickLine,
    toast,
} from '@ottabase/ui';
import { Copy, KeyRound, Pencil, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { grantFor, permissionCatalog, permissionWords, sortPermissions } from '../permissions';
import { RbacHeader } from './RbacHeader';
import { RoleForm, type RoleDraft } from './RoleForm';

type Editing = { role?: RoleRecord; start?: Partial<RoleDraft> };

/**
 * /admin/access/rbac/roles: every role and how far it reaches. The built-in ones belong to the framework (the server
 * refuses a change to them, and a reseed would undo it), so they open to be read, and copied into one of your own.
 */
export function RBACRolesPage() {
    const { data: roles = [], isLoading, error, refetch } = useRoles();
    const createMutation = useCreateRole();
    const updateMutation = useUpdateRole();
    const deleteMutation = useDeleteRole();
    const [openId, setOpenId] = useState<string | null>(null);
    const [editing, setEditing] = useState<Editing | null>(null);
    const [deleting, setDeleting] = useState<RoleRecord | null>(null);

    const catalog = useMemo(() => permissionCatalog(roles), [roles]);
    const open = roles.find((role) => role.id === openId) ?? null;
    const saveError = createMutation.error ?? updateMutation.error;

    const edit = (next: Editing | null) => {
        createMutation.reset();
        updateMutation.reset();
        setEditing(next);
        setOpenId(null);
    };

    const save = (draft: RoleDraft) => {
        const done = (text: string) => ({
            onSuccess: () => {
                toast.success(text);
                setEditing(null);
            },
        });
        if (editing?.role) {
            const { description, permissions } = draft;
            updateMutation.mutate(
                { id: editing.role.id, data: { description, permissions } },
                done(`${draft.name} is saved`),
            );
        } else {
            createMutation.mutate(draft, done(`${draft.name} is ready to give out`));
        }
    };

    const remove = () => {
        if (!deleting) return;
        deleteMutation.mutate(deleting.id, {
            onSuccess: () => {
                toast.success(`${deleting.name} is deleted`);
                setDeleting(null);
                setOpenId(null);
            },
            onError: (err) => toast.error('Not deleted', { description: getErrorMessage(err) }),
        });
    };

    const newButton = (
        <Button onClick={() => edit({})}>
            <Plus className="draw-line" />
            New role
        </Button>
    );

    return (
        <div className="flex flex-col gap-8">
            {/* With no role at all the empty state has the button */}
            <RbacHeader actions={(isLoading || error || roles.length > 0) && newButton} />

            {error ? (
                <ApiErrorDisplay what="The roles" error={error} onRetry={() => refetch()} />
            ) : isLoading ? (
                <SkeletonRows label="Loading roles" rows={7} />
            ) : roles.length === 0 ? (
                <Empty>
                    <EmptyIcon>
                        <KeyRound />
                    </EmptyIcon>
                    <EmptyTitle>No roles yet</EmptyTitle>
                    <EmptyDescription>
                        The built-in roles arrive when the platform is set up. You can also make your own.
                    </EmptyDescription>
                    <EmptyContent>{newButton}</EmptyContent>
                </Empty>
            ) : (
                <div className="overflow-hidden rounded-xl border">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Role</TableHead>
                                <TableHead>Reach</TableHead>
                                <TableHead className="max-lg:hidden">Made by</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {roles.map((role) => {
                                const held = role.permissions ?? [];
                                const reach = catalog.filter((id) => grantFor(held, id)).length;
                                return (
                                    <TableRow key={role.id} interactive onClick={() => setOpenId(role.id)}>
                                        <TableCell className="max-w-[34rem] whitespace-normal py-3">
                                            <button
                                                type="button"
                                                className="block max-w-full truncate rounded-sm text-left font-mono text-[0.8125rem] font-medium"
                                                onClick={(event) => {
                                                    event.stopPropagation();
                                                    setOpenId(role.id);
                                                }}
                                            >
                                                {role.name}
                                            </button>
                                            {role.description && (
                                                <span className="line-clamp-1 text-[0.8125rem] text-muted-foreground">
                                                    {role.description}
                                                </span>
                                            )}
                                        </TableCell>
                                        <TableCell>
                                            <span className="flex items-center gap-4">
                                                <TickLine
                                                    className="max-sm:hidden"
                                                    label={`Covers ${reach} of ${catalog.length} permissions`}
                                                    ticks={catalog.map((id) => ({
                                                        id,
                                                        tone: grantFor(held, id) ? 'ink' : 'off',
                                                    }))}
                                                />
                                                <span className="tabular-nums text-muted-foreground">
                                                    {reach} of {catalog.length}
                                                </span>
                                            </span>
                                        </TableCell>
                                        <TableCell className="max-lg:hidden">
                                            {role.isSystem ? (
                                                <span className="text-muted-foreground">Built in</span>
                                            ) : (
                                                <Tag>Yours</Tag>
                                            )}
                                        </TableCell>
                                    </TableRow>
                                );
                            })}
                        </TableBody>
                    </Table>
                </div>
            )}

            {roles.length > 0 && (
                <p className="max-w-[68ch] text-sm leading-relaxed text-muted-foreground">
                    Reach counts the permissions this app uses that a role covers, by name or through a star. A role's
                    name decides nothing by itself: only its permissions do.
                </p>
            )}

            {/* One role: everything it allows, in words */}
            <Sheet open={open !== null} onOpenChange={(next) => !next && setOpenId(null)}>
                <SheetContent>
                    {open && (
                        <>
                            <SheetHeader>
                                <SheetTitle className="break-words font-mono">{open.name}</SheetTitle>
                                <SheetDescription>{open.description || 'No description.'}</SheetDescription>
                            </SheetHeader>
                            {(open.permissions ?? []).length === 0 ? (
                                <p className="text-sm text-muted-foreground">This role allows nothing yet.</p>
                            ) : (
                                <ul className="flex flex-col divide-y border-y">
                                    {sortPermissions(open.permissions ?? []).map((id) => (
                                        <li key={id} className="flex items-baseline justify-between gap-4 py-2 text-sm">
                                            <span>{permissionWords(id)}</span>
                                            <code className="shrink-0 font-mono text-xs text-muted-foreground">
                                                {id}
                                            </code>
                                        </li>
                                    ))}
                                </ul>
                            )}
                            <p className="text-sm leading-relaxed text-muted-foreground">
                                {open.isSystem ? (
                                    'Built into Ottabase, so it stays as it is. Copy it to make one you can change.'
                                ) : (
                                    <>
                                        Last changed <RelativeTime value={open.updatedAt} fallback="earlier" />. A
                                        change reaches everyone who holds it right away.
                                    </>
                                )}
                            </p>
                            <SheetFooter>
                                {!open.isSystem && (
                                    <Button variant="danger" className="sm:mr-auto" onClick={() => setDeleting(open)}>
                                        <Trash2 className="draw-line" />
                                        Delete
                                    </Button>
                                )}
                                <Button
                                    variant="outline"
                                    onClick={() =>
                                        edit({
                                            start: {
                                                name: `${open.name}-copy`,
                                                description: open.description ?? '',
                                                permissions: open.permissions ?? [],
                                            },
                                        })
                                    }
                                >
                                    <Copy className="draw-line" />
                                    Copy to a new role
                                </Button>
                                {!open.isSystem && (
                                    <Button onClick={() => edit({ role: open })}>
                                        <Pencil className="draw-line" />
                                        Change
                                    </Button>
                                )}
                            </SheetFooter>
                        </>
                    )}
                </SheetContent>
            </Sheet>

            <Sheet open={editing !== null} onOpenChange={(next) => !next && edit(null)}>
                <SheetContent>
                    <SheetHeader>
                        <SheetTitle>{editing?.role ? `Change ${editing.role.name}` : 'New role'}</SheetTitle>
                        <SheetDescription>
                            {editing?.role
                                ? 'Everyone who holds it gets the change right away.'
                                : 'Name it, then say what it allows.'}
                        </SheetDescription>
                    </SheetHeader>
                    {editing && (
                        <RoleForm
                            role={editing.role}
                            start={editing.start}
                            catalog={catalog}
                            takenNames={roles.map((role) => role.name)}
                            saving={createMutation.isPending || updateMutation.isPending}
                            error={saveError ? getErrorMessage(saveError) : null}
                            onSubmit={save}
                            onCancel={() => edit(null)}
                        />
                    )}
                </SheetContent>
            </Sheet>

            <ConfirmDialog
                open={deleting !== null}
                onOpenChange={(next) => !next && setDeleting(null)}
                title={`Delete the ${deleting?.name ?? ''} role?`}
                description="It is taken from everyone who holds it, right away. This cannot be undone."
                tone="destructive"
                secondaryActionText="Cancel"
                primaryActionText="Delete"
                onConfirm={remove}
                confirmProps={{ disabled: deleteMutation.isPending }}
                cancelProps={{ disabled: deleteMutation.isPending }}
            />
        </div>
    );
}
