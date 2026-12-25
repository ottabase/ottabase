import { UnsavedChangesDialog } from '@/components/editor/UnsavedChangesDialog';
import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { useEditorLeaveGuard } from '@/hooks/useEditorLeaveGuard';
import { usePageName } from '@/hooks/usePageName';
import { useRoles, useUpdateRole } from '@/hooks/useRBAC';
import { getErrorMessage } from '@/lib/api';
import type { RoleRecord } from '@/types/rbac';
import {
    cn,
    Empty,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    SaveBar,
    SearchField,
    SkeletonRows,
    toast,
    ToggleGroup,
    ToggleGroupItem,
} from '@ottabase/ui';
import { Check, KeyRound, LockKeyhole, Minus, Plus } from 'lucide-react';
import { Fragment, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { some } from '../../words';
import { grantFor, permissionCatalog, permissionWords, resourceWord } from '../permissions';
import { RbacHeader } from './RbacHeader';
import { countStaged, toggle, withStaged, type Staged } from './staged';

const COLUMN = 'w-[6.25rem] min-w-[6.25rem]';

/**
 * /admin/access/rbac/permissions: every permission any role holds, against every role. The rows are the vocabulary this
 * deployment authorizes on, never a fixed list that drifts from it. A cell is held by name, covered by a wildcard the
 * role holds, or neither. Changes to your own roles are staged and saved together; built-in roles are read-only here
 * because the server refuses to change them.
 */
export function PermissionsMatrixPage() {
    usePageName('Permissions');
    const { data: roles = [], isLoading, error, refetch } = useRoles();
    const updateMutation = useUpdateRole();
    // Another page can point at one: ?find=posts:delete
    const [query, setQuery] = useState(() => new URLSearchParams(window.location.search).get('find') ?? '');
    const [show, setShow] = useState<'all' | 'yours' | 'built-in'>('all');
    const [staged, setStaged] = useState<Staged>({});
    const [saving, setSaving] = useState(false);

    // Your own roles first: they are the ones that can change
    const shownRoles = useMemo(
        () =>
            roles
                .filter((role) => show === 'all' || (show === 'built-in') === Boolean(role.isSystem))
                .sort((a, b) => Number(a.isSystem) - Number(b.isSystem) || a.name.localeCompare(b.name)),
        [roles, show],
    );
    // Rows come from what is stored, so taking away the last holder of a permission does not remove its row mid-edit
    const groups = useMemo(() => {
        const wanted = query.trim().toLowerCase();
        const byResource = new Map<string, string[]>();
        for (const id of permissionCatalog(roles)) {
            if (wanted && !`${id} ${permissionWords(id)}`.toLowerCase().includes(wanted)) continue;
            const resource = id.split(':')[0];
            byResource.set(resource, [...(byResource.get(resource) ?? []), id]);
        }
        return [...byResource];
    }, [roles, query]);
    const rowOrder = groups.flatMap(([, ids]) => ids);

    const changes = countStaged(staged);
    const { blocker } = useEditorLeaveGuard(changes > 0);
    const permissionsOf = (role: RoleRecord) => withStaged(role.permissions ?? [], staged[role.id]);

    const save = async () => {
        setSaving(true);
        // One role after the other: a failed save rolls the whole list back, and must not take a good one with it
        const failed: string[] = [];
        for (const role of roles) {
            const change = staged[role.id];
            if (!change) continue;
            try {
                await updateMutation.mutateAsync({ id: role.id, data: { permissions: permissionsOf(role) } });
                setStaged(({ [role.id]: _saved, ...rest }) => rest);
            } catch (err) {
                failed.push(`${role.name}: ${getErrorMessage(err)}`);
            }
        }
        setSaving(false);
        if (failed.length > 0) {
            toast.error('Some roles were not saved', {
                description: `${failed.join(' ')} Those changes are still here.`,
            });
        } else {
            toast.success('Permissions saved', { description: 'Everyone who holds these roles has them now.' });
        }
    };

    return (
        <div className="flex flex-col gap-8">
            <RbacHeader />

            {error ? (
                <ApiErrorDisplay what="The permissions" error={error} onRetry={() => refetch()} />
            ) : isLoading ? (
                <SkeletonRows label="Loading the permissions" rows={9} lines={1} />
            ) : roles.length === 0 ? (
                <Empty>
                    <EmptyIcon>
                        <KeyRound />
                    </EmptyIcon>
                    <EmptyTitle>No roles to compare yet</EmptyTitle>
                    <EmptyDescription>Make a role first, and its permissions show up here.</EmptyDescription>
                </Empty>
            ) : (
                <div className="flex flex-col gap-3">
                    <div className="flex flex-wrap items-center gap-3">
                        <SearchField label="Find a permission" value={query} onChange={setQuery} />
                        <ToggleGroup
                            type="single"
                            value={show}
                            onValueChange={(value) => value && setShow(value as typeof show)}
                            aria-label="Which roles"
                        >
                            <ToggleGroupItem value="all">All roles</ToggleGroupItem>
                            <ToggleGroupItem value="yours">Yours</ToggleGroupItem>
                            <ToggleGroupItem value="built-in">Built in</ToggleGroupItem>
                        </ToggleGroup>
                        <span className="ml-auto text-sm tabular-nums text-muted-foreground" aria-live="polite">
                            {some(rowOrder.length, 'permission')}
                            {query.trim() && ' found'}
                        </span>
                    </div>

                    {groups.length === 0 || shownRoles.length === 0 ? (
                        <Empty>
                            <EmptyTitle>
                                {shownRoles.length === 0
                                    ? 'You have no roles of your own yet'
                                    : `No permission matches "${query}"`}
                            </EmptyTitle>
                            <EmptyDescription>
                                {shownRoles.length === 0
                                    ? 'Copy a built-in role from the Roles tab to start one.'
                                    : 'Try a resource, such as posts, or an action, such as publish.'}
                            </EmptyDescription>
                        </Empty>
                    ) : (
                        <Matrix
                            roles={shownRoles}
                            groups={groups}
                            rowOrder={rowOrder}
                            staged={staged}
                            permissionsOf={permissionsOf}
                            saving={saving}
                            onToggle={(role, id) =>
                                setStaged((current) => toggle(current, role.id, id, role.permissions ?? []))
                            }
                        />
                    )}

                    <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
                        <li className="flex items-center gap-2">
                            <Mark state="held" /> Held by name
                        </li>
                        <li className="flex items-center gap-2">
                            <Mark state="covered" /> Covered by a star the role holds
                        </li>
                        <li className="flex items-center gap-2">
                            <Mark state="none" /> Not allowed
                        </li>
                        <li className="flex items-center gap-2">
                            <LockKeyhole className="size-3.5" aria-hidden="true" /> Built in, read only
                        </li>
                    </ul>
                </div>
            )}

            <SaveBar
                show={changes > 0}
                onDiscard={() => setStaged({})}
                onSave={() => void save()}
                saving={saving}
                saveText={changes === 1 ? 'Save 1 change' : `Save ${changes} changes`}
            >
                <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                    <li>Not saved yet:</li>
                    {roles
                        .filter((role) => staged[role.id])
                        .map((role) => (
                            <li key={role.id} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <span className="font-mono text-[0.8125rem] font-medium">{role.name}</span>
                                {staged[role.id].give.map((id) => (
                                    <span
                                        key={id}
                                        className="inline-flex items-center gap-1 font-mono text-xs text-success-text"
                                    >
                                        <Plus className="size-3" aria-label="gives" />
                                        {id}
                                    </span>
                                ))}
                                {staged[role.id].take.map((id) => (
                                    <span
                                        key={id}
                                        className="inline-flex items-center gap-1 font-mono text-xs text-destructive-text"
                                    >
                                        <Minus className="size-3" aria-label="takes" />
                                        {id}
                                    </span>
                                ))}
                            </li>
                        ))}
                </ul>
            </SaveBar>
            <UnsavedChangesDialog blocker={blocker} />
        </div>
    );
}

type MarkState = 'held' | 'covered' | 'none';

/** A cell's state: a filled check, a short line for a star that covers it, an empty place. */
function Mark({ state, change }: { state: MarkState; change?: 'give' | 'take' }) {
    return (
        <span
            aria-hidden="true"
            className={cn(
                'flex size-5 items-center justify-center rounded-full border transition duration-fast ease-theme',
                state === 'held' && 'border-foreground bg-foreground text-background',
                state === 'covered' && 'border-input text-foreground',
                state === 'none' && 'border-transparent before:size-1 before:rounded-full before:bg-input',
                change === 'give' && 'border-success bg-success text-success-foreground',
                change === 'take' && 'border-dashed border-destructive text-destructive before:hidden',
            )}
        >
            {change === 'take' ? (
                <Minus className="size-3" />
            ) : state === 'held' ? (
                <Check className={cn('size-3', change && 'draw-in')} strokeWidth={2.75} />
            ) : state === 'covered' ? (
                <span className="h-0.5 w-2 rounded-full bg-current" />
            ) : null}
        </span>
    );
}

function Matrix({
    roles,
    groups,
    rowOrder,
    staged,
    permissionsOf,
    saving,
    onToggle,
}: {
    roles: RoleRecord[];
    groups: [string, string[]][];
    rowOrder: string[];
    staged: Staged;
    permissionsOf: (role: RoleRecord) => string[];
    saving: boolean;
    onToggle: (role: RoleRecord, permission: string) => void;
}) {
    const scroller = useRef<HTMLDivElement>(null);
    const [aim, setAim] = useState<{ row: string; column: string } | null>(null);

    /** The cell under the pointer or the focus lights its row and its column, up to their names. */
    const aimAt = (target: EventTarget) => {
        const cell = (target as Element).closest<HTMLElement>('[data-row]');
        const next = cell?.dataset.row && cell.dataset.column ? cell.dataset : null;
        setAim((current) =>
            next?.row === current?.row && next?.column === current?.column
                ? current
                : next
                  ? { row: next.row!, column: next.column! }
                  : null,
        );
    };

    /** Arrows move between cells, as in a sheet; Tab still leaves the grid one cell at a time. */
    const onKeyDown = (event: KeyboardEvent<HTMLTableElement>) => {
        const step = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[event.key];
        const from = (event.target as Element).closest<HTMLElement>('td[data-row]')?.dataset;
        if (!step || !from?.row) return;
        event.preventDefault();
        const editable = roles.filter((role) => !role.isSystem);
        const row = rowOrder[rowOrder.indexOf(from.row) + step[0]];
        const column = editable[editable.findIndex((role) => role.id === from.column) + step[1]]?.id;
        scroller.current
            ?.querySelector<HTMLElement>(`td[data-row="${CSS.escape(row ?? '')}"][data-column="${column}"] button`)
            ?.focus();
    };

    return (
        <div
            ref={scroller}
            className="max-h-[calc(100vh-var(--page-top)-7rem)] overflow-auto overscroll-x-contain rounded-xl border"
        >
            <table
                className="w-full border-separate border-spacing-0 text-sm"
                onPointerOver={(event: PointerEvent) => event.pointerType === 'mouse' && aimAt(event.target)}
                onPointerLeave={() => setAim(null)}
                onFocus={(event) => aimAt(event.target)}
                onBlur={() => setAim(null)}
                onKeyDown={onKeyDown}
            >
                <thead>
                    <tr>
                        <th
                            scope="col"
                            className="sticky left-0 top-0 z-[3] min-w-36 border-b border-r bg-muted px-4 text-left align-bottom text-xs font-medium text-muted-foreground sm:min-w-60"
                        >
                            <span className="block pb-2.5">Permission</span>
                        </th>
                        {roles.map((role) => (
                            <th
                                key={role.id}
                                scope="col"
                                className={cn(
                                    'sticky top-0 z-[2] border-b bg-muted px-2 pb-2.5 pt-3 align-bottom font-medium transition duration-fast ease-theme',
                                    COLUMN,
                                    aim?.column === role.id ? 'text-foreground' : 'text-muted-foreground',
                                )}
                            >
                                <span className="flex flex-col items-center gap-1.5">
                                    {role.isSystem ? (
                                        <LockKeyhole
                                            className="size-3.5 text-faint-foreground"
                                            aria-label="Built in, read only"
                                        />
                                    ) : null}
                                    <span className="max-w-full break-words text-center font-mono text-xs leading-tight">
                                        {/* A long name breaks at its underscores and hyphens, not mid-word */}
                                        {role.name.split(/(?<=[_-])/).map((part, index) => (
                                            <Fragment key={index}>
                                                {index > 0 && <wbr />}
                                                {part}
                                            </Fragment>
                                        ))}
                                    </span>
                                </span>
                            </th>
                        ))}
                        <th aria-hidden="true" className="sticky top-0 z-[2] w-full border-b bg-muted" />
                    </tr>
                </thead>
                <tbody>
                    {groups.map(([resource, ids], groupIndex) => (
                        <Fragment key={resource}>
                            <tr>
                                <th
                                    scope="rowgroup"
                                    className={cn(
                                        'sticky left-0 z-[1] border-r bg-card px-4 pb-1.5 pt-5 text-left font-heading text-sm font-semibold tracking-[-0.01em] first-letter:uppercase',
                                        groupIndex > 0 && 'border-t',
                                    )}
                                >
                                    {resourceWord(resource)}
                                </th>
                                {/* The lit column runs through the group heads, so it stays one band */}
                                {roles.map((role) => (
                                    <td
                                        key={role.id}
                                        className={cn(
                                            'transition duration-fast ease-theme',
                                            groupIndex > 0 && 'border-t',
                                            aim?.column === role.id && 'bg-muted',
                                        )}
                                    />
                                ))}
                                <td aria-hidden="true" className={cn(groupIndex > 0 && 'border-t')} />
                            </tr>
                            {ids.map((id) => (
                                <tr key={id}>
                                    <th
                                        scope="row"
                                        className={cn(
                                            'sticky left-0 z-[1] border-r px-4 py-2 text-left font-normal transition duration-fast ease-theme',
                                            aim?.row === id ? 'bg-muted' : 'bg-card',
                                        )}
                                    >
                                        <span className="block leading-snug">{permissionWords(id)}</span>
                                        <code className="font-mono text-xs text-muted-foreground">{id}</code>
                                    </th>
                                    {roles.map((role) => {
                                        const held = permissionsOf(role);
                                        const grant = grantFor(held, id);
                                        const state: MarkState =
                                            grant === undefined ? 'none' : grant === id ? 'held' : 'covered';
                                        const change = staged[role.id]?.give.includes(id)
                                            ? 'give'
                                            : staged[role.id]?.take.includes(id)
                                              ? 'take'
                                              : undefined;
                                        const here = aim?.row === id && aim.column === role.id;
                                        const title = state === 'covered' ? `Covered by ${grant}` : permissionWords(id);
                                        return (
                                            <td
                                                key={role.id}
                                                data-row={id}
                                                data-column={role.id}
                                                className={cn(
                                                    'p-0 text-center transition duration-fast ease-theme',
                                                    (aim?.row === id || aim?.column === role.id) && 'bg-muted',
                                                    here && 'bg-secondary',
                                                )}
                                            >
                                                {role.isSystem ? (
                                                    <span
                                                        role="img"
                                                        aria-label={`${role.name}: ${state === 'none' ? 'not allowed' : state === 'held' ? 'held' : `covered by ${grant}`}`}
                                                        title={state === 'covered' ? title : undefined}
                                                        className="flex h-11 items-center justify-center opacity-70"
                                                    >
                                                        <Mark state={state} />
                                                    </span>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        role="checkbox"
                                                        aria-checked={
                                                            state === 'held'
                                                                ? true
                                                                : state === 'covered'
                                                                  ? 'mixed'
                                                                  : false
                                                        }
                                                        aria-label={`${permissionWords(id)}, for ${role.name}`}
                                                        title={
                                                            state === 'covered'
                                                                ? `${title}. Press to hold it by name too`
                                                                : undefined
                                                        }
                                                        disabled={saving}
                                                        onClick={() => onToggle(role, id)}
                                                        className="flex h-11 w-full items-center justify-center"
                                                    >
                                                        <Mark state={state} change={change} />
                                                    </button>
                                                )}
                                            </td>
                                        );
                                    })}
                                    <td aria-hidden="true" className={cn(aim?.row === id && 'bg-muted')} />
                                </tr>
                            ))}
                        </Fragment>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
