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
}

export function UnsavedChangesDialog({ blocker }: UnsavedChangesDialogProps) {
    return (
        <ConfirmDialog
            open={blocker.status === 'blocked'}
            // Escape is a way of staying
            onOpenChange={(open) => !open && blocker.reset?.()}
            tone="unsaved-changes"
            onConfirm={() => blocker.proceed?.()}
        />
    );
}
