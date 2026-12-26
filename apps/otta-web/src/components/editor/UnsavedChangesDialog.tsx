/**
 * UnsavedChangesDialog
 *
 * Pair this with `useEditorLeaveGuard`. The dialog appears automatically
 * when TanStack Router blocks an in-app navigation because the editor
 * has unsaved changes.
 *
 * Example:
 *   const { blocker, allowNavigateRef } = useEditorLeaveGuard(isDirty);
 *   …
 *   <UnsavedChangesDialog blocker={blocker} />
 */
import type { EditorLeaveBlocker } from '@/hooks/useEditorLeaveGuard';
import { ConfirmDialog } from '@ottabase/ui';

interface UnsavedChangesDialogProps {
    blocker: EditorLeaveBlocker;
    /** The editor keeps an unsaved draft in this tab, so leaving loses nothing. */
    kept?: boolean;
}

export function UnsavedChangesDialog({ blocker, kept = false }: UnsavedChangesDialogProps) {
    return (
        <ConfirmDialog
            open={blocker.status === 'blocked'}
            // Escape is a way of staying
            onOpenChange={(open) => !open && blocker.reset?.()}
            tone="unsaved-changes"
            description={
                kept ? 'Your changes are not saved. This tab keeps them until you come back or close it.' : undefined
            }
            onConfirm={() => blocker.proceed?.()}
        />
    );
}
