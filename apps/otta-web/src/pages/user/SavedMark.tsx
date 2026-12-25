import { Spinner } from '@ottabase/ui';
import { Check } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

export type SaveState = 'idle' | 'saving' | 'saved';

/** Runs a save and holds what to say about it: "Saving" while it runs, "Saved" for a moment after. */
export function useSaved() {
    const [state, setState] = useState<SaveState>('idle');
    const timer = useRef<number | undefined>(undefined);
    useEffect(() => () => window.clearTimeout(timer.current), []);

    /** Resolves to whether it was saved. A failure goes to `onError`; nothing is said here. */
    const run = useCallback(async (save: () => Promise<unknown>, onError: (error: unknown) => void) => {
        window.clearTimeout(timer.current);
        setState('saving');
        try {
            await save();
            setState('saved');
            timer.current = window.setTimeout(() => setState('idle'), 2600);
            return true;
        } catch (error) {
            setState('idle');
            onError(error);
            return false;
        }
    }, []);
    return { state, run };
}

/** What a part of the page that saves itself says beside its heading. It keeps its place, so nothing moves. */
export function SavedMark({ state }: { state: SaveState }) {
    return (
        <span
            role="status"
            className="inline-flex h-5 items-center gap-1.5 text-[0.8125rem] font-medium text-muted-foreground"
        >
            {state === 'saving' && (
                <>
                    <Spinner className="size-3.5" role={undefined} aria-hidden="true" />
                    Saving
                </>
            )}
            {state === 'saved' && (
                <>
                    <Check className="draw-in size-3.5 text-success-text" aria-hidden="true" />
                    Saved
                </>
            )}
        </span>
    );
}
