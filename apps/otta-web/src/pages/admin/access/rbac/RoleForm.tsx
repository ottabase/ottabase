import type { RoleRecord } from '@/types/rbac';
import {
    Button,
    Field,
    FieldDescription,
    FieldError,
    FieldGroup,
    FieldLabel,
    FieldTitle,
    Input,
    SheetFooter,
    Tag,
    Textarea,
} from '@ottabase/ui';
import { Plus, X } from 'lucide-react';
import { useState } from 'react';
import { SheetError } from '../../SheetError';
import { grantFor, isPermission, permissionWords, sortPermissions } from '../permissions';

export interface RoleDraft {
    name: string;
    description: string;
    permissions: string[];
}

/** A role's name, line and permissions. Permissions are added from what other roles use, or typed as resource:action. */
export function RoleForm({
    role,
    start,
    catalog,
    takenNames,
    saving,
    error,
    onSubmit,
    onCancel,
}: {
    /** The role being changed. Its name stays: other records refer to it. */
    role?: RoleRecord;
    /** What a new role starts from: a copy of another. */
    start?: Partial<RoleDraft>;
    catalog: string[];
    takenNames: string[];
    saving: boolean;
    error: string | null;
    onSubmit: (draft: RoleDraft) => void;
    onCancel: () => void;
}) {
    const [name, setName] = useState(role?.name ?? start?.name ?? '');
    const [description, setDescription] = useState(role?.description ?? start?.description ?? '');
    const [permissions, setPermissions] = useState(sortPermissions(role?.permissions ?? start?.permissions ?? []));
    const [typed, setTyped] = useState('');
    const [typedError, setTypedError] = useState<string | null>(null);

    const taken = !role && takenNames.includes(name.trim());
    const suggestions = catalog.filter((id) => !permissions.includes(id));
    const add = (id: string) => setPermissions((current) => sortPermissions([...current, id]));
    const addTyped = () => {
        const ids = typed
            .split(/[\s,]+/)
            .map((id) => id.trim())
            .filter(Boolean);
        const wrong = ids.find((id) => !isPermission(id));
        if (wrong) {
            setTypedError(`"${wrong}" is not a permission. Write it as resource:action, such as posts:publish.`);
            return false;
        }
        setPermissions((current) => sortPermissions([...current, ...ids]));
        setTyped('');
        return true;
    };

    const submit = (event: React.FormEvent) => {
        event.preventDefault();
        if (!name.trim() || taken) return;
        const extra = typed.trim() ? typed.split(/[\s,]+/).filter(Boolean) : [];
        if (extra.length > 0 && !addTyped()) return;
        onSubmit({
            name: name.trim(),
            description: description.trim(),
            permissions: sortPermissions([...permissions, ...extra]),
        });
    };

    return (
        <form onSubmit={submit} className="flex flex-1 flex-col gap-6">
            <FieldGroup>
                <Field data-invalid={taken || undefined}>
                    <FieldLabel htmlFor="role-name">Name</FieldLabel>
                    <Input
                        id="role-name"
                        className="font-mono"
                        placeholder="content-editor"
                        spellCheck={false}
                        required
                        autoFocus={!role}
                        value={name}
                        disabled={!!role}
                        aria-invalid={taken || undefined}
                        onChange={(event) => setName(event.target.value)}
                    />
                    {taken ? (
                        <FieldError>A role called {name.trim()} exists already.</FieldError>
                    ) : (
                        <FieldDescription>
                            {role
                                ? 'A name stays as it was made.'
                                : 'Lowercase, no spaces. It cannot be changed later.'}
                        </FieldDescription>
                    )}
                </Field>
                <Field>
                    <FieldLabel htmlFor="role-description">What it is for</FieldLabel>
                    <Textarea
                        id="role-description"
                        rows={2}
                        placeholder="Writes and publishes posts"
                        value={description}
                        onChange={(event) => setDescription(event.target.value)}
                    />
                </Field>
                <Field data-invalid={typedError ? true : undefined}>
                    <FieldLabel htmlFor="role-permission">Permissions</FieldLabel>
                    {permissions.length > 0 && (
                        <ul className="flex flex-col divide-y rounded-lg border text-foreground">
                            {permissions.map((id) => (
                                <li key={id} className="flex items-center gap-3 py-1 pl-3 pr-1 text-sm">
                                    <span className="min-w-0 flex-1 truncate">{permissionWords(id)}</span>
                                    <code className="font-mono text-xs text-muted-foreground">{id}</code>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon-sm"
                                        aria-label={`Take away ${id}`}
                                        onClick={() =>
                                            setPermissions((current) => current.filter((other) => other !== id))
                                        }
                                    >
                                        <X />
                                    </Button>
                                </li>
                            ))}
                        </ul>
                    )}
                    <div className="flex gap-2">
                        <Input
                            id="role-permission"
                            className="font-mono"
                            placeholder="posts:publish"
                            spellCheck={false}
                            value={typed}
                            aria-invalid={typedError ? true : undefined}
                            onChange={(event) => {
                                setTyped(event.target.value);
                                setTypedError(null);
                            }}
                            onKeyDown={(event) => {
                                if (event.key !== 'Enter' || !typed.trim()) return;
                                event.preventDefault();
                                addTyped();
                            }}
                        />
                        <Button type="button" variant="outline" disabled={!typed.trim()} onClick={addTyped}>
                            Add
                        </Button>
                    </div>
                    {typedError ? (
                        <FieldError>{typedError}</FieldError>
                    ) : (
                        <FieldDescription>
                            Write a resource and an action. A star stands for all of them, as in *:read.
                        </FieldDescription>
                    )}
                </Field>
                {suggestions.length > 0 && (
                    <Field>
                        <FieldTitle>Used by other roles</FieldTitle>
                        <div className="flex flex-wrap gap-1.5">
                            {suggestions.map((id) => {
                                const covering = grantFor(permissions, id);
                                return (
                                    <button
                                        key={id}
                                        type="button"
                                        title={covering ? `Already covered by ${covering}` : permissionWords(id)}
                                        onClick={() => add(id)}
                                        className="group/add rounded-sm"
                                    >
                                        <Tag
                                            mono
                                            className="h-7 transition duration-fast ease-theme group-hover/add:border-input group-hover/add:text-foreground"
                                        >
                                            <Plus aria-hidden="true" />
                                            {id}
                                        </Tag>
                                    </button>
                                );
                            })}
                        </div>
                    </Field>
                )}
            </FieldGroup>
            {error && (
                <SheetError title={role ? 'The role was not changed' : 'The role was not created'} reason={error} />
            )}
            <SheetFooter>
                <Button type="button" variant="ghost" onClick={onCancel} disabled={saving}>
                    Cancel
                </Button>
                <Button type="submit" loading={saving} disabled={!name.trim() || taken}>
                    {role ? 'Save changes' : 'Create role'}
                </Button>
            </SheetFooter>
        </form>
    );
}
