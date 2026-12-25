/**
 * The two ways a post leaves the editor: saved, or out in the world. What the button says is what will happen, and green
 * marks the one that comes next.
 */
import type { PostStatus } from '@ottabase/ottablog';
import { Button } from '@ottabase/ui';
import { Archive, CalendarClock, EyeOff, Save, Send } from 'lucide-react';

export interface SaveActionsProps {
    /** The status as chosen on the page. */
    status: PostStatus;
    /** The status the stored post has. Undefined for a post nobody has saved. */
    storedStatus?: PostStatus;
    /** Saving will schedule it: a time is set and the status allows it. */
    schedules: boolean;
    canPublish: boolean;
    /** Something is waiting to be saved. */
    canSave: boolean;
    canPublishNow: boolean;
    onSave: () => void;
    onPublish: () => void;
}

/** What a save does to a post, in the words for the button. */
export function saveAction({
    status,
    storedStatus,
    schedules,
}: Pick<SaveActionsProps, 'status' | 'storedStatus' | 'schedules'>): { label: string; icon: typeof Save } {
    if (schedules && storedStatus !== 'scheduled') return { label: 'Schedule', icon: CalendarClock };
    if (status === 'draft' && storedStatus === 'published') return { label: 'Unpublish', icon: EyeOff };
    if (status === 'archived' && storedStatus !== 'archived') return { label: 'Archive', icon: Archive };
    if (status === 'draft') return { label: 'Save draft', icon: Save };
    return { label: 'Save changes', icon: Save };
}

export function SaveActions({
    status,
    storedStatus,
    schedules,
    canPublish,
    canSave,
    canPublishNow,
    onSave,
    onPublish,
}: SaveActionsProps) {
    const { label, icon: Icon } = saveAction({ status, storedStatus, schedules });
    // Publishing is the next step for a draft. Everywhere else it is the save, and nothing is next while all is saved.
    const publishNext = canPublish && status === 'draft' && !schedules && storedStatus !== 'published';
    const save = (
        <Button
            key="save"
            variant={canSave && !publishNext ? 'default' : 'outline'}
            onClick={onSave}
            disabled={!canSave}
            title="Ctrl+S"
        >
            {/* Beside Publish on a phone there is room for one set of words, and Publish needs them */}
            <Icon className={publishNext ? 'draw-line' : 'draw-line max-sm:hidden'} />
            <span className={publishNext ? 'max-sm:sr-only' : undefined}>{label}</span>
        </Button>
    );
    if (!canPublish || status === 'published' || storedStatus === 'published') return save;
    const publish = (
        <Button
            key="publish"
            variant={publishNext ? 'default' : 'outline'}
            onClick={onPublish}
            disabled={!canPublishNow}
            className={publishNext ? undefined : 'max-sm:hidden'}
        >
            <Send className="draw-line max-sm:hidden" />
            {schedules ? 'Publish now' : 'Publish'}
        </Button>
    );
    // The next step sits last, where the hand already is
    return publishNext ? [save, publish] : [publish, save];
}
