/**
 * A name that edits in place: click it, type, and it saves on Enter or when focus leaves. Escape puts the old name back.
 * The words stay where they are, in the type they were in; only a field appears round them. A save that fails opens the
 * field again with what was typed. Used for a person's own name (/profile), the names of sessions (/sessions) and of
 * passkeys (/security).
 */
import { Spinner, cn } from '@ottabase/ui';
import { Pencil } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

export const INLINE_NAME_MAX_LENGTH = 40;

/** The same box at rest and while typing, so nothing moves when one becomes the other. */
const BOX = '-mx-2 max-w-[calc(100%+1rem)] min-h-8 rounded-md px-2 py-1 leading-snug';

export function InlineName({
    value,
    placeholder,
    onSave,
    label,
    disabled,
    pending,
    maxLength = INLINE_NAME_MAX_LENGTH,
    className = 'text-sm font-medium',
}: {
    /** The saved name; null shows the placeholder. */
    value: string | null;
    placeholder: string;
    /** Return the save's promise: when it rejects, what was typed comes back. */
    onSave: (name: string) => unknown;
    /** What is being named, for screen readers: "Session name", "Passkey name". */
    label: string;
    disabled?: boolean;
    /** A save is in flight: shows a spinner and blocks another edit. */
    pending?: boolean;
    maxLength?: number;
    /** The type it is set in. */
    className?: string;
}) {
    const shown = value ?? placeholder;
    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState(shown);
    const inputRef = useRef<HTMLInputElement>(null);
    // Escape and Enter end the edit before the blur that follows; the blur must not save again.
    const done = useRef(false);

    // Opened again by a failed save: not a reason to pull somebody out of another field
    const reopened = useRef(false);

    useEffect(() => {
        if (!editing) return;
        const elsewhere = document.activeElement !== null && document.activeElement !== document.body;
        if (reopened.current && elsewhere) return;
        inputRef.current?.focus();
        if (!reopened.current) inputRef.current?.select();
    }, [editing]);
    useEffect(() => setDraft(shown), [shown]);

    const open = (again = false) => {
        done.current = false;
        reopened.current = again;
        setEditing(true);
    };

    const save = async (next: string) => {
        try {
            await onSave(next);
        } catch {
            // The page says why; here the words are put back where they were typed
            setDraft(next);
            open(true);
        }
    };

    const finish = (keep: boolean) => {
        if (done.current) return;
        done.current = true;
        setEditing(false);
        const next = draft.trim();
        if (keep && next && next !== shown) void save(next);
        else setDraft(shown);
    };

    if (editing) {
        return (
            <input
                ref={inputRef}
                value={draft}
                maxLength={maxLength}
                aria-label={label}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={() => finish(true)}
                onKeyDown={(e) => {
                    if (e.key === 'Enter') finish(true);
                    if (e.key === 'Escape') finish(false);
                }}
                className={cn(
                    BOX,
                    'min-w-40 bg-card text-foreground outline-hidden ring-1 ring-inset ring-ring [field-sizing:content] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
                    className,
                )}
            />
        );
    }
    return (
        <button
            type="button"
            disabled={disabled || pending}
            onClick={() => open()}
            className={cn(
                BOX,
                'group inline-flex min-w-0 cursor-text items-center gap-2 text-left text-foreground transition duration-fast ease-theme enabled:hover:bg-muted disabled:cursor-not-allowed',
                className,
            )}
            aria-label={`Rename ${shown}`}
        >
            <span className="truncate">{shown}</span>
            {pending ? (
                <Spinner className="size-3.5 shrink-0" />
            ) : (
                !disabled && (
                    // There at rest, to say that the name is a field
                    <Pencil
                        className="draw-line size-3.5 shrink-0 text-subtle-foreground opacity-60 transition duration-fast ease-theme group-hover:opacity-100 group-focus-visible:opacity-100"
                        aria-hidden="true"
                    />
                )
            )}
        </button>
    );
}
