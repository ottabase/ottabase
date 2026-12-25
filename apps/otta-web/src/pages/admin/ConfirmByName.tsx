import { cn, ConfirmDialog, Field, FieldLabel, Input } from '@ottabase/ui';
import { useEffect, useId, useState, type ReactNode } from 'react';

/**
 * The confirm for what takes other people's work with it: a table, a whole organization. Its button stays off until the
 * name is typed, so nobody does it by pressing Enter twice.
 */
export function ConfirmByName({
    open,
    onOpenChange,
    name,
    title,
    description,
    confirmLabel,
    pending,
    onConfirm,
    mono,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** What has to be typed, letter for letter. */
    name: string;
    title: string;
    description: ReactNode;
    confirmLabel: string;
    pending?: boolean;
    onConfirm: () => void;
    /** The name is code: a table, a slug. */
    mono?: boolean;
}) {
    const id = useId();
    const [typed, setTyped] = useState('');
    useEffect(() => {
        if (open) setTyped('');
    }, [open]);
    const right = typed.trim() === name;

    return (
        <ConfirmDialog
            open={open}
            onOpenChange={onOpenChange}
            tone="destructive"
            title={title}
            description={description}
            confirmLabel={confirmLabel}
            onConfirm={(event) => {
                // The dialog stays until the server has answered
                event.preventDefault();
                if (right) onConfirm();
            }}
            confirmProps={{ disabled: !right || pending }}
            cancelProps={{ disabled: pending }}
        >
            <Field className="gap-2">
                <FieldLabel htmlFor={id}>
                    <span>
                        Type{' '}
                        <span className={cn('select-all font-semibold', mono && 'font-mono font-medium')}>{name}</span>{' '}
                        to go on
                    </span>
                </FieldLabel>
                <Input
                    id={id}
                    autoFocus
                    value={typed}
                    onChange={(event) => setTyped(event.target.value)}
                    autoComplete="off"
                    spellCheck={false}
                    className={cn(mono && 'font-mono')}
                />
            </Field>
        </ConfirmDialog>
    );
}
