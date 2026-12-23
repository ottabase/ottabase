'use client';

import * as React from 'react';

import { cn } from '@ottabase/ui/lib/utils';
import { Button } from './button';
import { useFootRise } from './hooks';

export interface SaveBarProps {
    show: boolean;
    /** The changes, in words. */
    children: React.ReactNode;
    onDiscard: () => void;
    onSave: () => void;
    saving?: boolean;
    saveText?: string;
}

/** What has changed and is not saved yet. It rises from the foot of the page with the first change and leaves with the last. */
export function SaveBar({ show, children, onDiscard, onSave, saving, saveText = 'Save changes' }: SaveBarProps) {
    const bar = useFootRise<HTMLDivElement>(show);
    // While it is up, the browser keeps a focused field clear of it
    React.useEffect(() => {
        if (!show) return;
        const root = document.documentElement;
        const before = root.style.scrollPaddingBottom;
        root.style.scrollPaddingBottom = '6rem';
        return () => {
            root.style.scrollPaddingBottom = before;
        };
    }, [show]);

    // Its buttons leave with it, so the keyboard goes back to the field it came from
    const cameFrom = React.useRef<HTMLElement | null>(null);
    const holds = React.useRef(false);
    React.useLayoutEffect(() => {
        if (show || !holds.current) return;
        holds.current = false;
        const back = cameFrom.current?.isConnected ? cameFrom.current : bar.current?.parentElement;
        if (!back) return;
        if (back === bar.current?.parentElement && !back.hasAttribute('tabindex')) back.tabIndex = -1;
        back.focus({ preventScroll: true });
    }, [show]);
    return (
        <div
            ref={bar}
            data-slot="save-bar"
            inert={!show}
            onFocus={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) {
                    cameFrom.current = event.relatedTarget as HTMLElement | null;
                }
                holds.current = true;
            }}
            // A button that turns busy loses the focus to nobody: that is not leaving
            onBlur={(event) => {
                const to = event.relatedTarget;
                if (to && !event.currentTarget.contains(to)) holds.current = false;
            }}
            className={cn(
                'sticky bottom-4 z-10 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-xl border border-input bg-popover py-3 pl-5 pr-3 shadow-lg transition duration-slow ease-theme',
                show ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-6 opacity-0',
            )}
        >
            <div className="min-w-0 flex-1 basis-56 text-sm" aria-live="polite">
                {show && children}
            </div>
            <div className="ml-auto flex gap-2">
                <Button variant="ghost" onClick={onDiscard} disabled={saving}>
                    Discard
                </Button>
                <Button onClick={onSave} loading={saving}>
                    {saveText}
                </Button>
            </div>
        </div>
    );
}
